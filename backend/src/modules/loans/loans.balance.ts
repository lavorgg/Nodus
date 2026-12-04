/**
 * Quanto falta receber de um empréstimo até uma data (inclusive).
 *
 *   falta = valor − devoluções até a data − baixa ("virou gasto") até a data
 *
 * É esse número que sai do saldo em conta (ver schema.prisma, decisão 9). A
 * despesa da baixa já tira o próprio valor da conta como lançamento normal;
 * por isso a baixa SOMA de volta aqui, e o total que a conta perde é sempre
 * valor − devolvido, uma vez só.
 *
 * Pode dar negativo se alguém aumentar a despesa da baixa depois: o saldo
 * continua certo com o número sem corte; só a exibição corta em zero.
 */
export interface LoanForBalance {
  amountCents: number;
  date: string;
  repayments: { amountCents: number; date: string }[];
  writeOffTransaction: { amountCents: number; date: string } | null;
}

export function outstandingAt(loan: LoanForBalance, until: string): number {
  if (loan.date > until) return 0;
  const repaid = loan.repayments.filter((r) => r.date <= until).reduce((a, r) => a + r.amountCents, 0);
  const wo = loan.writeOffTransaction && loan.writeOffTransaction.date <= until ? loan.writeOffTransaction.amountCents : 0;
  return loan.amountCents - repaid - wo;
}

/** Soma do que falta receber (com sinal: é o que sai do saldo em conta). */
export function receivableAt(loans: LoanForBalance[], until: string): number {
  return loans.reduce((acc, l) => acc + outstandingAt(l, until), 0);
}
