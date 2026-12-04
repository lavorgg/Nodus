/**
 * Empréstimos "a receber" (v4.4) no cliente. As regras de saldo moram na API
 * (loans.balance.ts); aqui só o que a tela precisa para listar e decidir.
 */
import type { Loan, Transaction } from './types';

export interface LoanMove {
  id: string;
  loanId: string;
  kind: 'lent' | 'repaid';
  person: string;
  amountCents: number;
  date: string;
  /** Data em que o que faltava virou despesa (só na saída de um empréstimo baixado). */
  writtenOffOn?: string;
}

/** Saídas (empréstimo) e voltas (devolução) com data no mês, para a Fita. */
export function loanMovesInMonth(loans: Loan[], month: string): LoanMove[] {
  const inMonth = (date: string) => date.slice(0, 7) === month;
  const moves: LoanMove[] = [];
  for (const l of loans) {
    if (inMonth(l.date)) {
      moves.push({
        id: `loan:${l.id}`,
        loanId: l.id,
        kind: 'lent',
        person: l.person,
        amountCents: l.amountCents,
        date: l.date,
        ...(l.writeOffTransaction ? { writtenOffOn: l.writeOffTransaction.date } : {}),
      });
    }
    for (const r of l.repayments) {
      if (inMonth(r.date)) moves.push({ id: `rep:${r.id}`, loanId: l.id, kind: 'repaid', person: l.person, amountCents: r.amountCents, date: r.date });
    }
  }
  return moves;
}

export const openLoans = (loans: Loan[]) => loans.filter((l) => l.status === 'open');
export const totalOutstanding = (loans: Loan[]) => openLoans(loans).reduce((a, l) => a + l.outstandingCents, 0);

/** Só despesa que saiu da conta, fora de parcelamento, vira empréstimo (mesma regra da API). */
export function canBecomeLoan(tx: Pick<Transaction, 'kind' | 'cardId' | 'installmentGroup'>, loans: Loan[], txId?: string): boolean {
  if (tx.kind !== 'EXPENSE' || tx.cardId || tx.installmentGroup) return false;
  return !txId || !loans.some((l) => l.writeOffTransaction?.id === txId);
}

export const LOAN_STATUS_LABEL: Record<Loan['status'], string> = {
  open: 'a receber',
  repaid: 'devolvido',
  written_off: 'virou gasto',
};
