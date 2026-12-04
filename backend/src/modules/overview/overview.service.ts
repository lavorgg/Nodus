import { prisma } from '../../config/database';
import { addMonths, monthBounds } from '../../lib/dates';
import type { Kind } from '../../lib/validation';
import { receivableAt } from '../loans/loans.balance';
import { computeOverview } from './overview.compute';
import { computeFiltered, paidWithBreakdown, resolveFilter } from './overview.filter';

export const overviewService = {
  /**
   * Sete consultas em paralelo, todas por índice: categorias, lançamentos da
   * janela de 12 meses, soma histórica por categoria × meio de pagamento
   * (GROUP BY no banco), total pago em faturas, parcelas futuras, cartões e empréstimos.
   * Com filtro (v4.2), o mesmo conjunto de lançamentos alimenta a parte
   * filtrada; saldo e faturas continuam sem filtro (não se dividem).
   */
  async get(
    userId: string,
    month: string,
    today: string,
    requested?: { categoryIds?: string[]; paidWith?: string | null },
  ) {
    const { end } = monthBounds(month);
    const windowStart = `${addMonths(month, -11)}-01`;

    const [categories, transactions, sums, payments, future, cards, loans] = await Promise.all([
      prisma.category.findMany({
        where: { userId },
        select: { id: true, name: true, color: true, kind: true, budgetCents: true },
      }),
      prisma.transaction.findMany({
        where: { userId, date: { gte: windowStart, lte: end } },
        select: { id: true, description: true, amountCents: true, date: true, categoryId: true, cardId: true, paymentMethod: true },
      }),
      prisma.transaction.groupBy({
        by: ['categoryId', 'cardId'],
        where: { userId, date: { lte: end } },
        _sum: { amountCents: true },
      }),
      prisma.cardPayment.aggregate({ where: { userId, date: { lte: end } }, _sum: { amountCents: true } }),
      prisma.transaction.aggregate({
        where: { userId, cardId: { not: null }, installmentGroup: { not: null }, date: { gt: end }, category: { kind: 'EXPENSE' } },
        _sum: { amountCents: true },
      }),
      prisma.card.findMany({ where: { userId }, select: { id: true, name: true, color: true } }),
      // Empréstimos até o fim do mês: poucos por pessoa; a conta é feita em loans.balance.
      prisma.loan.findMany({
        where: { userId, date: { lte: end } },
        select: {
          amountCents: true,
          date: true,
          repayments: { select: { amountCents: true, date: true } },
          writeOffTransaction: { select: { amountCents: true, date: true } },
        },
      }),
    ]);

    const cats = categories.map((c) => ({ ...c, kind: c.kind as Kind }));
    const filter = resolveFilter(requested, cats, cards);
    // Só com filtro por uma forma: desde quando existe forma registrada.
    const byMethod = !!filter?.paidWith?.startsWith('method:') && filter.paidWith !== 'method:none';
    const firstMethodDate = byMethod
      ? ((await prisma.transaction.aggregate({ where: { userId, paymentMethod: { not: null } }, _min: { date: true } }))._min.date ?? null)
      : null;

    const overview = computeOverview({
      month,
      today,
      categories: cats,
      transactions,
      balanceSums: sums.map((s) => ({ categoryId: s.categoryId, cardId: s.cardId, sumCents: s._sum.amountCents ?? 0 })),
      cardPaymentsCents: payments._sum.amountCents ?? 0,
      futureInstallmentsCents: future._sum.amountCents ?? 0,
      receivableCents: receivableAt(loans, end),
    });

    return {
      ...overview,
      paidWith: paidWithBreakdown({ month, today, categories: cats, cards, transactions }),
      filtered: filter
        ? computeFiltered({ month, today, categories: cats, cards, transactions, filter, firstMethodDate })
        : null,
    };
  },
};
