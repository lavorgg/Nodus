/**
 * Número principal do mês (topo da Fita e do Painel).
 *
 * Antes do salário cair, "Déficit até hoje R$ 126,90 · saiu mais do que
 * entrou" aparecia todo começo de mês: verdade, mas não informa nada, porque
 * é o estado normal antes da receita. Nesse caso o topo mostra a projeção do
 * mês (que já conta o que costuma entrar) e o déficit vira a linha de baixo.
 */
import { formatBRL } from './money';
import type { Overview } from './types';

export interface Headline {
  label: string;
  cents: number;
  /** true = o número é a projeção do mês, não o resultado até hoje. */
  projected: boolean;
  sub: string;
}

/** Ainda deve entrar dinheiro neste mês (pela média dos últimos meses) e até agora saiu mais. */
export function awaitingIncome(o: Pick<Overview, 'isCurrentMonth' | 'projection' | 'totals'>): boolean {
  return !!(o.isCurrentMonth && o.projection && o.totals.netCents < 0 && o.projection.incomeCents > o.totals.incomeCents);
}

export function headline(o: Pick<Overview, 'isCurrentMonth' | 'projection' | 'totals'>): Headline {
  const { totals, projection } = o;
  if (awaitingIncome(o) && projection) {
    const ok = projection.netCents >= 0;
    return {
      label: `Projeção do mês: ${ok ? 'sobra' : 'falta'}`,
      cents: Math.abs(projection.netCents),
      projected: true,
      sub:
        totals.incomeCents === 0
          ? `Até hoje saiu ${formatBRL(totals.expenseCents)}; o que costuma entrar ainda não caiu.`
          : `Até hoje entrou ${formatBRL(totals.incomeCents)} de ~${formatBRL(projection.incomeCents)} e saiu ${formatBRL(totals.expenseCents)}.`,
    };
  }
  const ok = totals.netCents >= 0;
  return {
    label: `${ok ? 'Sobra' : 'Déficit'} ${o.isCurrentMonth ? 'até hoje' : 'do mês'}`,
    cents: Math.abs(totals.netCents),
    projected: false,
    sub:
      totals.savingsRate !== null && totals.savingsRate > 0
        ? `${Math.round(totals.savingsRate * 100)}% do que entrou ficou.`
        : totals.netCents < 0
          ? 'Saiu mais do que entrou.'
          : 'Nenhuma receita no mês.',
  };
}
