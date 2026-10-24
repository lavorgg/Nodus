/**
 * Faturas de cartão: em qual fatura cai cada compra.
 *
 * Uma fatura é identificada pelo mês do VENCIMENTO ("AAAA-MM"), que é como o
 * banco fala ("a fatura de novembro"). Regras:
 *
 *  - Vencimento: dia `dueDay` do mês da fatura.
 *  - Fechamento: dia `closingDay`. Se ele é ANTES do vencimento no calendário
 *    (fecha 3, vence 10), fecha no mesmo mês; se é depois (fecha 28, vence 5),
 *    fecha no mês anterior.
 *  - Uma compra cai na primeira fatura cujo fechamento é DEPOIS da data da
 *    compra. Comprou NO dia do fechamento → vai para a próxima fatura (é o
 *    "melhor dia de compra" dos bancos brasileiros).
 *  - Dia 31 em mês de 30 dias (ou fevereiro) vira o último dia do mês.
 *
 * ESPELHO de backend/src/lib/statements.ts — a prévia do lançamento rápido
 * mostra a mesma fatura que a API vai gravar. Mesmos casos de teste nos dois
 * lados (statements.test.ts); altere os dois juntos.
 */
import { addMonths, daysInMonth } from './dates';

export interface CardDays {
  closingDay: number;
  dueDay: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

function dayIn(month: string, day: number): string {
  return `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
}

export function closingDate(card: CardDays, statement: string): string {
  const month = card.closingDay < card.dueDay ? statement : addMonths(statement, -1);
  return dayIn(month, card.closingDay);
}

export function dueDate(card: CardDays, statement: string): string {
  return dayIn(statement, card.dueDay);
}

/** Fatura ("AAAA-MM" do vencimento) em que uma compra feita em `date` cai. */
export function statementFor(date: string, card: CardDays): string {
  const month = date.slice(0, 7);
  for (let k = 0; k <= 2; k += 1) {
    const candidate = addMonths(month, k);
    if (date < closingDate(card, candidate)) return candidate;
  }
  // Inalcançável com dias entre 1 e 31; mantém a função total.
  return addMonths(month, 3);
}

/** Mesma data N meses depois, ajustando para o último dia quando preciso (31/01 + 1 → 28/02). */
export function addMonthsToDate(date: string, delta: number): string {
  const month = addMonths(date.slice(0, 7), delta);
  return dayIn(month, Number(date.slice(8, 10)));
}

/**
 * Divide um total em N parcelas inteiras que somam EXATAMENTE o total.
 * A diferença de centavos vai na primeira parcela (como fazem os bancos):
 * R$ 100,00 em 3x → 33,34 + 33,33 + 33,33.
 */
export function splitInstallments(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + remainder : base));
}

export type StatementStatus = 'future' | 'open' | 'closed' | 'overdue' | 'paid';

/**
 * Situação de uma fatura em relação a "hoje":
 *  future  → depois da fatura aberta (só parcelas futuras)
 *  open    → ainda recebendo compras
 *  closed  → fechada, aguardando pagamento, dentro do prazo
 *  overdue → vencida com saldo
 *  paid    → fechada e quitada
 */
export function statementStatus(
  card: CardDays,
  statement: string,
  today: string,
  remainingCents: number,
): StatementStatus {
  const current = statementFor(today, card);
  if (statement > current) return 'future';
  if (statement === current) return 'open';
  if (remainingCents <= 0) return 'paid';
  return today > dueDate(card, statement) ? 'overdue' : 'closed';
}
