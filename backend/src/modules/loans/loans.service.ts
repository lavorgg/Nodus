import { prisma } from '../../config/database';
import type { Prisma } from '../../generated/prisma/client';
import { AppError, notFound } from '../../lib/errors';
import { formatCentsBR } from '../../lib/money';
import { outstandingAt } from './loans.balance';
import type { CreateLoanInput, RepayInput, UpdateLoanInput, WriteOffInput } from './loans.schema';

/** Sem limite de data: "quanto falta hoje e para sempre" (devoluções futuras já contam). */
const FOREVER = '9999-12-31';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const select = {
  id: true,
  person: true,
  amountCents: true,
  date: true,
  paymentMethod: true,
  note: true,
  createdAt: true,
  repayments: { select: { id: true, amountCents: true, date: true }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] },
  writeOffTransaction: { select: { id: true, amountCents: true, date: true, categoryId: true } },
} satisfies Prisma.LoanSelect;

type Row = {
  id: string;
  person: string;
  amountCents: number;
  date: string;
  paymentMethod: string | null;
  note: string | null;
  createdAt: Date;
  repayments: { id: string; amountCents: number; date: string }[];
  writeOffTransaction: { id: string; amountCents: number; date: string; categoryId: string } | null;
};

function toDto(l: Row) {
  const repaidCents = l.repayments.reduce((a, r) => a + r.amountCents, 0);
  const writtenOffCents = l.writeOffTransaction?.amountCents ?? 0;
  const outstandingCents = Math.max(0, outstandingAt(l, FOREVER));
  const status = outstandingCents > 0 ? 'open' : writtenOffCents > 0 ? 'written_off' : 'repaid';
  return { ...l, repaidCents, writtenOffCents, outstandingCents, status };
}

const money = (cents: number) => `R$ ${formatCentsBR(cents)}`;

/**
 * Trava a linha do empréstimo até o fim da transação: duas devoluções
 * simultâneas não conseguem, juntas, passar do que falta receber.
 */
async function lockLoan(tx: Tx, userId: string, id: string): Promise<Row> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "loans" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
  if (locked.length === 0) throw notFound('Empréstimo');
  return tx.loan.findUniqueOrThrow({ where: { id }, select });
}

function assertNotBefore(loan: Row, date: string, what: string) {
  if (date < loan.date) {
    throw new AppError(422, `${what} não pode ser antes do empréstimo (${loan.date.split('-').reverse().join('/')}).`, 'BEFORE_LOAN');
  }
}

