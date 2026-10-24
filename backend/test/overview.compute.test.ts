import { describe, expect, it } from 'vitest';
import { buildFlow, computeOverview, type CategoryIn, type TransactionIn } from '../src/modules/overview/overview.compute';

const cats: CategoryIn[] = [
  { id: 'sal', name: 'Salário', color: '#1D6B4F', kind: 'INCOME', budgetCents: null },
  { id: 'mor', name: 'Moradia', color: '#4F7EA3', kind: 'EXPENSE', budgetCents: null },
  { id: 'mer', name: 'Mercado', color: '#7F8A35', kind: 'EXPENSE', budgetCents: 100_000 },
];

let seq = 0;
const tx = (date: string, categoryId: string, amountCents: number): TransactionIn => ({
  id: `t${(seq += 1)}`,
  description: categoryId,
  amountCents,
  date,
  categoryId,
});

/** Três meses "típicos": salário dia 5, aluguel dia 10, mercado dia 2 e 20. */
function typicalMonth(month: string): TransactionIn[] {
  return [
    tx(`${month}-05`, 'sal', 500_000),
    tx(`${month}-10`, 'mor', 200_000),
    tx(`${month}-02`, 'mer', 30_000),
    tx(`${month}-20`, 'mer', 30_000),
  ];
}

describe('computeOverview', () => {
  const history = [...typicalMonth('2026-07'), ...typicalMonth('2026-08'), ...typicalMonth('2026-09')];

  it('projeta pelo calendário histórico, não linearmente', () => {
    // Hoje é dia 3: só o mercado do dia 2 aconteceu. Aluguel e salário ainda não.
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-03',
      categories: cats,
      transactions: [...history, tx('2026-10-02', 'mer', 30_000)],
      balanceSums: [],
    });

    expect(o.elapsedDays).toBe(3);
    // gasto até hoje (300) + o que costuma vir do dia 4 ao fim (2000 + 300)
    expect(o.projection?.expenseCents).toBe(260_000);
    // salário ainda não caiu, mas a projeção de receita o considera
    expect(o.projection?.incomeCents).toBe(500_000);
    expect(o.projection?.netCents).toBe(240_000);
    // Uma projeção linear daria 300 * 31 / 3 = R$ 3.100 — erro de quase 20%.
    expect(o.projection?.expenseCents).not.toBe(Math.round((30_000 / 3) * 31));
  });

  it('compara com o mês passado ATÉ O MESMO DIA', () => {
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-03',
      categories: cats,
      transactions: [...history, tx('2026-10-02', 'mer', 30_000)],
      balanceSums: [],
    });
    // setembro até o dia 3: só o mercado do dia 2 (o aluguel do dia 10 não entra)
    expect(o.totals.previousToDate).toEqual({ incomeCents: 0, expenseCents: 30_000, day: 3 });
    expect(o.totals.previous.expenseCents).toBe(260_000);
  });

  it('lançamento com data depois de hoje é "programado", fora dos totais até hoje', () => {
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-07',
      categories: cats,
      transactions: [tx('2026-10-02', 'mer', 30_000), tx('2026-10-21', 'mer', 50_000), tx('2026-10-25', 'sal', 9_000)],
      balanceSums: [],
    });
    expect(o.totals.expenseCents).toBe(30_000);
    expect(o.totals.incomeCents).toBe(0);
    expect(o.totals.scheduled).toEqual({ expenseCents: 50_000, incomeCents: 9_000, count: 2 });
    expect(o.categories.find((c) => c.id === 'mer')).toMatchObject({ totalCents: 30_000, scheduledCents: 50_000 });
    expect(o.top.map((t) => t.amountCents)).toEqual([30_000]);
    // mês passado: tudo já aconteceu, nada é programado
    const past = computeOverview({ month: '2026-10', today: '2026-11-15', categories: cats, transactions: [tx('2026-10-21', 'mer', 50_000)], balanceSums: [] });
    expect(past.totals.expenseCents).toBe(50_000);
    expect(past.totals.scheduled.count).toBe(0);
  });

  it('não projeta meses passados', () => {
    const o = computeOverview({ month: '2026-09', today: '2026-10-03', categories: cats, transactions: history, balanceSums: [] });
    expect(o.projection).toBeNull();
    expect(o.elapsedDays).toBe(30);
    expect(o.totals.netCents).toBe(240_000);
  });

  it('saldo acumulado soma receitas e subtrai despesas', () => {
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-03',
      categories: cats,
      transactions: [],
      balanceSums: [
        { categoryId: 'sal', sumCents: 1_000_000 },
        { categoryId: 'mor', sumCents: 400_000 },
        { categoryId: 'fantasma', sumCents: 999 }, // categoria inexistente é ignorada
      ],
    });
    expect(o.totals.balanceCents).toBe(600_000);
  });

  it('curva de ritmo: valor atual some depois de hoje e orçamento é linear', () => {
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-03',
      categories: cats,
      transactions: [...history, tx('2026-10-02', 'mer', 30_000)],
      balanceSums: [],
    });
    expect(o.pace).toHaveLength(31);
    expect(o.pace[1]?.currentCents).toBe(30_000);
    expect(o.pace[3]?.currentCents).toBeNull();
    expect(o.pace[30]?.budgetCents).toBe(100_000);
    // degrau do aluguel aparece na projeção no dia 10
    expect((o.pace[9]?.projectedCents ?? 0) - (o.pace[8]?.projectedCents ?? 0)).toBe(200_000);
  });

  it('conta dias sem gasto e calcula média por dia da semana', () => {
    const o = computeOverview({
      month: '2026-10',
      today: '2026-10-03',
      categories: cats,
      transactions: [tx('2026-10-02', 'mer', 7_000)],
      balanceSums: [],
    });
    expect(o.totals.zeroSpendDays).toBe(2);
    expect(o.weekdays).toHaveLength(7);
  });
});

