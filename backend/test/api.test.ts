import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { TERMS } from './helpers/fixtures';
import { configureDatabase, prisma } from '../src/config/database';

/**
 * Integração de verdade: Express + Prisma + Postgres real, criado do zero com as
 * MESMAS migrations versionadas (ver test/global-setup.ts). Nada é mockado.
 */
const app = createApp();

beforeAll(async () => {
  await configureDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signUp(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ name: 'Ana', email, password: 'senha-forte', ...TERMS });
  expect(res.status).toBe(201);
  return agent;
}

describe('autenticação', () => {
  it('cadastro abre sessão em cookie httpOnly e cria categorias padrão', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bia', email: '  Bia@Exemplo.com ', password: 'senha-forte', ...TERMS });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('bia@exemplo.com');
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/nodus_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const cats = await request(app).get('/api/categories').set('Cookie', cookie);
    expect(cats.body.categories.length).toBeGreaterThanOrEqual(10);
  });

  it('e-mail duplicado → 409; senha curta → 422 com campo', async () => {
    await signUp('dup@x.com');
    const dup = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'dup@x.com', password: 'senha-forte', ...TERMS });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('EMAIL_TAKEN');

    const short = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'z@x.com', password: '123', ...TERMS });
    expect(short.status).toBe(422);
    expect(short.body.fields.password).toBeDefined();
  });

  it('login errado e rota protegida sem sessão → 401', async () => {
    await signUp('login@x.com');
    const bad = await request(app).post('/api/auth/login').send({ email: 'login@x.com', password: 'errada!!' });
    expect(bad.status).toBe(401);
    expect((await request(app).get('/api/overview')).status).toBe(401);
  });

  it('logout apaga o cookie', async () => {
    const agent = await signUp('out@x.com');
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('JSON malformado → 400 legível, não 500', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_JSON');
  });
});

describe('lançamentos e painel', () => {
  it('ciclo completo: criar, listar por mês, editar, painel, CSV, excluir', async () => {
    const agent = await signUp('fluxo@x.com');
    const { categories } = (await agent.get('/api/categories')).body;
    const salario = categories.find((c: { name: string; kind: string }) => c.name === 'Salário' && c.kind === 'INCOME');
    const mercado = categories.find((c: { name: string }) => c.name === 'Mercado');

    const inc = await agent.post('/api/transactions').send({ amountCents: 500_000, date: '2026-10-05', categoryId: salario.id });
    expect(inc.status).toBe(201);
    expect(inc.body.transaction.description).toBe('Salário'); // descrição vazia herda o nome da categoria
    expect(inc.body.transaction.kind).toBe('INCOME');

    const exp = await agent
      .post('/api/transactions')
      .send({ description: 'Feira; "orgânica"', amountCents: 12_345, date: '2026-10-06', categoryId: mercado.id });
    expect(exp.status).toBe(201);

    // lançamento de outro mês não aparece no filtro de outubro
    await agent.post('/api/transactions').send({ amountCents: 100, date: '2026-09-30', categoryId: mercado.id });
    const list = await agent.get('/api/transactions?month=2026-10');
    expect(list.body.transactions).toHaveLength(2);
    expect(list.body.payments).toEqual([]);
    expect(list.body.transactions[0].date).toBe('2026-10-06'); // mais recente primeiro

    const edited = await agent.patch(`/api/transactions/${exp.body.transaction.id}`).send({ amountCents: 20_000 });
    expect(edited.body.transaction.amountCents).toBe(20_000);

    const o = (await agent.get('/api/overview?month=2026-10&today=2026-10-06')).body;
    expect(o.totals.incomeCents).toBe(500_000);
    expect(o.totals.expenseCents).toBe(20_000);
    expect(o.totals.balanceCents).toBe(500_000 - 20_000 - 100);
    expect(o.flow.nodes.map((n: { name: string }) => n.name)).toContain('Sobra');

    const csv = await agent.get('/api/transactions/export?month=2026-10');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('06/10/2026;"Feira; ""orgânica""";Mercado;despesa;-200,00');

    expect((await agent.delete(`/api/transactions/${exp.body.transaction.id}`)).body.removed).toBe(1);
    expect((await agent.get('/api/transactions?month=2026-10')).body.transactions).toHaveLength(1);
  });

  it('isolamento: ninguém lê nem altera lançamento de outra conta', async () => {
    const ana = await signUp('ana@x.com');
    const eve = await signUp('eve@x.com');
    const anaCat = (await ana.get('/api/categories')).body.categories[0];
    const created = await ana.post('/api/transactions').send({ amountCents: 999, date: '2026-10-01', categoryId: anaCat.id });
    const id = created.body.transaction.id;

    expect((await eve.patch(`/api/transactions/${id}`).send({ amountCents: 1 })).status).toBe(404);
    expect((await eve.delete(`/api/transactions/${id}`)).status).toBe(404);
    // usar categoria alheia num lançamento próprio também é barrado
    expect((await eve.post('/api/transactions').send({ amountCents: 1, date: '2026-10-01', categoryId: anaCat.id })).status).toBe(422);
  });

  it('valida valor, data impossível e mês', async () => {
    const agent = await signUp('valida@x.com');
    const cat = (await agent.get('/api/categories')).body.categories[0];
    const send = (body: object) => agent.post('/api/transactions').send({ categoryId: cat.id, ...body });

    expect((await send({ amountCents: 10.5, date: '2026-10-01' })).status).toBe(422); // centavos fracionados
    expect((await send({ amountCents: -10, date: '2026-10-01' })).status).toBe(422);
    expect((await send({ amountCents: 10, date: '2026-02-30' })).status).toBe(422);
    expect((await agent.get('/api/overview?month=2026-13')).status).toBe(422);
  });
});

