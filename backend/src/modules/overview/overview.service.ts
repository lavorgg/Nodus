import { prisma } from '../../config/database';
import { addMonths, monthBounds } from '../../lib/dates';
import type { Kind } from '../../lib/validation';
import { computeOverview } from './overview.compute';

export const overviewService = {
  /**
   * Cinco consultas em paralelo, todas por índice: categorias, lançamentos da
   * janela de 12 meses, soma histórica por categoria × meio de pagamento
   * (GROUP BY no banco), total pago em faturas e parcelas futuras.
   */
  async get(userId: string, month: string, today: string) {
    const { end } = monthBounds(month);
    const windowStart = `${addMonths(month, -11)}-01`;

    const [categories, transactions, sums, payments, future] = await Promise.all([
      prisma.category.findMany({
        where: { userId },
        select: { id: true, name: true, color: true, kind: true, budgetCents: true },
      }),
      prisma.transaction.findMany({
        where: { userId, date: { gte: windowStart, lte: end } },
        select: { id: true, description: true, amountCents: true, date: true, categoryId: true, cardId: true },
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
    ]);

    return computeOverview({
      month,
      today,
      categories: categories.map((c) => ({ ...c, kind: c.kind as Kind })),
      transactions,
      balanceSums: sums.map((s) => ({ categoryId: s.categoryId, cardId: s.cardId, sumCents: s._sum.amountCents ?? 0 })),
      cardPaymentsCents: payments._sum.amountCents ?? 0,
      futureInstallmentsCents: future._sum.amountCents ?? 0,
    });
  },
};