export const loansService = {
  /** Abertos primeiro (mais antigos no topo: são os que mais esperam), depois os encerrados. */
  async list(userId: string) {
    const rows = await prisma.loan.findMany({ where: { userId }, select, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] });
    const loans = rows.map(toDto);
    return [...loans.filter((l) => l.status === 'open'), ...loans.filter((l) => l.status !== 'open').reverse()];
  },

  async create(userId: string, input: CreateLoanInput) {
    const row = await prisma.loan.create({
      data: {
        userId,
        person: input.person,
        amountCents: input.amountCents,
        date: input.date,
        paymentMethod: input.paymentMethod ?? null,
        note: input.note ?? null,
      },
      select,
    });
    return toDto(row);
  },

  async update(userId: string, id: string, input: UpdateLoanInput) {
    return prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, userId, id);
      const settled = loan.repayments.reduce((a, r) => a + r.amountCents, 0) + (loan.writeOffTransaction?.amountCents ?? 0);
      if (input.amountCents !== undefined && input.amountCents < settled) {
        throw new AppError(422, `O valor não pode ficar abaixo do que já foi devolvido ou baixado (${money(settled)}).`, 'BELOW_SETTLED');
      }
      if (input.date !== undefined) {
        const dates = [...loan.repayments.map((r) => r.date), ...(loan.writeOffTransaction ? [loan.writeOffTransaction.date] : [])];
        const first = dates.sort()[0];
        if (first && input.date > first) {
          throw new AppError(422, 'A data do empréstimo não pode ficar depois de uma devolução ou baixa já registrada.', 'AFTER_SETTLEMENT');
        }
      }
      return toDto(await tx.loan.update({ where: { id }, data: input, select }));
    });
  },

  /** Apaga o empréstimo, as devoluções e a despesa da baixa (que só existia por causa dele). */
  async remove(userId: string, id: string) {
    await prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, userId, id);
      await tx.loan.delete({ where: { id } });
      if (loan.writeOffTransaction) await tx.transaction.delete({ where: { id: loan.writeOffTransaction.id, userId } });
    });
  },

  async repay(userId: string, id: string, input: RepayInput) {
    return prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, userId, id);
      assertNotBefore(loan, input.date, 'A devolução');
      const missing = outstandingAt(loan, FOREVER);
      if (missing <= 0) throw new AppError(422, 'Este empréstimo já foi quitado.', 'LOAN_SETTLED');
      if (input.amountCents > missing) {
        throw new AppError(422, `Valor maior do que falta receber (${money(missing)}).`, 'ABOVE_OUTSTANDING');
      }
      await tx.loanRepayment.create({ data: { userId, loanId: id, amountCents: input.amountCents, date: input.date } });
      return toDto(await tx.loan.findUniqueOrThrow({ where: { id }, select }));
    });
  },

  async removeRepayment(userId: string, repaymentId: string) {
    const { count } = await prisma.loanRepayment.deleteMany({ where: { id: repaymentId, userId } });
    if (count === 0) throw notFound('Devolução');
  },

  /**
   * "Virou gasto": o que falta receber vira uma despesa normal na data e
   * categoria escolhidas. Daí em diante conta no mês, na categoria e no orçamento.
   */
  async writeOff(userId: string, id: string, input: WriteOffInput) {
    return prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, userId, id);
      if (loan.writeOffTransaction) throw new AppError(409, 'Este empréstimo já virou gasto.', 'ALREADY_WRITTEN_OFF');
      assertNotBefore(loan, input.date, 'A baixa');
      const missing = outstandingAt(loan, FOREVER);
      if (missing <= 0) throw new AppError(422, 'Não há nada a receber neste empréstimo.', 'LOAN_SETTLED');

      const category = await tx.category.findFirst({ where: { id: input.categoryId, userId }, select: { kind: true } });
      if (!category) throw new AppError(422, 'Categoria inválida.', 'BAD_CATEGORY');
      if (category.kind !== 'EXPENSE') throw new AppError(422, 'Escolha uma categoria de despesa.', 'BAD_CATEGORY');

      const expense = await tx.transaction.create({
        data: {
          userId,
          categoryId: input.categoryId,
          description: `Empréstimo não devolvido: ${loan.person}`,
          amountCents: missing,
          date: input.date,
          note: loan.note,
        },
        select: { id: true },
      });
      return toDto(await tx.loan.update({ where: { id }, data: { writeOffTransactionId: expense.id }, select }));
    });
  },

  /** Desfaz o "virou gasto": apaga a despesa e o empréstimo volta a ficar aberto. */
  async undoWriteOff(userId: string, id: string) {
    return prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, userId, id);
      if (!loan.writeOffTransaction) throw new AppError(422, 'Este empréstimo não virou gasto.', 'NOT_WRITTEN_OFF');
      await tx.transaction.delete({ where: { id: loan.writeOffTransaction.id, userId } });
      return toDto(await tx.loan.findUniqueOrThrow({ where: { id }, select }));
    });
  },

  /**
   * Converte uma despesa lançada antes (ex.: Pix de R$ 50 para um amigo, em
   * "Outros") num empréstimo. Mesma data, valor, forma e observação; a
   * descrição vira o nome da pessoa. O saldo em conta não muda (sai a despesa,
   * entra o empréstimo); a despesa some das categorias e do mês.
   */
  async fromTransaction(userId: string, transactionId: string) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "transactions" WHERE "id" = ${transactionId} AND "userId" = ${userId} FOR UPDATE`;
      if (locked.length === 0) throw notFound('Lançamento');
      const t = await tx.transaction.findUniqueOrThrow({
        where: { id: transactionId },
        select: {
          description: true,
          amountCents: true,
          date: true,
          cardId: true,
          installmentGroup: true,
          paymentMethod: true,
          note: true,
          category: { select: { kind: true, name: true } },
          writeOffOf: { select: { id: true } },
        },
      });
      if (t.category.kind !== 'EXPENSE') throw new AppError(422, 'Só uma despesa pode virar empréstimo.', 'NOT_EXPENSE');
      if (t.cardId) throw new AppError(422, 'Compra no cartão não vira empréstimo: só o que saiu da conta.', 'CARD_LOAN');
      if (t.installmentGroup) throw new AppError(422, 'Compra parcelada não vira empréstimo.', 'INSTALLMENT_LOAN');
      if (t.writeOffOf) throw new AppError(422, 'Este lançamento já é a baixa de um empréstimo.', 'ALREADY_LOAN');

      const loan = await tx.loan.create({
        data: {
          userId,
          person: (t.description.trim() || t.category.name).slice(0, 60),
          amountCents: t.amountCents,
          date: t.date,
          paymentMethod: t.paymentMethod,
          note: t.note,
        },
        select,
      });
      await tx.transaction.delete({ where: { id: transactionId, userId } });
      return toDto(loan);
    });
  },
};
