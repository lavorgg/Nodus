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

  // Caso real de 04/12/2026: Gamepass (R$ 76,90, cobrança única) contra orçamento
  // de R$ 250 virou "Atenção"; e R$ 126,90 contra R$ 67,47 virou "88% mais".
  describe('começo do mês e diferenças pequenas não viram alerta', () => {
    const early = (extra: Partial<Overview> = {}, totals: Partial<Overview['totals']> = {}) =>
      overview(
        { expenseCents: 12_690, previousToDate: { incomeCents: 0, expenseCents: 6_747, day: 4 }, ...totals },
        { today: '2026-12-04', month: '2026-12', daysInMonth: 31, elapsedDays: 4, ...extra },
      );
    const gamepass = {
      id: 'a', name: 'Assinaturas', color: '#000', kind: 'EXPENSE' as const,
      totalCents: 7_690, scheduledCents: 0, budgetCents: 25_000, share: 0.61, count: 1,
    };

    it('no dia 4, a comparação com o mês passado é neutra e mostra os dois valores', () => {
      const pace = buildInsights(early()).find((i) => i.id === 'pace');
      expect(pace?.tone).toBe('neutral');
      expect(pace?.text).toContain('R$ 126,90');
      expect(pace?.text).toContain('R$ 67,47');
      expect(pace?.text).not.toContain('mais');
    });

    it('no dia 4, uma assinatura não deixa o orçamento "acima do ritmo"', () => {
      const ins = buildInsights(early({ categories: [gamepass] }));
      expect(ins.find((i) => i.id === 'budget')).toBeUndefined();
    });

    it('a partir do dia 7, uma categoria com um lançamento só ainda não é ritmo', () => {
      const o = early({ elapsedDays: 7, categories: [{ ...gamepass, totalCents: 15_000 }] });
      expect(buildInsights(o).find((i) => i.id === 'budget')?.text ?? '').not.toContain('já usou');
    });

    it('a partir do dia 7, com 2+ lançamentos, o alerta de ritmo volta', () => {
      const o = early({ elapsedDays: 7, categories: [{ ...gamepass, totalCents: 15_000, count: 3 }] });
      expect(buildInsights(o).find((i) => i.id === 'budget')?.text).toContain('Assinaturas já usou 60%');
    });

    it('diferença menor que R$ 50 é neutra mesmo no meio do mês', () => {
      const o = early({ elapsedDays: 15 }, { expenseCents: 9_000, previousToDate: { incomeCents: 0, expenseCents: 6_000, day: 15 } });
      expect(buildInsights(o).find((i) => i.id === 'pace')?.tone).toBe('neutral');
    });

    it('estourado continua sendo avisado no dia 1', () => {
      const o = early({ elapsedDays: 1, categories: [{ ...gamepass, totalCents: 30_000 }] });
      expect(buildInsights(o).find((i) => i.id === 'budget')?.text).toContain('passou do orçamento');
    });
  });
});
