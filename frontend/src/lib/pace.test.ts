import { describe, expect, it } from 'vitest';
import { canJudgeBudgetPace, canJudgeComparison } from './pace';

const cur = (elapsedDays: number) => ({ isCurrentMonth: true, elapsedDays });

describe('canJudgeComparison', () => {
  it('não julga antes do 7º dia do mês corrente', () => {
    expect(canJudgeComparison(cur(4), 12_690, 6_747)).toBe(false);
    expect(canJudgeComparison(cur(7), 50_000, 10_000)).toBe(true);
  });
  it('não julga diferença menor que R$ 50, por maior que seja em %', () => {
    expect(canJudgeComparison(cur(20), 4_000, 1_000)).toBe(false);
    expect(canJudgeComparison(cur(20), 6_000, 1_000)).toBe(true);
  });
  it('mês fechado não depende do dia', () => {
    expect(canJudgeComparison({ isCurrentMonth: false, elapsedDays: 0 }, 60_000, 10_000)).toBe(true);
  });
});

describe('canJudgeBudgetPace', () => {
  it('exige mês corrente, 7+ dias e 2+ lançamentos', () => {
    expect(canJudgeBudgetPace(cur(4), 5)).toBe(false);
    expect(canJudgeBudgetPace(cur(10), 1)).toBe(false);
    expect(canJudgeBudgetPace(cur(10), 2)).toBe(true);
    expect(canJudgeBudgetPace(cur(10))).toBe(true);
    expect(canJudgeBudgetPace({ isCurrentMonth: false, elapsedDays: 30 }, 5)).toBe(false);
  });
});
