import { prisma } from '../../config/database';
import { addMonths } from '../../lib/dates';
import { AppError, conflict, notFound } from '../../lib/errors';
import {
  closingDate,
  dueDate,
  statementFor,
  statementStatus,
  type CardDays,
  type StatementStatus,
} from '../../lib/statements';
import type { CreateCardInput, PayStatementInput, UpdateCardInput } from './cards.schema';

const cardSelect = {
  id: true,
  name: true,
  color: true,
  closingDay: true,
  dueDay: true,
  limitCents: true,
  _count: { select: { transactions: true } },
} as const;

export interface StatementSummary {
  statement: string;
  closingDate: string;
  dueDate: string;
  totalCents: number;
  paidCents: number;
  remainingCents: number;
  status: StatementStatus;
  count: number;
}

/** Teto por conta: impede encher o banco por script. */
export const MAX_CARDS = 20;

async function cardOrThrow(userId: string, id: string) {
  const card = await prisma.card.findFirst({ where: { id, userId }, select: cardSelect });
  if (!card) throw notFound('Cartão');
  return card;
}

async function assertNameFree(userId: string, name: string, exceptId?: string) {
  const clash = await prisma.card.findFirst({
    where: { userId, name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw conflict(`Você já tem um cartão chamado "${name}".`, 'CARD_EXISTS');
}

/**
 * Totais por fatura de um conjunto de cartões, com uma consulta de lançamentos
 * e uma de pagamentos (sem N+1). Compra em categoria de RECEITA no cartão é
 * estorno/crédito: abate da fatura.
 */
async function summarize(
  userId: string,
  cards: (CardDays & { id: string })[],
  today: string,
): Promise<Map<string, StatementSummary[]>> {
  const ids = cards.map((c) => c.id);
  if (ids.length === 0) return new Map();

  const [txs, payments] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, cardId: { in: ids } },
      select: { cardId: true, statement: true, amountCents: true, category: { select: { kind: true } } },
    }),
    prisma.cardPayment.groupBy({
      by: ['cardId', 'statement'],
      where: { userId, cardId: { in: ids } },
      _sum: { amountCents: true },
    }),
  ]);

  const acc = new Map<string, { total: number; paid: number; count: number }>();
  const key = (cardId: string, statement: string) => `${cardId}|${statement}`;
  for (const t of txs) {
    if (!t.cardId || !t.statement) continue;
    const k = key(t.cardId, t.statement);
    const row = acc.get(k) ?? { total: 0, paid: 0, count: 0 };
    row.total += t.category.kind === 'EXPENSE' ? t.amountCents : -t.amountCents;
    row.count += 1;
    acc.set(k, row);
  }
  for (const p of payments) {
    const k = key(p.cardId, p.statement);
    const row = acc.get(k) ?? { total: 0, paid: 0, count: 0 };
    row.paid += p._sum.amountCents ?? 0;
    acc.set(k, row);
  }

  const out = new Map<string, StatementSummary[]>();
  for (const card of cards) {
    const current = statementFor(today, card);
    const list: StatementSummary[] = [];
    // A fatura aberta sempre aparece, mesmo vazia.
    if (!acc.has(key(card.id, current))) acc.set(key(card.id, current), { total: 0, paid: 0, count: 0 });

    for (const [k, v] of acc) {
      const [cardId, statement] = k.split('|') as [string, string];
      if (cardId !== card.id) continue;
      const remaining = v.total - v.paid;
      // Histórico: últimos 12 meses + qualquer fatura antiga com saldo.
      if (statement < addMonths(current, -12) && remaining <= 0) continue;
      list.push({
        statement,
        closingDate: closingDate(card, statement),
        dueDate: dueDate(card, statement),
        totalCents: v.total,
        paidCents: v.paid,
        remainingCents: remaining,
        status: statementStatus(card, statement, today, remaining),
        count: v.count,
      });
    }
    out.set(card.id, list.sort((a, b) => b.statement.localeCompare(a.statement)));
  }
  return out;
}

