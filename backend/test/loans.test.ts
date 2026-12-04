import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { configureDatabase, prisma } from '../src/config/database';
import { outstandingAt, receivableAt } from '../src/modules/loans/loans.balance';
import { TERMS } from './helpers/fixtures';

/**
 * v4.4 ponta a ponta: empréstimo "a receber" (Express + Postgres real).
 * Regra central: sai da conta e do Disponível, NÃO é despesa; devolução volta
 * para a conta; "virou gasto" vira despesa sem a conta perder duas vezes.
 */
const app = createApp();
const TODAY = '2026-12-04';

beforeAll(async () => {
  await configureDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

type Loan = {
  id: string;
  person: string;
  amountCents: number;
  date: string;
  paymentMethod: string | null;
  note: string | null;
  repaidCents: number;
  writtenOffCents: number;
  outstandingCents: number;
  status: 'open' | 'repaid' | 'written_off';
  repayments: { id: string; amountCents: number; date: string }[];
  writeOffTransaction: { id: string; amountCents: number; date: string; categoryId: string } | null;
};

async function setup(email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Gabi', email, password: 'senha-forte', ...TERMS }).expect(201);
  const { categories } = (await agent.get('/api/categories')).body as { categories: { id: string; name: string; kind: string }[] };
  const cat = (name: string, kind = 'EXPENSE') => categories.find((c) => c.name === name && c.kind === kind)!.id;
  // R$ 1.000 de salário no mês passado: base do saldo.
  await agent.post('/api/transactions').send({ amountCents: 100_000, date: '2026-11-05', categoryId: cat('Salário', 'INCOME') }).expect(201);
  const overview = async (month = '2026-12') => (await agent.get(`/api/overview?month=${month}&today=${TODAY}`)).body;
  const loans = async () => (await agent.get('/api/loans')).body.loans as Loan[];
  return { agent, cat, overview, loans };
}

describe('loans.balance (puro)', () => {
  const loan = {
    amountCents: 10_000,
    date: '2026-12-02',
    repayments: [
      { amountCents: 3_000, date: '2026-12-10' },
      { amountCents: 2_000, date: '2027-01-05' },
    ],
    writeOffTransaction: { amountCents: 5_000, date: '2027-02-01' },
  };
  it('conta só o que aconteceu até a data', () => {
    expect(outstandingAt(loan, '2026-12-01')).toBe(0); // ainda não existia
    expect(outstandingAt(loan, '2026-12-31')).toBe(7_000);
    expect(outstandingAt(loan, '2027-01-31')).toBe(5_000);
    expect(outstandingAt(loan, '2027-02-01')).toBe(0);
    expect(receivableAt([loan, { ...loan, repayments: [], writeOffTransaction: null }], '2026-12-31')).toBe(17_000);
  });
});

describe('empréstimo a receber', () => {
  it('sai da conta e do Disponível, mas não é despesa', async () => {
    const { agent, overview } = await setup('emp1@x.com');
    const created = await agent
      .post('/api/loans')
      .send({ person: 'Kaynan', amountCents: 5_000, date: '2026-12-02', paymentMethod: 'PIX', note: 'Empréstimo' })
      .expect(201);
    expect(created.body.loan).toMatchObject({ person: 'Kaynan', outstandingCents: 5_000, status: 'open', paymentMethod: 'PIX' });

    const o = await overview();
    expect(o.account.balanceCents).toBe(100_000 - 5_000);
    expect(o.account.availableCents).toBe(100_000 - 5_000);
    expect(o.account.receivableCents).toBe(5_000);
    expect(o.totals.expenseCents).toBe(0); // não é gasto
    expect(o.categories.every((c: { totalCents: number }) => c.totalCents === 0 || c.totalCents === 100_000)).toBe(true);

    // Mês anterior ao empréstimo: nada muda.
    const nov = await overview('2026-11');
    expect(nov.account.balanceCents).toBe(100_000);
    expect(nov.account.receivableCents).toBe(0);
  });

  it('devolução parcial volta para a conta; não aceita passar do que falta', async () => {
    const { agent, overview, loans } = await setup('emp2@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Ana', amountCents: 10_000, date: '2026-12-01' }).expect(201)).body.loan;

    const partial = await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 3_000, date: '2026-12-03' }).expect(201);
    expect(partial.body.loan).toMatchObject({ repaidCents: 3_000, outstandingCents: 7_000, status: 'open' });

    const tooMuch = await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 7_001, date: '2026-12-04' }).expect(422);
    expect(tooMuch.body.code).toBe('ABOVE_OUTSTANDING');
    expect(tooMuch.body.error).toContain('R$ 70,00');

    const before = await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 100, date: '2026-11-30' }).expect(422);
    expect(before.body.code).toBe('BEFORE_LOAN');

    const o = await overview();
    expect(o.account.balanceCents).toBe(100_000 - 7_000);
    expect(o.account.receivableCents).toBe(7_000);
    expect(o.totals.incomeCents).toBe(0); // devolução não é receita

    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 7_000, date: '2026-12-04' }).expect(201);
    const [done] = await loans();
    expect(done).toMatchObject({ status: 'repaid', outstandingCents: 0 });
    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 1, date: '2026-12-04' }).expect(422);

    // Apagar uma devolução reabre.
    await agent.delete(`/api/loans/repayments/${done!.repayments[0]!.id}`).expect(204);
    expect((await loans())[0]).toMatchObject({ status: 'open', outstandingCents: 3_000 });
  });

  it('duas devoluções ao mesmo tempo não passam do que falta', async () => {
    const { agent, loans } = await setup('emp3@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Leo', amountCents: 5_000, date: '2026-12-01' }).expect(201)).body.loan;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 2_000, date: '2026-12-02' })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect((await loans())[0]!.repaidCents).toBe(4_000);
  });

  it('"virou gasto": o que falta vira despesa, e a conta não perde duas vezes', async () => {
    const { agent, cat, overview, loans } = await setup('emp4@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Rui', amountCents: 10_000, date: '2026-12-01', note: 'show' }).expect(201)).body.loan;
    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 4_000, date: '2026-12-02' }).expect(201);

    const income = await agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-03', categoryId: cat('Salário', 'INCOME') }).expect(422);
    expect(income.body.code).toBe('BAD_CATEGORY');

    const wo = await agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-03', categoryId: cat('Lazer') }).expect(201);
    expect(wo.body.loan).toMatchObject({ status: 'written_off', writtenOffCents: 6_000, outstandingCents: 0 });
    await agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-03', categoryId: cat('Lazer') }).expect(409);

    const o = await overview();
    expect(o.account.balanceCents).toBe(100_000 - 6_000); // −10.000 + 4.000, uma vez só
    expect(o.account.receivableCents).toBe(0);
    expect(o.totals.expenseCents).toBe(6_000); // agora é gasto, no mês da baixa
    const lazer = o.categories.find((c: { name: string }) => c.name === 'Lazer');
    expect(lazer.totalCents).toBe(6_000);
    const txs = (await agent.get('/api/transactions?month=2026-12')).body.transactions as { description: string; note: string | null }[];
    expect(txs[0]).toMatchObject({ description: 'Empréstimo não devolvido: Rui', note: 'show' });

    // Apagar a despesa da baixa reabre o empréstimo, com o saldo intacto.
    await agent.delete(`/api/transactions/${wo.body.loan.writeOffTransaction.id}`).expect(200);
    expect((await loans())[0]).toMatchObject({ status: 'open', outstandingCents: 6_000 });
    expect((await overview()).account.balanceCents).toBe(100_000 - 6_000);

    // Desfazer pela rota também funciona.
    await agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-03', categoryId: cat('Lazer') }).expect(201);
    await agent.delete(`/api/loans/${id}/write-off`).expect(200);
    expect((await overview()).totals.expenseCents).toBe(0);
  });

  it('converte uma despesa já lançada (o caso do Kaynan) sem mexer no saldo', async () => {
    const { agent, cat, overview, loans } = await setup('emp5@x.com');
    const tx = (
      await agent
        .post('/api/transactions')
        .send({ description: 'Kaynan', amountCents: 5_000, date: '2026-12-02', categoryId: cat('Outros'), paymentMethod: 'PIX', note: 'Empréstimo' })
        .expect(201)
    ).body.transaction as { id: string };
    const before = await overview();
    expect(before.totals.expenseCents).toBe(5_000);

    const conv = await agent.post(`/api/loans/from-transaction/${tx.id}`).expect(201);
    expect(conv.body.loan).toMatchObject({ person: 'Kaynan', amountCents: 5_000, date: '2026-12-02', paymentMethod: 'PIX', note: 'Empréstimo' });

    const after = await overview();
    expect(after.account.balanceCents).toBe(before.account.balanceCents);
    expect(after.totals.expenseCents).toBe(0);
    expect(after.account.receivableCents).toBe(5_000);
    expect((await agent.get('/api/transactions?month=2026-12')).body.transactions).toHaveLength(0);
    expect(await loans()).toHaveLength(1);

    // Não converte de novo nem converte cartão/receita.
    await agent.post(`/api/loans/from-transaction/${tx.id}`).expect(404);
    const card = (await agent.post('/api/cards').send({ name: 'C6', color: '#222222', closingDay: 4, dueDay: 10 }).expect(201)).body.card;
    const onCard = (await agent.post('/api/transactions').send({ amountCents: 900, date: '2026-12-02', categoryId: cat('Outros'), cardId: card.id }).expect(201)).body.transaction;
    expect((await agent.post(`/api/loans/from-transaction/${onCard.id}`).expect(422)).body.code).toBe('CARD_LOAN');
  });

  it('apagar o empréstimo apaga devoluções e a despesa da baixa', async () => {
    const { agent, cat, overview } = await setup('emp6@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Zé', amountCents: 3_000, date: '2026-12-01' }).expect(201)).body.loan;
    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 1_000, date: '2026-12-02' }).expect(201);
    await agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-03', categoryId: cat('Outros') }).expect(201);
    await agent.delete(`/api/loans/${id}`).expect(204);
    const o = await overview();
    expect(o.account.balanceCents).toBe(100_000);
    expect(o.totals.expenseCents).toBe(0);
    expect(await prisma.loanRepayment.count({ where: { loanId: id } })).toBe(0);
  });

  it('editar não deixa o valor abaixo do devolvido nem a data depois da devolução', async () => {
    const { agent } = await setup('emp7@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Bia', amountCents: 5_000, date: '2026-12-01' }).expect(201)).body.loan;
    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 2_000, date: '2026-12-03' }).expect(201);
    expect((await agent.patch(`/api/loans/${id}`).send({ amountCents: 1_999 }).expect(422)).body.code).toBe('BELOW_SETTLED');
    expect((await agent.patch(`/api/loans/${id}`).send({ date: '2026-12-04' }).expect(422)).body.code).toBe('AFTER_SETTLEMENT');
    const ok = await agent.patch(`/api/loans/${id}`).send({ amountCents: 2_000, person: 'Beatriz' }).expect(200);
    expect(ok.body.loan).toMatchObject({ person: 'Beatriz', status: 'repaid' });
  });

  it('isolamento: ninguém vê nem mexe no empréstimo de outra conta', async () => {
    const a = await setup('emp8a@x.com');
    const b = await setup('emp8b@x.com');
    const { id } = (await a.agent.post('/api/loans').send({ person: 'X', amountCents: 1_000, date: '2026-12-01' }).expect(201)).body.loan;
    expect(await b.loans()).toHaveLength(0);
    await b.agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 100, date: '2026-12-02' }).expect(404);
    await b.agent.patch(`/api/loans/${id}`).send({ person: 'Y' }).expect(404);
    await b.agent.delete(`/api/loans/${id}`).expect(404);
    await b.agent.post(`/api/loans/${id}/write-off`).send({ date: '2026-12-02', categoryId: b.cat('Outros') }).expect(404);
    expect((await a.loans())[0]!.person).toBe('X');
  });

  it('validação: pessoa, valor e forma', async () => {
    const { agent } = await setup('emp9@x.com');
    await agent.post('/api/loans').send({ person: ' ', amountCents: 100, date: '2026-12-01' }).expect(422);
    await agent.post('/api/loans').send({ person: 'A', amountCents: 0, date: '2026-12-01' }).expect(422);
    await agent.post('/api/loans').send({ person: 'A', amountCents: 100, date: '2026-12-01', paymentMethod: 'CARTAO' }).expect(422);
  });

  it('exportação e exclusão da conta incluem os empréstimos', async () => {
    const { agent } = await setup('emp10@x.com');
    const { id } = (await agent.post('/api/loans').send({ person: 'Lia', amountCents: 2_000, date: '2026-12-01' }).expect(201)).body.loan;
    await agent.post(`/api/loans/${id}/repayments`).send({ amountCents: 500, date: '2026-12-02' }).expect(201);
    const exp = (await agent.get('/api/account/export')).body;
    expect(exp.loans).toHaveLength(1);
    expect(exp.loanRepayments).toHaveLength(1);
    expect(exp.loans[0].userId).toBeUndefined();
  });
});
