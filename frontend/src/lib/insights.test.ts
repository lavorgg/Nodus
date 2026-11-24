import { describe, expect, it } from 'vitest';
import { buildInsights } from './insights';
import type { Overview } from './types';

function overview(partial: Partial<Overview['totals']> = {}, extra: Partial<Overview> = {}): Overview {
  return {
    month: '2026-10',
    today: '2026-10-10',
    daysInMonth: 31,
    elapsedDays: 10,
    isCurrentMonth: true,
    totals: {
      incomeCents: 500_000,
      expenseCents: 100_000,
      netCents: 400_000,
      savingsRate: 0.8,
      balanceCents: 0,
      cardExpenseCents: 0,
      scheduled: { expenseCents: 0, incomeCents: 0, count: 0 },
      transactionCount: 10,
      zeroSpendDays: 3,
      previous: { incomeCents: 0, expenseCents: 0, netCents: 0 },
      previousToDate: { incomeCents: 0, expenseCents: 150_000, day: 10 },
      ...partial,
    },
    account: { balanceCents: 0, cardsOwedCents: 0, availableCents: 0, futureInstallmentsCents: 0 },
    projection: null,
    pace: [],
    categories: [],
    flow: null,
    months: [],
    heatmap: { start: '', end: '', maxCents: 0, days: {} },
    weekdays: [],
    top: [],
    paidWith: [],
    filtered: null,
    ...extra,
  };
}

describe('buildInsights', () => {
  it('compara com a mesma janela de dias do mês passado', () => {
    const pace = buildInsights(overview()).find((i) => i.id === 'pace');
    expect(pace?.tone).toBe('good');
    expect(pace?.text).toContain('33% menos');
    expect(pace?.text).toContain('até o dia 10 do mês passado');
  });

  it('aponta orçamento estourado antes de qualquer outro alerta', () => {
    const o = overview({}, {
      categories: [
        { id: 'a', name: 'Lazer', color: '#000', kind: 'EXPENSE', totalCents: 50_000, scheduledCents: 0, budgetCents: 40_000, share: 0.5, count: 1 },
      ],
    });
    const b = buildInsights(o).find((i) => i.id === 'budget');
    expect(b?.tone).toBe('bad');
    expect(b?.text).toContain('Lazer passou do orçamento em R$ 100,00');
  });

  it('avisa quando parcelas programadas vão estourar o orçamento', () => {
    const o = overview({}, {
      categories: [
        { id: 'c', name: 'Compras', color: '#000', kind: 'EXPENSE', totalCents: 10_000, scheduledCents: 50_000, budgetCents: 40_000, share: 1, count: 1 },
      ],
    });
    const b = buildInsights(o).find((i) => i.id === 'budget');
    expect(b?.text).toContain('Compras vai passar do orçamento');
  });

  it('explica a parte do mês feita no cartão', () => {
    const card = buildInsights(overview({ cardExpenseCents: 25_000 })).find((i) => i.id === 'card-share');
    expect(card?.text).toContain('25% das despesas do mês foram no cartão');
  });

  it('não inventa leitura sem dados', () => {
    const o = overview({ expenseCents: 0, previousToDate: { incomeCents: 0, expenseCents: 0, day: 10 }, zeroSpendDays: 0 });
    expect(buildInsights(o)).toEqual([]);
  });
});