export const cardsService = {
  async list(userId: string, today: string) {
    const cards = await prisma.card.findMany({ where: { userId }, select: cardSelect, orderBy: { createdAt: 'asc' } });
    const statements = await summarize(userId, cards, today);

    return cards.map(({ _count, ...card }) => {
      const list = statements.get(card.id) ?? [];
      // Dívida no cartão hoje: o que já foi comprado (faturas até a aberta) e não foi pago.
      const owed = list.filter((s) => s.status !== 'future').reduce((a, s) => a + Math.max(0, s.remainingCents), 0);
      const future = list.filter((s) => s.status === 'future').reduce((a, s) => a + Math.max(0, s.remainingCents), 0);
      return {
        ...card,
        transactionCount: _count.transactions,
        owedCents: owed,
        futureCents: future,
        // Limite comprometido inclui parcelas futuras, como no app do banco.
        availableLimitCents: card.limitCents !== null ? card.limitCents - owed - future : null,
        statements: list,
      };
    });
  },

  async create(userId: string, input: CreateCardInput) {
    if ((await prisma.card.count({ where: { userId } })) >= MAX_CARDS) {
      throw conflict(`Limite de ${MAX_CARDS} cartões atingido.`, 'LIMIT_REACHED');
    }
    await assertNameFree(userId, input.name);
    const { _count, ...card } = await prisma.card.create({
      data: { ...input, limitCents: input.limitCents ?? null, userId },
      select: cardSelect,
    });
    return { ...card, transactionCount: _count.transactions };
  },

  async update(userId: string, id: string, input: UpdateCardInput) {
    const current = await cardOrThrow(userId, id);
    if (input.name && input.name !== current.name) await assertNameFree(userId, input.name, id);

    const closingDay = input.closingDay ?? current.closingDay;
    const dueDay = input.dueDay ?? current.dueDay;
    if (closingDay === dueDay) {
      throw new AppError(422, 'Fechamento e vencimento não podem ser no mesmo dia.', 'VALIDATION');
    }
    const daysChanged = closingDay !== current.closingDay || dueDay !== current.dueDay;

    return prisma.$transaction(async (tx) => {
      const { _count, ...card } = await tx.card.update({ where: { id, userId }, data: input, select: cardSelect });

      // Mudou o fechamento/vencimento: recalcula a fatura das compras que estão
      // em faturas SEM pagamento. Faturas pagas ficam como foram cobradas.
      if (daysChanged) {
        const paid = await tx.cardPayment.findMany({ where: { cardId: id }, select: { statement: true }, distinct: ['statement'] });
        const frozen = paid.map((p) => p.statement);
        const movable = await tx.transaction.findMany({
          where: { cardId: id, ...(frozen.length ? { statement: { notIn: frozen } } : {}) },
          select: { id: true, date: true },
        });
        const byStatement = new Map<string, string[]>();
        for (const t of movable) {
          const s = statementFor(t.date, { closingDay, dueDay });
          byStatement.set(s, [...(byStatement.get(s) ?? []), t.id]);
        }
        for (const [statement, ids] of byStatement) {
          await tx.transaction.updateMany({ where: { id: { in: ids } }, data: { statement } });
        }
      }
      return { ...card, transactionCount: _count.transactions };
    });
  },

  async remove(userId: string, id: string) {
    const card = await cardOrThrow(userId, id);
    if (card._count.transactions > 0) {
      throw new AppError(
        409,
        `"${card.name}" tem ${card._count.transactions} lançamento(s). Mova-os para outro meio de pagamento antes de excluir.`,
        'CARD_IN_USE',
      );
    }
    await prisma.card.delete({ where: { id, userId } }); // pagamentos vão junto (cascade)
  },

  async statementItems(userId: string, id: string, statement: string) {
    await cardOrThrow(userId, id);
    const [items, payments] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId, cardId: id, statement },
        select: {
          id: true,
          description: true,
          amountCents: true,
          date: true,
          categoryId: true,
          installmentIndex: true,
          installmentCount: true,
          category: { select: { kind: true } },
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.cardPayment.findMany({
        where: { userId, cardId: id, statement },
        select: { id: true, amountCents: true, date: true },
        orderBy: { date: 'asc' },
      }),
    ]);
    return {
      items: items.map(({ category, ...t }) => ({ ...t, kind: category.kind })),
      payments,
    };
  },

  async pay(userId: string, id: string, input: PayStatementInput, today: string) {
    const card = await cardOrThrow(userId, id);
    const summary = (await summarize(userId, [card], today)).get(id)?.find((s) => s.statement === input.statement);
    const remaining = summary?.remainingCents ?? 0;

    if (remaining <= 0) throw conflict('Essa fatura não tem saldo a pagar.', 'NOTHING_TO_PAY');
    if (input.amountCents > remaining) {
      throw new AppError(
        422,
        `O valor é maior que o restante da fatura (R$ ${(remaining / 100).toFixed(2).replace('.', ',')}).`,
        'OVERPAY',
      );
    }
    return prisma.cardPayment.create({
      data: { userId, cardId: id, statement: input.statement, amountCents: input.amountCents, date: input.date },
      select: { id: true, cardId: true, statement: true, amountCents: true, date: true },
    });
  },

  async removePayment(userId: string, paymentId: string) {
    await prisma.cardPayment.delete({ where: { id: paymentId, userId } });
  },
};
