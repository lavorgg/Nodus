import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { TERMS } from './helpers/fixtures';
import { configureDatabase, prisma } from '../src/config/database';

/** Cartões ponta a ponta: Express + Prisma + Postgres real (mesmas migrations). */
const app = createApp();
const TODAY = '2026-10-07';

beforeAll(async () => {
  await configureDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

type Agent = ReturnType<typeof request.agent>;

async function setup(email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ana', email, password: 'senha-forte', ...TERMS }).expect(201);
  const { categories } = (await agent.get('/api/categories')).body as { categories: { id: string; name: string; kind: string }[] };
  const cat = (name: string, kind = 'EXPENSE') => categories.find((c) => c.name === name && c.kind === kind)!.id;
  const card = (await agent.post('/api/cards').send({ name: 'Nubank', color: '#6D50C2', closingDay: 28, dueDay: 5, limitCents: 500_000 }).expect(201))
    .body.card as { id: string };
  return { agent, cat, cardId: card.id };
}

const overview = async (agent: Agent, month = '2026-10') =>
  (await agent.get(`/api/overview?month=${month}&today=${TODAY}`)).body;
const cards = async (agent: Agent) => (await agent.get(`/api/cards?today=${TODAY}`)).body.cards;

describe('cartão de crédito', () => {
  it('compra no cartão é despesa no mês da compra, mas não sai da conta', async () => {
    const { agent, cat, cardId } = await setup('cartao1@x.com');
    await agent.post('/api/transactions').send({ amountCents: 500_000, date: '2026-10-05', categoryId: cat('Salário', 'INCOME') });
    const buy = await agent
      .post('/api/transactions')
      .send({ description: 'Mercado', amountCents: 40_000, date: '2026-10-06', categoryId: cat('Mercado'), cardId })
      .expect(201);

    expect(buy.body.transaction.statement).toBe('2026-11'); // antes do fechamento de 28/10
    const o = await overview(agent);
    expect(o.totals.expenseCents).toBe(40_000); // despesa conta em outubro
    expect(o.totals.cardExpenseCents).toBe(40_000);
    expect(o.account).toEqual({
      balanceCents: 500_000, // o dinheiro ainda está na conta
      cardsOwedCents: 40_000,
      availableCents: 460_000,
      futureInstallmentsCents: 0,
      receivableCents: 0,
    });
    expect(o.categories.find((c: { name: string }) => c.name === 'Mercado').totalCents).toBe(40_000);
  });

  it('pagar a fatura tira da conta e zera a dívida — sem nova despesa', async () => {
    const { agent, cat, cardId } = await setup('cartao2@x.com');
    await agent.post('/api/transactions').send({ amountCents: 500_000, date: '2026-09-05', categoryId: cat('Salário', 'INCOME') });
    // compra em setembro → fatura de outubro (fechou 28/09, vence 05/10)
    await agent.post('/api/transactions').send({ amountCents: 30_000, date: '2026-09-10', categoryId: cat('Lazer'), cardId });

    const [card] = await cards(agent);
    const oct = card.statements.find((s: { statement: string }) => s.statement === '2026-10');
    expect(oct).toMatchObject({ totalCents: 30_000, remainingCents: 30_000, status: 'overdue', dueDate: '2026-10-05' });

    const paid = await agent.post(`/api/cards/${cardId}/payments?today=${TODAY}`).send({ statement: '2026-10', amountCents: 30_000, date: '2026-10-05' });
    expect(paid.status).toBe(201);

    const o = await overview(agent);
    expect(o.totals.expenseCents).toBe(0); // outubro: pagamento NÃO é despesa
    expect(o.account).toMatchObject({ balanceCents: 470_000, cardsOwedCents: 0, availableCents: 470_000 });
    const sep = await overview(agent, '2026-09');
    expect(sep.totals.expenseCents).toBe(30_000); // a despesa continua em setembro

    const after = (await cards(agent))[0].statements.find((s: { statement: string }) => s.statement === '2026-10');
    expect(after).toMatchObject({ paidCents: 30_000, remainingCents: 0, status: 'paid' });

    // o pagamento aparece na fita de outubro como transferência
    const list = (await agent.get('/api/transactions?month=2026-10')).body;
    expect(list.payments).toHaveLength(1);
    expect(list.transactions).toHaveLength(0);
  });

  it('pagamento parcial, valor acima do restante e fatura já paga', async () => {
    const { agent, cat, cardId } = await setup('cartao3@x.com');
    await agent.post('/api/transactions').send({ amountCents: 10_000, date: '2026-09-10', categoryId: cat('Lazer'), cardId });
    const pay = (amountCents: number) =>
      agent.post(`/api/cards/${cardId}/payments?today=${TODAY}`).send({ statement: '2026-10', amountCents, date: TODAY });

    expect((await pay(4_000)).status).toBe(201);
    const over = await pay(7_000);
    expect(over.status).toBe(422);
    expect(over.body.code).toBe('OVERPAY');
    expect((await pay(6_000)).status).toBe(201);
    expect((await pay(1)).body.code).toBe('NOTHING_TO_PAY');

    // desfazer um pagamento devolve o saldo à fatura
    const { payments } = (await agent.get(`/api/cards/${cardId}/statements/2026-10`)).body;
    await agent.delete(`/api/cards/payments/${payments[0].id}`).expect(204);
    const st = (await cards(agent))[0].statements.find((s: { statement: string }) => s.statement === '2026-10');
    expect(st.remainingCents).toBe(4_000);
  });

  it('parcelado: N lançamentos mensais, somam o total, cada um na sua fatura', async () => {
    const { agent, cat, cardId } = await setup('cartao4@x.com');
    const res = await agent
      .post('/api/transactions')
      .send({ description: 'Notebook', amountCents: 100_000, date: '2026-10-06', categoryId: cat('Compras'), cardId, installments: 3 })
      .expect(201);
    expect(res.body.created).toBe(3);

    const rows = await prisma.transaction.findMany({
      where: { installmentGroup: res.body.transaction.installmentGroup },
      orderBy: { installmentIndex: 'asc' },
      select: { amountCents: true, date: true, statement: true, installmentIndex: true, installmentCount: true },
    });
    expect(rows.map((r) => r.amountCents)).toEqual([33_334, 33_333, 33_333]);
    expect(rows.map((r) => r.date)).toEqual(['2026-10-06', '2026-11-06', '2026-12-06']);
    expect(rows.map((r) => r.statement)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(rows.every((r) => r.installmentCount === 3)).toBe(true);

    const o = await overview(agent);
    expect(o.totals.expenseCents).toBe(33_334); // só a parcela de outubro conta em outubro
    expect(o.account.futureInstallmentsCents).toBe(66_666);

    const [card] = await cards(agent);
    expect(card.futureCents).toBe(66_666);
    expect(card.availableLimitCents).toBe(500_000 - 100_000); // limite compromete a compra toda

    // apagar a compra apaga todas as parcelas
    const del = await agent.delete(`/api/transactions/${res.body.transaction.id}?scope=group`).expect(200);
    expect(del.body.removed).toBe(3);
  });

  it('regras de validação do parcelamento e do cartão', async () => {
    const { agent, cat, cardId } = await setup('cartao5@x.com');
    const noCard = await agent.post('/api/transactions').send({ amountCents: 9_000, date: TODAY, categoryId: cat('Compras'), installments: 3 });
    expect(noCard.status).toBe(422);
    expect(noCard.body.error).toMatch(/cartão/);

    const same = await agent.post('/api/cards').send({ name: 'X', color: '#2B67B8', closingDay: 10, dueDay: 10 });
    expect(same.status).toBe(422);
    expect((await agent.post('/api/cards').send({ name: 'Nubank', color: '#2B67B8', closingDay: 1, dueDay: 9 })).body.code).toBe('CARD_EXISTS');

    // parcela não troca de cartão; compra simples troca e recalcula a fatura
    const parc = (await agent.post('/api/transactions').send({ amountCents: 9_000, date: TODAY, categoryId: cat('Compras'), cardId, installments: 3 })).body.transaction;
    expect((await agent.patch(`/api/transactions/${parc.id}`).send({ cardId: null })).body.code).toBe('INSTALLMENT_CARD_LOCKED');

    const one = (await agent.post('/api/transactions').send({ amountCents: 5_000, date: TODAY, categoryId: cat('Lazer') })).body.transaction;
    expect(one.statement).toBeNull();
    const moved = (await agent.patch(`/api/transactions/${one.id}`).send({ cardId })).body.transaction;
    expect(moved.statement).toBe('2026-11');
    const redated = (await agent.patch(`/api/transactions/${one.id}`).send({ date: '2026-10-29' })).body.transaction;
    expect(redated.statement).toBe('2026-12'); // depois do fechamento de 28/10

    // cartão com lançamentos não é excluído
    expect((await agent.delete(`/api/cards/${cardId}`)).body.code).toBe('CARD_IN_USE');
  });

  it('mudar o dia de fechamento recalcula só faturas sem pagamento', async () => {
    const { agent, cat, cardId } = await setup('cartao6@x.com');
    const paidTx = (await agent.post('/api/transactions').send({ amountCents: 1_000, date: '2026-09-20', categoryId: cat('Lazer'), cardId })).body.transaction;
    const openTx = (await agent.post('/api/transactions').send({ amountCents: 2_000, date: '2026-10-06', categoryId: cat('Lazer'), cardId })).body.transaction;
    await agent.post(`/api/cards/${cardId}/payments?today=${TODAY}`).send({ statement: '2026-10', amountCents: 1_000, date: '2026-10-05' }).expect(201);

    // novo ciclo: fecha 3, vence 10 → compra de 06/10 passa para a fatura de novembro (fecha 03/11)
    await agent.patch(`/api/cards/${cardId}`).send({ closingDay: 3, dueDay: 10 }).expect(200);
    const get = (id: string) => prisma.transaction.findUnique({ where: { id }, select: { statement: true } });
    expect((await get(paidTx.id))?.statement).toBe('2026-10'); // fatura paga: congelada
    expect((await get(openTx.id))?.statement).toBe('2026-11');
  });

  it('estorno no cartão (categoria de receita) abate a fatura', async () => {
    const { agent, cat, cardId } = await setup('cartao7@x.com');
    await agent.post('/api/transactions').send({ amountCents: 20_000, date: TODAY, categoryId: cat('Compras'), cardId });
    await agent.post('/api/transactions').send({ description: 'Estorno', amountCents: 5_000, date: TODAY, categoryId: cat('Outros', 'INCOME'), cardId });
    const st = (await cards(agent))[0].statements.find((s: { status: string }) => s.status === 'open');
    expect(st.totalCents).toBe(15_000);
    expect((await overview(agent)).account.cardsOwedCents).toBe(15_000);
  });

  it('isolamento: ninguém usa, vê ou paga o cartão de outra conta', async () => {
    const ana = await setup('cartao8@x.com');
    const eve = await setup('cartao9@x.com');
    await ana.agent.post('/api/transactions').send({ amountCents: 1_000, date: '2026-09-10', categoryId: ana.cat('Lazer'), cardId: ana.cardId });

    const useOther = await eve.agent.post('/api/transactions').send({ amountCents: 1, date: TODAY, categoryId: eve.cat('Lazer'), cardId: ana.cardId });
    expect(useOther.status).toBe(422);
    expect((await eve.agent.get(`/api/cards/${ana.cardId}/statements/2026-10`)).status).toBe(404);
    expect((await eve.agent.post(`/api/cards/${ana.cardId}/payments`).send({ statement: '2026-10', amountCents: 1, date: TODAY })).status).toBe(404);
    expect((await eve.agent.patch(`/api/cards/${ana.cardId}`).send({ name: 'meu' })).status).toBe(404);
  });

  it('CSV traz meio de pagamento e parcela', async () => {
    const { agent, cat, cardId } = await setup('cartao10@x.com');
    await agent.post('/api/transactions').send({ description: 'TV', amountCents: 20_000, date: '2026-10-02', categoryId: cat('Compras'), cardId, installments: 2 });
    const csv = (await agent.get('/api/transactions/export?month=2026-10')).text;
    expect(csv).toContain('02/10/2026;TV;Compras;despesa;-100,00;cartão Nubank;1/2');
  });
});
