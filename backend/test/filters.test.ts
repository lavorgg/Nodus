import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { configureDatabase, prisma } from '../src/config/database';
import { TERMS } from './helpers/fixtures';

/** v4.2 ponta a ponta: filtros do Painel em /api/overview (Express + Postgres real). */
const app = createApp();
const TODAY = '2026-10-20';

beforeAll(async () => {
  await configureDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function setup(email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Caio', email, password: 'senha-forte', ...TERMS }).expect(201);
  const { categories } = (await agent.get('/api/categories')).body as { categories: { id: string; name: string; kind: string }[] };
  const cat = (name: string, kind = 'EXPENSE') => categories.find((c) => c.name === name && c.kind === kind)!.id;
  const card = (await agent.post('/api/cards').send({ name: 'Nubank', color: '#6D50C2', closingDay: 28, dueDay: 5 }).expect(201)).body.card as { id: string };
  const add = (body: Record<string, unknown>) => agent.post('/api/transactions').send(body).expect(201);
  return { agent, cat, cardId: card.id, add };
}

const overview = (agent: request.Agent, extra = '') => agent.get(`/api/overview?month=2026-10&today=${TODAY}${extra}`);

describe('filtros do Painel', () => {
  it('categorias lado a lado; o Painel sem filtro continua igual', async () => {
    const { agent, cat, cardId, add } = await setup('filtro1@x.com');
    await add({ amountCents: 500_000, date: '2026-10-05', categoryId: cat('Salário', 'INCOME') });
    await add({ amountCents: 30_000, date: '2026-10-02', categoryId: cat('Mercado'), paymentMethod: 'PIX' });
    await add({ amountCents: 20_000, date: '2026-10-06', categoryId: cat('Mercado'), cardId });
    await add({ amountCents: 9_000, date: '2026-10-07', categoryId: cat('Restaurantes'), cardId });
    await add({ amountCents: 200_000, date: '2026-10-10', categoryId: cat('Moradia'), paymentMethod: 'BOLETO' });

    const plain = (await overview(agent).expect(200)).body;
    expect(plain.filtered).toBeNull();
    expect(plain.totals.expenseCents).toBe(259_000);
    expect(plain.paidWith.map((r: { label: string; totalCents: number }) => [r.label, r.totalCents])).toEqual([
      ['Boleto', 200_000],
      ['Pix', 30_000],
      ['Nubank', 29_000],
    ]);

    const res = await overview(agent, `&categories=${cat('Mercado')},${cat('Restaurantes')}`).expect(200);
    const f = res.body.filtered;
    expect(f.groups.map((g: { name: string; totalCents: number }) => [g.name, g.totalCents])).toEqual([
      ['Mercado', 50_000],
      ['Restaurantes', 9_000],
    ]);
    // O resto do Painel continua sem filtro (saldo não se divide).
    expect(res.body.totals.expenseCents).toBe(259_000);
    expect(res.body.account.balanceCents).toBe(500_000 - 30_000 - 200_000);
  });

  it('"pago com" por cartão e por forma', async () => {
    const { agent, cat, cardId, add } = await setup('filtro2@x.com');
    await add({ amountCents: 20_000, date: '2026-10-06', categoryId: cat('Mercado'), cardId });
    await add({ amountCents: 9_000, date: '2026-10-07', categoryId: cat('Restaurantes'), cardId });
    await add({ amountCents: 3_000, date: '2026-10-08', categoryId: cat('Mercado'), paymentMethod: 'PIX' });

    const byCard = (await overview(agent, `&paidWith=card:${cardId}`).expect(200)).body.filtered;
    expect(byCard.groups).toHaveLength(1);
    expect(byCard.groups[0]).toMatchObject({ name: 'Nubank', totalCents: 29_000 });
    expect(byCard.breakdown.by).toBe('category');

    const byPix = (await overview(agent, `&paidWith=method:PIX&categories=${cat('Mercado')}`).expect(200)).body.filtered;
    expect(byPix.groups[0]).toMatchObject({ name: 'Mercado', totalCents: 3_000, budgetCents: null });
    // Forma existe desde o 1º lançamento com forma (08/10): setembro fica "sem dado".
    expect(byPix.dataFrom).toBe('2026-10-08');
    expect(byPix.groups[0].previousToDateCents).toBeNull();
  });

  it('isolamento: categoria e cartão de outra conta não filtram nada', async () => {
    const ana = await setup('filtro3@x.com');
    const eve = await setup('filtro4@x.com');
    await eve.add({ amountCents: 1_000, date: '2026-10-02', categoryId: eve.cat('Mercado'), cardId: eve.cardId });

    const viaCategory = (await overview(ana.agent, `&categories=${eve.cat('Mercado')}`).expect(200)).body;
    expect(viaCategory.filtered).toBeNull();
    const viaCard = (await overview(ana.agent, `&paidWith=card:${eve.cardId}`).expect(200)).body;
    expect(viaCard.filtered).toBeNull();
    expect(viaCard.totals.expenseCents).toBe(0);
  });

  it('valida os parâmetros', async () => {
    const { agent, cat } = await setup('filtro5@x.com');
    const bad = await overview(agent, '&paidWith=method:BITCOIN');
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION');
    const tooMany = await overview(agent, `&categories=${['a', 'b', 'c', 'd', 'e', 'f', 'g'].join(',')}`);
    expect(tooMany.status).toBe(422);
    // Receita como filtro é ignorada (filtros são só de despesas).
    expect((await overview(agent, `&categories=${cat('Salário', 'INCOME')}`).expect(200)).body.filtered).toBeNull();
  });
});
