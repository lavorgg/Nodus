import { describe, expect, it } from 'vitest';
import { awaitingIncome, headline } from './headline';
import type { Overview } from './types';

const o = (totals: Partial<Overview['totals']>, projection: Overview['projection'], isCurrentMonth = true) =>
  ({
    isCurrentMonth,
    projection,
    totals: { incomeCents: 0, expenseCents: 12_690, netCents: -12_690, savingsRate: null, ...totals },
  }) as Pick<Overview, 'isCurrentMonth' | 'projection' | 'totals'>;

const proj = { expenseCents: 172_992, incomeCents: 273_765, netCents: 100_773, lowConfidence: false };

describe('headline', () => {
  it('dia 4, salário ainda não caiu: topo é a projeção, não o déficit (caso real)', () => {
    const h = headline(o({}, proj));
    expect(h).toMatchObject({ label: 'Projeção do mês: sobra', cents: 100_773, projected: true });
    expect(h.sub).toContain('R$ 126,90');
    expect(h.sub).toContain('ainda não caiu');
  });

  it('depois que o salário cai, volta a ser o resultado até hoje', () => {
    const h = headline(o({ incomeCents: 273_765, netCents: 261_075, savingsRate: 0.95 }, proj));
    expect(h).toMatchObject({ label: 'Sobra até hoje', projected: false });
  });

  it('déficit de verdade (já entrou tudo o que costuma entrar) continua aparecendo', () => {
    const h = headline(o({ incomeCents: 300_000, netCents: -10_000 }, { ...proj, incomeCents: 300_000 }));
    expect(h.label).toBe('Déficit até hoje');
    expect(awaitingIncome(o({ incomeCents: 300_000, netCents: -10_000 }, { ...proj, incomeCents: 300_000 }))).toBe(false);
  });

  it('mês fechado e sem projeção: resultado do mês', () => {
    expect(headline(o({}, null, false)).label).toBe('Déficit do mês');
  });
});