describe('categorias', () => {
  it('não exclui categoria em uso; mescla move os lançamentos', async () => {
    const agent = await signUp('cat@x.com');
    const novo = await agent.post('/api/categories').send({ name: 'Pets', kind: 'EXPENSE', color: '#2B8B9B', budgetCents: 30_000 });
    expect(novo.status).toBe(201);
    const pets = novo.body.category;
    const outros = (await agent.get('/api/categories')).body.categories.find(
      (c: { name: string; kind: string }) => c.name === 'Outros' && c.kind === 'EXPENSE',
    );

    await agent.post('/api/transactions').send({ amountCents: 5_000, date: '2026-10-02', categoryId: pets.id, description: 'Ração' });

    const del = await agent.delete(`/api/categories/${pets.id}`);
    expect(del.status).toBe(409);
    expect(del.body.code).toBe('CATEGORY_IN_USE');

    const kind = await agent.patch(`/api/categories/${pets.id}`).send({ kind: 'INCOME' });
    expect(kind.status).toBe(409);
    expect(kind.body.code).toBe('KIND_LOCKED');

    const merged = await agent.post(`/api/categories/${pets.id}/merge`).send({ targetId: outros.id });
    expect(merged.status).toBe(200);
    expect(merged.body.moved).toBe(1);
    const tx = (await agent.get('/api/transactions?month=2026-10')).body.transactions[0];
    expect(tx.categoryId).toBe(outros.id);
  });

  it('nome duplicado no mesmo tipo → 409, mas "Outros" existe em receita e despesa', async () => {
    const agent = await signUp('dupcat@x.com');
    const dup = await agent.post('/api/categories').send({ name: 'Mercado', kind: 'EXPENSE', color: '#2B8B9B' });
    expect(dup.status).toBe(409);
    const names = (await agent.get('/api/categories')).body.categories.filter((c: { name: string }) => c.name === 'Outros');
    expect(names).toHaveLength(2);
  });
});

describe('integridade do banco', () => {
  it('chaves estrangeiras valem no banco, não só na API', async () => {
    await signUp('fk@x.com');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'fk@x.com' } });
    const category = await prisma.category.findFirstOrThrow({ where: { userId: user.id } });
    await prisma.transaction.create({
      data: { userId: user.id, categoryId: category.id, description: 'x', amountCents: 100, date: '2026-10-01' },
    });
    // Categoria com lançamento não some nem por fora da API...
    await expect(prisma.category.delete({ where: { id: category.id } })).rejects.toMatchObject({ code: 'P2003' });
    // ...e lançamento não aponta para categoria inexistente.
    await expect(
      prisma.transaction.create({ data: { userId: user.id, categoryId: 'nao-existe', description: 'x', amountCents: 1, date: '2026-10-01' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('apagar o usuário direto no banco leva tudo junto (cascata sem esbarrar em NO ACTION)', async () => {
    const agent = await signUp('cascata@x.com');
    const { categories } = (await agent.get('/api/categories')).body;
    const { card } = (await agent.post('/api/cards').send({ name: 'C', color: '#6D50C2', closingDay: 3, dueDay: 10 })).body;
    await agent.post('/api/transactions').send({ amountCents: 900, date: '2026-10-01', categoryId: categories[0].id, cardId: card.id }).expect(201);
    await prisma.user.delete({ where: { email: 'cascata@x.com' } });
    expect(await prisma.transaction.count({ where: { cardId: card.id } })).toBe(0);
    expect(await prisma.card.count({ where: { id: card.id } })).toBe(0);
  });
});
