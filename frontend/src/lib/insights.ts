/**
 * "Leituras do mês": frases curtas que dizem o que os números significam.
 * O painel mostra; as leituras explicam. Só aparecem as que têm base nos
 * dados — nada de frase genérica para encher espaço.
 */
import { WEEKDAYS_LONG } from './dates';
import { formatBRL } from './money';
import { canJudgeBudgetPace, canJudgeComparison } from './pace';
import type { Overview } from './types';

export interface Insight {
  id: string;
  tone: 'good' | 'bad' | 'neutral';
  text: string;
}

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;

export function buildInsights(o: Overview): Insight[] {
  const out: Insight[] = [];
  const { totals } = o;
  const label = o.isCurrentMonth ? `até o dia ${totals.previousToDate.day} do mês passado` : 'o mês anterior';

  // 1. ritmo vs mês anterior (mesma janela de dias)
  const before = totals.previousToDate.expenseCents;
  if (before > 0 && totals.expenseCents > 0) {
    const diff = (totals.expenseCents - before) / before;
    if (!canJudgeComparison(o, totals.expenseCents, before)) {
      // Cedo demais ou diferença irrisória: informa sem alarmar (ver lib/pace).
      out.push({
        id: 'pace',
        tone: 'neutral',
        text: `Até agora, ${formatBRL(totals.expenseCents)} de despesas, contra ${formatBRL(before)} ${label}.`,
      });
    } else if (Math.abs(diff) >= 0.05) {
      out.push({
        id: 'pace',
        tone: diff < 0 ? 'good' : 'bad',
        text: `Você gastou ${pct(diff)} ${diff < 0 ? 'menos' : 'mais'} que ${label} (${formatBRL(totals.expenseCents)} contra ${formatBRL(before)}).`,
      });
    } else {
      out.push({ id: 'pace', tone: 'neutral', text: `Gasto praticamente igual ao de ${label}.` });
    }
  }

  // 2. orçamentos estourados ou em risco
  const expected = o.isCurrentMonth ? o.elapsedDays / o.daysInMonth : 1;
  const budgets = o.categories.filter((c) => c.kind === 'EXPENSE' && c.budgetCents);
  const blown = budgets.filter((c) => c.totalCents > (c.budgetCents ?? 0));
  const risky = budgets.filter(
    (c) =>
      c.totalCents <= (c.budgetCents ?? 0) &&
      canJudgeBudgetPace(o, c.count) &&
      c.totalCents / (c.budgetCents ?? 1) > expected + 0.15,
  );
  if (blown.length > 0) {
    const worst = blown.sort((a, b) => b.totalCents / (b.budgetCents ?? 1) - a.totalCents / (a.budgetCents ?? 1))[0]!;
    out.push({
      id: 'budget',
      tone: 'bad',
      text: `${worst.name} passou do orçamento em ${formatBRL(worst.totalCents - (worst.budgetCents ?? 0))}${
        blown.length > 1 ? ` (e mais ${blown.length - 1} categoria${blown.length > 2 ? 's' : ''})` : ''
      }.`,
    });
  } else if (o.isCurrentMonth && budgets.some((c) => c.totalCents + c.scheduledCents > (c.budgetCents ?? 0))) {
    const w = budgets.find((c) => c.totalCents + c.scheduledCents > (c.budgetCents ?? 0))!;
    out.push({
      id: 'budget',
      tone: 'bad',
      text: `${w.name} vai passar do orçamento: já tem ${formatBRL(w.scheduledCents)} programado para este mês (parcelas).`,
    });
  } else if (risky.length > 0) {
    const r = risky[0]!;
    out.push({
      id: 'budget',
      tone: 'bad',
      text: `${r.name} já usou ${pct(r.totalCents / (r.budgetCents ?? 1))} do orçamento com ${pct(expected)} do mês decorrido.`,
    });
  } else if (budgets.length > 0 && (!o.isCurrentMonth || canJudgeBudgetPace(o))) {
    out.push({ id: 'budget', tone: 'good', text: `Todos os ${budgets.length} orçamentos estão dentro do ritmo.` });
  }

  // 3. maior categoria de gasto
  const topCat = o.categories.find((c) => c.kind === 'EXPENSE' && c.totalCents > 0);
  if (topCat && totals.expenseCents > 0) {
    out.push({
      id: 'top-category',
      tone: 'neutral',
      text: `${topCat.name} é para onde mais foi dinheiro: ${pct(topCat.share)} das saídas.`,
    });
  }

  // 4. dia da semana mais caro (média por ocorrência, últimos 12 meses)
  const ranked = [...o.weekdays].sort((a, b) => b.avgCents - a.avgCents);
  const priciest = ranked[0];
  const cheapest = ranked.at(-1);
  if (priciest && cheapest && priciest.avgCents > 0 && cheapest.avgCents >= 0) {
    out.push({
      id: 'weekday',
      tone: 'neutral',
      text: `${capital(WEEKDAYS_LONG[priciest.weekday]!)} é o seu dia mais caro: em média ${formatBRL(priciest.avgCents)}, contra ${formatBRL(cheapest.avgCents)} ${cheapest.weekday === 0 || cheapest.weekday === 6 ? 'no' : 'na'} ${WEEKDAYS_LONG[cheapest.weekday]}.`,
    });
  }

  // 5. quanto do mês foi no cartão (comprometido para a próxima fatura)
  if (totals.cardExpenseCents > 0 && totals.expenseCents > 0) {
    out.push({
      id: 'card-share',
      tone: 'neutral',
      text: `${pct(totals.cardExpenseCents / totals.expenseCents)} das despesas do mês foram no cartão (${formatBRL(totals.cardExpenseCents)}): já contam como gasto, mas só saem da conta quando a fatura for paga.`,
    });
  }

  // 6. dias sem gasto
  if (o.elapsedDays >= 5 && totals.zeroSpendDays > 0) {
    out.push({
      id: 'zero',
      tone: 'good',
      text: `${totals.zeroSpendDays} de ${o.elapsedDays} dias sem nenhuma despesa.`,
    });
  }

  return out;
}

function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
