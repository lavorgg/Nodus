import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { configureDatabase, prisma } from '../src/config/database';
import { TERMS } from './helpers/fixtures';

/** v4.1 ponta a ponta: forma de pagamento e observação (Express + Postgres real). */
const app = createApp();
const TODAY = '2026-11-10';

beforeAll(async () => {
  await configureDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

type Tx = {
  id: string;
  description: string;
  amountCents: number;
  date: string;
  cardId: string | null;
  paymentMethod: string | null;
  note: string | null;
  installmentGroup: string | null;
  installmentIndex: number | null;
};

async function setup(email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Bia', email, password: 'senha-forte', ...TERMS }).expect(201);
  const { categories } = (await agent.get('/api/categories')).body as { categories: { id: string; name: string; kind: string }[] };
  const cat = (name: string, kind = 'EXPENSE') => categories.find((c) => c.name === name && c.kind === kind)!.id;
  const card = (await agent.post('/api/cards').send({ name: 'Nubank', color: '#6D50C2', closingDay: 28, dueDay: 5 }).expect(201))
    .body.card as { id: string };
  const all = async (month: string) => (await agent.get(`/api/transactions?month=${month}`)).body.transactions as Tx[];
  return { agent, cat, cardId: card.id, all };
}

describe('forma de pagamento', () => {
  it('lança com forma, devolve na listagem e não muda o saldo em conta', async () => {
    const { agent, cat } = await setup('forma1@x.com');
    await agent.post('/api/transactions').send({ amountCents: 300_000, date: '2026-11-05', categoryId: cat('Salário', 'INCOME'), paymentMethod: 'TRANSFERENCIA' }).expect(201);
    const boleto = await agent
      .post('/api/transactions')
      .send({ description: 'Condomínio', amountCents: 80_000, date: '2026-11-08', categoryId: cat('Moradia'), paymentMethod: 'BOLETO' })
      .expect(201);
    expect(boleto.body.transaction).toMatchObject({ paymentMethod: 'BOLETO', note: null, cardId: null });

    // Sem forma: continua aceito (lançamento rápido) e fica null.
    const plain = await agent.post('/api/transactions').send({ amountCents: 1_000, date: '2026-11-09', categoryId: cat('Mercado') }).expect(201);
    expect(plain.body.transaction.paymentMethod).toBeNull();

    const o = (await agent.get(`/api/overview?month=2026-11&today=${TODAY}`)).body;
    expect(o.account.balanceCents).toBe(300_000 - 80_000 - 1_000); // forma é só descritiva
  });

  it('recusa forma desconhecida e forma junto com cartão', async () => {
    const { agent, cat, cardId } = await setup('forma2@x.com');
    const bad = await agent.post('/api/transactions').send({ amountCents: 100, date: '2026-11-01', categoryId: cat('Mercado'), paymentMethod: 'BITCOIN' });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION');
    expect(bad.body.fields.paymentMethod).toBeTruthy();

    const both = await agent.post('/api/transactions').send({ amountCents: 100, date: '2026-11-01', categoryId: cat('Mercado'), cardId, paymentMethod: 'PIX' });
    expect(both.status).toBe(422);
    expect(both.body.fields.paymentMethod[0]).toMatch(/cartão/);
  });

  it('editar: mover para o cartão limpa a forma; pedir forma num lançamento do cartão é recusado', async () => {
    const { agent, cat, cardId } = await setup('forma3@x.com');
    const pix = (await agent.post('/api/transactions').send({ amountCents: 5_000, date: '2026-11-03', categoryId: cat('Lazer'), paymentMethod: 'PIX' })).body
      .transaction as Tx;

    const moved = await agent.patch(`/api/transactions/${pix.id}`).send({ cardId }).expect(200);
    expect(moved.body.transaction).toMatchObject({ cardId, paymentMethod: null });

    const refused = await agent.patch(`/api/transactions/${pix.id}`).send({ paymentMethod: 'DINHEIRO' });
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe('PAYMENT_METHOD_WITH_CARD');

    // Voltar para a conta escolhendo a forma na mesma edição.
    const back = await agent.patch(`/api/transactions/${pix.id}`).send({ cardId: null, paymentMethod: 'DINHEIRO' }).expect(200);
    expect(back.body.transaction).toMatchObject({ cardId: null, paymentMethod: 'DINHEIRO' });

    // Trocar só a forma, e depois apagar a forma (null).
    expect((await agent.patch(`/api/transactions/${pix.id}`).send({ paymentMethod: 'CHEQUE' })).body.transaction.paymentMethod).toBe('CHEQUE');
    expect((await agent.patch(`/api/transactions/${pix.id}`).send({ paymentMethod: null })).body.transaction.paymentMethod).toBeNull();
  });
});

describe('observação', () => {
  it('é opcional, aparada, e só espaços vira "sem observação"', async () => {
    const { agent, cat } = await setup('obs1@x.com');
    const t = (
      await agent
        .post('/api/transactions')
        .send({ amountCents: 4_290, date: '2026-11-02', categoryId: cat('Mercado'), note: '  feira da semana, paguei metade  ' })
        .expect(201)
    ).body.transaction as Tx;
    expect(t.note).toBe('feira da semana, paguei metade');
    expect(t.description).toBe('Mercado'); // a descrição continua a mesma regra de antes

    const blank = (await agent.patch(`/api/transactions/${t.id}`).send({ note: '   ' }).expect(200)).body.transaction as Tx;
    expect(blank.note).toBeNull();

    const added = (await agent.patch(`/api/transactions/${t.id}`).send({ note: 'adicionada depois' }).expect(200)).body.transaction as Tx;
    expect(added.note).toBe('adicionada depois');
  });

  it('recusa observação acima de 500 caracteres', async () => {
    const { agent, cat } = await setup('obs2@x.com');
    const res = await agent.post('/api/transactions').send({ amountCents: 100, date: '2026-11-02', categoryId: cat('Mercado'), note: 'x'.repeat(501) });
    expect(res.status).toBe(422);
    expect(res.body.fields.note[0]).toMatch(/500/);
    await agent.post('/api/transactions').send({ amountCents: 100, date: '2026-11-02', categoryId: cat('Mercado'), note: 'x'.repeat(500) }).expect(201);
  });

  it('compra parcelada: a observação nasce e muda em todas as parcelas; a descrição continua por parcela', async () => {
    const { agent, cat, cardId, all } = await setup('obs3@x.com');
    await agent
      .post('/api/transactions')
      .send({ description: 'Notebook', amountCents: 300_000, date: '2026-11-10', categoryId: cat('Compras'), cardId, installments: 3, note: 'para o trabalho' })
      .expect(201);

    const months = ['2026-11', '2026-12', '2027-01'];
    const parcels = (await Promise.all(months.map(all))).flat().filter((t) => t.description === 'Notebook');
    expect(parcels).toHaveLength(3);
    expect(parcels.every((p) => p.note === 'para o trabalho' && p.paymentMethod === null)).toBe(true);

    // Editar a observação na 2ª parcela muda as três.
    const second = parcels.find((p) => p.installmentIndex === 2)!;
    const edited = await agent.patch(`/api/transactions/${second.id}`).send({ note: 'nota fiscal na pasta azul' }).expect(200);
    expect(edited.body.transaction.note).toBe('nota fiscal na pasta azul');
    const after = (await Promise.all(months.map(all))).flat().filter((t) => t.installmentGroup === second.installmentGroup);
    expect(after.map((p) => p.note)).toEqual(['nota fiscal na pasta azul', 'nota fiscal na pasta azul', 'nota fiscal na pasta azul']);

    // A descrição segue a regra antiga: só a parcela editada.
    await agent.patch(`/api/transactions/${second.id}`).send({ description: 'Notebook (2ª)' }).expect(200);
    const descs = (await Promise.all(months.map(all))).flat().filter((t) => t.installmentGroup === second.installmentGroup);
    expect(descs.filter((p) => p.description === 'Notebook (2ª)')).toHaveLength(1);
    expect(descs.every((p) => p.note === 'nota fiscal na pasta azul')).toBe(true);

    // Apagar a observação também vale para a compra inteira.
    await agent.patch(`/api/transactions/${second.id}`).send({ note: '' }).expect(200);
    const cleared = (await Promise.all(months.map(all))).flat().filter((t) => t.installmentGroup === second.installmentGroup);
    expect(cleared.every((p) => p.note === null)).toBe(true);
  });

  it('a observação de uma compra parcelada não vaza para outra conta nem para outra compra', async () => {
    const ana = await setup('obs4@x.com');
    const eve = await setup('obs5@x.com');
    const mk = (s: Awaited<ReturnType<typeof setup>>, description: string) =>
      s.agent.post('/api/transactions').send({ description, amountCents: 20_000, date: '2026-11-10', categoryId: s.cat('Compras'), cardId: s.cardId, installments: 2 }).expect(201);
    const a1 = (await mk(ana, 'TV')).body.transaction as Tx;
    await mk(ana, 'Sofá');
    await mk(eve, 'TV');

    await ana.agent.patch(`/api/transactions/${a1.id}`).send({ note: 'só da TV da Ana' }).expect(200);
    expect((await eve.agent.patch(`/api/transactions/${a1.id}`).send({ note: 'invasão' })).status).toBe(404);

    const anaAll = [...(await ana.all('2026-11')), ...(await ana.all('2026-12'))];
    expect(anaAll.filter((t) => t.note === 'só da TV da Ana').map((t) => t.description)).toEqual(['TV', 'TV']);
    expect(anaAll.filter((t) => t.description === 'Sofá').every((t) => t.note === null)).toBe(true);
    const eveAll = [...(await eve.all('2026-11')), ...(await eve.all('2026-12'))];
    expect(eveAll.every((t) => t.note === null)).toBe(true);
  });

  it('busca encontra pela observação, e o CSV traz a forma e a observação', async () => {
    const { agent, cat, cardId } = await setup('obs6@x.com');
    await agent.post('/api/transactions').send({ description: 'Farmácia', amountCents: 8_990, date: '2026-11-04', categoryId: cat('Saúde'), paymentMethod: 'PIX', note: 'Remédio da mãe' });
    await agent.post('/api/transactions').send({ description: 'Luz', amountCents: 21_000, date: '2026-11-06', categoryId: cat('Moradia'), paymentMethod: 'BOLETO', note: '=HYPERLINK("x")' });
    await agent.post('/api/transactions').send({ description: 'Cinema', amountCents: 6_000, date: '2026-11-07', categoryId: cat('Lazer'), cardId });
    await agent.post('/api/transactions').send({ description: 'Pão', amountCents: 900, date: '2026-11-07', categoryId: cat('Mercado') });

    const found = (await agent.get('/api/transactions?q=remédio')).body.transactions as Tx[];
    expect(found.map((t) => t.description)).toEqual(['Farmácia']);
    expect(((await agent.get('/api/transactions?q=cinema')).body.transactions as Tx[]).map((t) => t.description)).toEqual(['Cinema']);

    const csv = (await agent.get('/api/transactions/export?month=2026-11')).text;
    expect(csv).toContain('data;descricao;categoria;tipo;valor;pagamento;parcela;observacao');
    expect(csv).toContain('04/11/2026;Farmácia;Saúde;despesa;-89,90;pix;;Remédio da mãe');
    // Observação também passa pela proteção contra fórmula no Excel.
    expect(csv).toContain(`06/11/2026;Luz;Moradia;despesa;-210,00;boleto;;"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('07/11/2026;Cinema;Lazer;despesa;-60,00;cartão Nubank;;');
    expect(csv).toContain('07/11/2026;Pão;Mercado;despesa;-9,00;conta;;');
  });

  it('exportação de dados (LGPD) inclui forma e observação', async () => {
    const { agent, cat } = await setup('obs7@x.com');
    await agent.post('/api/transactions').send({ amountCents: 1_500, date: '2026-11-04', categoryId: cat('Lazer'), paymentMethod: 'DINHEIRO', note: 'sorvete' });
    const data = (await agent.get('/api/account/export')).body;
    expect(data.transactions[0]).toMatchObject({ paymentMethod: 'DINHEIRO', note: 'sorvete' });
  });
});
