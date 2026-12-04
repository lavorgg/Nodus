import { prisma } from '../../config/database';
import { notFound } from '../../lib/errors';
import { TERMS_VERSION } from '../../lib/legal';
import { throttleKey } from '../../lib/login-throttle';

/**
 * Direitos do titular (LGPD, art. 18) em autoatendimento:
 *  - confirmação e acesso (II) → summary + export
 *  - correção (III) → updateName (e a edição de cada lançamento/categoria)
 *  - portabilidade (V) → export em JSON, formato aberto
 *  - eliminação (VI) → remove
 */
export const accountService = {
  async summary(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        termsAcceptedAt: true,
        termsVersion: true,
        _count: { select: { transactions: true, categories: true, cards: true, cardPayments: true, loans: true } },
      },
    });
    if (!user) throw notFound('Usuário');
    const { _count, ...rest } = user;
    return { ...rest, currentTermsVersion: TERMS_VERSION, counts: _count };
  },

  async updateName(userId: string, name: string) {
    return prisma.user.update({
      where: { id: userId },
      data: { name },
      select: { id: true, name: true, email: true, createdAt: true },
    });
  },

  /** Tudo o que o Nodus guarda sobre a pessoa, menos o hash da senha. */
  async export(userId: string) {
    const [user, categories, cards, transactions, cardPayments, loans, loanRepayments] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, createdAt: true, updatedAt: true, termsAcceptedAt: true, termsVersion: true },
      }),
      prisma.category.findMany({ where: { userId }, orderBy: [{ kind: 'asc' }, { position: 'asc' }] }),
      prisma.card.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      prisma.transaction.findMany({ where: { userId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
      prisma.cardPayment.findMany({ where: { userId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
      prisma.loan.findMany({ where: { userId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
      prisma.loanRepayment.findMany({ where: { userId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    if (!user) throw notFound('Usuário');
    const strip = <T extends { userId: string }>({ userId: _u, ...rest }: T) => rest;
    return {
      format: 'nodus-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      notes:
        'Valores em centavos (amountCents, budgetCents, limitCents). Datas de lançamento em AAAA-MM-DD. ' +
        'paymentMethod: forma de pagamento quando saiu da conta (null = no cartão ou não informada). note: observação do lançamento. ' +
        'loans: empréstimos a receber; loanRepayments: devoluções; writeOffTransactionId: despesa criada quando o empréstimo virou gasto.',
      user,
      categories: categories.map(strip),
      cards: cards.map(strip),
      transactions: transactions.map(strip),
      cardPayments: cardPayments.map(strip),
      loans: loans.map(strip),
      loanRepayments: loanRepayments.map(strip),
    };
  },

  /** Derruba todas as sessões (inclusive a atual). */
  async revokeSessions(userId: string) {
    await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  },

  /**
   * Exclusão definitiva, numa transação e em ordem explícita (filhos antes dos
   * pais). O schema já permite apagar o usuário em cascata, mas a ordem
   * explícita não depende disso e deixa claro o que some.
   */
  async remove(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw notFound('Usuário');
    await prisma.$transaction([
      prisma.loanRepayment.deleteMany({ where: { userId } }),
      prisma.loan.deleteMany({ where: { userId } }),
      prisma.cardPayment.deleteMany({ where: { userId } }),
      prisma.transaction.deleteMany({ where: { userId } }),
      prisma.card.deleteMany({ where: { userId } }),
      prisma.category.deleteMany({ where: { userId } }),
      prisma.loginThrottle.deleteMany({ where: { key: throttleKey(user.email) } }),
      prisma.user.delete({ where: { id: userId } }),
    ]);
  },
};
