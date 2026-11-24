import { describe, expect, it } from 'vitest';
import {
  chartColors,
  EMPTY_FILTER,
  filterQuery,
  fitaGroups,
  matchesFilter,
  matchesPaidWith,
  paidWithLabel,
  paidWithOptions,
  parseFilter,
  reconcileFilter,
} from './filters';
import type { Card, Category, Transaction } from './types';

const cat = (id: string, name: string, kind: 'INCOME' | 'EXPENSE', color = '#2B67B8'): Category => ({
  id,
  name,
  kind,
  color,
  budgetCents: null,
  position: 0,
  transactionCount: 0,
});
const categories = [cat('mer', 'Mercado', 'EXPENSE', '#4C8A1C'), cat('res', 'Restaurantes', 'EXPENSE', '#4C8A1C'), cat('sal', 'Salário', 'INCOME')];
const card = (id: string, name: string): Card => ({
  id,
  name,
  color: '#6D50C2',
  closingDay: 28,
  dueDay: 5,
  limitCents: null,
  transactionCount: 0,
  owedCents: 0,
  futureCents: 0,
  availableLimitCents: null,
  statements: [],
});
const cards = [card('nu', 'Nubank')];

let seq = 0;
const tx = (date: string, categoryId: string, amountCents: number, more: Partial<Transaction> = {}): Transaction => ({
  id: `t${(seq += 1)}`,
  description: categoryId,
  amountCents,
  date,
  categoryId,
  kind: categoryId === 'sal' ? 'INCOME' : 'EXPENSE',
  cardId: null,
  statement: null,
  installmentGroup: null,
  installmentIndex: null,
  installmentCount: null,
  paymentMethod: null,
  note: null,
  createdAt: '2026-10-01T00:00:00Z',
  ...more,
});

describe('filtro guardado', () => {
  it('lê o que é válido e descarta o resto', () => {
    expect(parseFilter(null)).toEqual(EMPTY_FILTER);
    expect(parseFilter('{quebrado')).toEqual(EMPTY_FILTER);
    expect(parseFilter(JSON.stringify({ categoryIds: ['a', 'a', 7, 'b'], paidWith: 'method:BITCOIN' }))).toEqual({ categoryIds: ['a', 'b'], paidWith: null });
    expect(parseFilter(JSON.stringify({ categoryIds: ['1', '2', '3', '4', '5', '6', '7'], paidWith: 'card:nu' })).categoryIds).toHaveLength(6);
    expect(parseFilter(JSON.stringify({ paidWith: 'method:PIX' })).paidWith).toBe('method:PIX');
  });

  it('vira parâmetros da API', () => {
    expect(filterQuery(EMPTY_FILTER)).toBe('');
    expect(filterQuery({ categoryIds: ['mer', 'res'], paidWith: 'card:nu' })).toBe('&categories=mer,res&paidWith=card%3Anu');
  });

  it('tira categoria/cartão que não existem mais, só quando as listas chegaram', () => {
    const f = { categoryIds: ['mer', 'sumiu', 'sal'], paidWith: 'card:sumiu' as const };
    expect(reconcileFilter(f, null, null)).toBe(f);
    expect(reconcileFilter(f, categories, cards)).toEqual({ categoryIds: ['mer'], paidWith: null });
    const ok = { categoryIds: ['mer'], paidWith: 'card:nu' as const };
    expect(reconcileFilter(ok, categories, cards)).toBe(ok);
  });
});

describe('pago com', () => {
  it('opções agrupadas e rótulos', () => {
    const opts = paidWithOptions(cards);
    expect(opts.map((g) => g.group)).toEqual(['Cartão de crédito', 'Conta']);
    expect(opts[0]!.options.map((o) => o.value)).toEqual(['cards', 'card:nu']);
    expect(paidWithOptions([]).map((g) => g.group)).toEqual(['Conta']);
    expect(paidWithLabel('card:nu', cards)).toBe('Nubank');
    expect(paidWithLabel('method:BOLETO', cards)).toBe('Boleto');
    expect(paidWithLabel('method:none', cards)).toBe('Conta, forma não informada');
  });

  it('cada opção casa com o lançamento certo', () => {
    const c = { cardId: 'nu', paymentMethod: null };
    const p = { cardId: null, paymentMethod: 'PIX' as const };
    const n = { cardId: null, paymentMethod: null };
    expect([c, p, n].map((t) => matchesPaidWith(t, 'cards'))).toEqual([true, false, false]);
    expect([c, p, n].map((t) => matchesPaidWith(t, 'account'))).toEqual([false, true, true]);
    expect([c, p, n].map((t) => matchesPaidWith(t, 'method:PIX'))).toEqual([false, true, false]);
    expect([c, p, n].map((t) => matchesPaidWith(t, 'method:none'))).toEqual([false, false, true]);
  });
});

describe('Fita filtrada', () => {
  const list = [
    tx('2026-10-02', 'mer', 30_000, { paymentMethod: 'PIX' }),
    tx('2026-10-05', 'mer', 20_000, { cardId: 'nu' }),
    tx('2026-10-06', 'res', 9_000, { cardId: 'nu' }),
    tx('2026-10-25', 'mer', 7_000),
    tx('2026-10-05', 'sal', 500_000, { cardId: 'nu' }), // estorno/receita: nunca passa
  ];
  const byId = new Map(categories.map((c) => [c.id, c]));

  it('receita nunca passa no filtro', () => {
    expect(list.filter((t) => matchesFilter(t, { categoryIds: [], paidWith: 'card:nu' })).map((t) => t.categoryId)).toEqual(['mer', 'res']);
  });

  it('totais lado a lado por categoria, sem soma; programado separado', () => {
    expect(fitaGroups(list, { categoryIds: ['mer', 'res'], paidWith: null }, '2026-10-20', byId, cards).map((g) => [g.name, g.totalCents, g.scheduledCents])).toEqual([
      ['Mercado', 50_000, 7_000],
      ['Restaurantes', 9_000, 0],
    ]);
    expect(fitaGroups(list, { categoryIds: [], paidWith: 'card:nu' }, '2026-10-20', byId, cards).map((g) => [g.name, g.totalCents])).toEqual([
      ['Nubank', 29_000],
    ]);
  });
});

describe('cores lado a lado', () => {
  it('categorias com a mesma cor ganham cores diferentes no gráfico', () => {
    const colors = chartColors([
      { key: 'mer', color: '#4C8A1C' },
      { key: 'res', color: '#4c8a1c' },
    ]);
    expect(colors.mer).toBe('#4C8A1C');
    expect(colors.res).not.toBe('#4C8A1C');
  });
});