describe('buildFlow', () => {
  const row = (id: string, kind: 'INCOME' | 'EXPENSE', totalCents: number) => ({
    id,
    name: id,
    color: '#000000',
    kind,
    totalCents,
    scheduledCents: 0,
    budgetCents: null,
    share: 0,
    count: 1,
  });

  it('mês com sobra: receitas → Mês → despesas + Sobra, valores conservados', () => {
    const flow = buildFlow([row('sal', 'INCOME', 1000), row('a', 'EXPENSE', 300), row('b', 'EXPENSE', 200)], 1000, 500)!;
    const hub = flow.nodes.findIndex((n) => n.role === 'hub');
    const inflow = flow.links.filter((l) => l.target === hub).reduce((a, l) => a + l.valueCents, 0);
    const outflow = flow.links.filter((l) => l.source === hub).reduce((a, l) => a + l.valueCents, 0);
    expect(inflow).toBe(outflow);
    expect(flow.nodes.some((n) => n.role === 'saving' && n.valueCents === 500)).toBe(true);
  });

  it('mês no vermelho: a diferença sai "Do saldo"', () => {
    const flow = buildFlow([row('sal', 'INCOME', 300), row('a', 'EXPENSE', 500)], 300, 500)!;
    expect(flow.nodes.find((n) => n.role === 'deficit')?.valueCents).toBe(200);
    expect(flow.nodes.some((n) => n.role === 'saving')).toBe(false);
  });

  it('agrupa a cauda longa em "Outras despesas"', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`d${i}`, 'EXPENSE', 100 - i));
    const flow = buildFlow(rows, 0, rows.reduce((a, r) => a + r.totalCents, 0))!;
    const sinks = flow.nodes.filter((n) => n.role === 'sink');
    expect(sinks).toHaveLength(6);
    expect(sinks.at(-1)?.name).toBe('Outras despesas');
  });

  it('mês vazio não tem fluxo', () => {
    expect(buildFlow([], 0, 0)).toBeNull();
  });
});
