import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { monthBounds, todayIn } from '../../lib/dates';
import { AppError, notFound } from '../../lib/errors';
import { addMonthsToDate, splitInstallments, statementFor } from '../../lib/statements';
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '../../lib/validation';
import {
  PAYMENT_WITH_CARD,
  type CreateTransactionInput,
  type ListTransactionsQuery,
  type UpdateTransactionInput,
} from './transactions.schema';

const select = {
  id: true,
  description: true,
  amountCents: true,
  date: true,
  categoryId: true,
  cardId: true,
  statement: true,
  installmentGroup: true,
  installmentIndex: true,
  installmentCount: true,
  paymentMethod: true,
  note: true,
  createdAt: true,
  category: { select: { kind: true } },
} as const;

type Row = {
  id: string;
  description: string;
  amountCents: number;
  date: string;
  categoryId: string;
  cardId: string | null;
  statement: string | null;
  installmentGroup: string | null;
  installmentIndex: number | null;
  installmentCount: number | null;
  paymentMethod: string | null;
  note: string | null;
  createdAt: Date;
  category: { kind: string };
};

/** O tipo é achatado na resposta para o cliente não precisar cruzar com categorias. */
const toDto = ({ category, ...t }: Row) => ({ ...t, kind: category.kind });

async function categoryOrThrow(userId: string, categoryId: string) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, userId },
    select: { id: true, name: true },
  });
  // 422, não 404: o problema é o dado enviado, não a rota.
  if (!category) throw new AppError(422, 'Categoria inválida.', 'BAD_CATEGORY');
  return category;
}

async function cardOrThrow(userId: string, cardId: string) {
  const card = await prisma.card.findFirst({
    where: { id: cardId, userId },
    select: { id: true, name: true, closingDay: true, dueDay: true },
  });
  if (!card) throw new AppError(422, 'Cartão inválido.', 'BAD_CARD');
  return card;
}

/**
 * Escapa um campo de TEXTO para CSV (separador ";", padrão do Excel em pt-BR).
 *
 * Injeção de fórmula: uma descrição como `=HYPERLINK("http://...")` ou
 * `+cmd|...` vira fórmula ao abrir o CSV no Excel/LibreOffice. Prefixar com
 * apóstrofo faz a planilha tratar como texto (recomendação da OWASP).
 */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const transactionsService = {
  async list(userId: string, query: ListTransactionsQuery) {
    type Contains = { contains: string; mode: 'insensitive' };
    const where: {
      userId: string;
      date?: { gte: string; lte: string };
      OR?: [{ description: Contains }, { note: Contains }];
    } = {
      userId,
    };

    let range: { start: string; end: string } | null = null;
    if (query.q) {
      // Postgres diferencia maiúsculas no LIKE; "Uber" precisa achar "uber".
      // A busca olha a descrição e a observação.
      const contains: Contains = { contains: query.q, mode: 'insensitive' };
      where.OR = [{ description: contains }, { note: contains }];
    } else {
      const month = query.month ?? todayIn(env.timezone).slice(0, 7);
      range = monthBounds(month);
      where.date = { gte: range.start, lte: range.end };
    }

    const [rows, payments] = await Promise.all([
      prisma.transaction.findMany({
        where,
        select,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: query.limit,
      }),
      // Pagamentos de fatura do mês: aparecem na fita como transferência
      // (mexem no saldo em conta, mas não são despesa).
      range
        ? prisma.cardPayment.findMany({
            where: { userId, date: { gte: range.start, lte: range.end } },
            select: { id: true, cardId: true, statement: true, amountCents: true, date: true, createdAt: true },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          })
        : Promise.resolve([]),
    ]);
    return { transactions: rows.map(toDto), payments };
  },

  /**
   * Cria um lançamento — ou N, se parcelado. Parcelas: mesma descrição e
   * mesma observação, uma por mês a partir da data da compra, cada uma na sua
   * fatura; somam exatamente o total. Retorna o primeiro lançamento e quantos
   * foram criados.
   */
  async create(userId: string, input: CreateTransactionInput) {
    const category = await categoryOrThrow(userId, input.categoryId);
    const card = input.cardId ? await cardOrThrow(userId, input.cardId) : null;
    const description = input.description || category.name;
    const note = input.note ?? null;

    if (!input.installments) {
      const row = await prisma.transaction.create({
        data: {
          userId,
          categoryId: input.categoryId,
          description,
          amountCents: input.amountCents,
          date: input.date,
          cardId: card?.id ?? null,
          statement: card ? statementFor(input.date, card) : null,
          // O schema já recusa forma + cartão; aqui só garante o null.
          paymentMethod: card ? null : (input.paymentMethod ?? null),
          note,
        },
        select,
      });
      return { transaction: toDto(row), created: 1 };
    }

    // `installments` só passa na validação com cartão.
    const parcelCard = card!;
    const count = input.installments;
    const group = randomUUID();
    const amounts = splitInstallments(input.amountCents, count);

    const rows = await prisma.$transaction(
      amounts.map((amountCents, i) => {
        const date = addMonthsToDate(input.date, i);
        return prisma.transaction.create({
          data: {
            userId,
            categoryId: input.categoryId,
            description,
            amountCents,
            date,
            cardId: parcelCard.id,
            statement: statementFor(date, parcelCard),
            installmentGroup: group,
            installmentIndex: i + 1,
            installmentCount: count,
            paymentMethod: null,
            note,
          },
          select,
        });
      }),
    );
    return { transaction: toDto(rows[0]!), created: rows.length };
  },

  async update(userId: string, id: string, input: UpdateTransactionInput) {
    const current = await prisma.transaction.findFirst({
      where: { id, userId },
      select: { date: true, cardId: true, installmentGroup: true },
    });
    if (!current) throw notFound('Lançamento');
    if (input.categoryId) await categoryOrThrow(userId, input.categoryId);

    const cardChanging = input.cardId !== undefined && input.cardId !== current.cardId;
    if (cardChanging && current.installmentGroup) {
      throw new AppError(
        422,
        'Parcelas não podem trocar de cartão. Apague a compra e lance de novo.',
        'INSTALLMENT_CARD_LOCKED',
      );
    }

    // Fatura recalculada quando muda a data ou o cartão.
    const cardId = input.cardId !== undefined ? input.cardId : current.cardId;
    const date = input.date ?? current.date;
    let statement: string | null | undefined;
    if (cardChanging || input.date !== undefined) {
      statement = cardId ? statementFor(date, await cardOrThrow(userId, cardId)) : null;
    }

    // Forma de pagamento só existe fora do cartão. Mover para um cartão limpa a
    // forma sozinho; pedir uma forma para um lançamento que fica no cartão é erro.
    let paymentMethod = input.paymentMethod;
    if (cardId) {
      if (paymentMethod) throw new AppError(422, PAYMENT_WITH_CARD, 'PAYMENT_METHOD_WITH_CARD');
      if (cardChanging) paymentMethod = null;
    }

    const { note, ...fields } = input;
    const data = {
      ...fields,
      ...(paymentMethod !== undefined ? { paymentMethod } : {}),
      ...(note !== undefined ? { note } : {}),
      ...(statement !== undefined ? { statement } : {}),
    };

    // where com id + userId: a checagem de dono e a escrita são a mesma operação.
    const updateRow = prisma.transaction.update({ where: { id, userId }, data, select });

    // A observação é da compra: numa parcela, vale para todas as parcelas.
    // As duas escritas vão na mesma transação (ou as duas, ou nenhuma).
    if (note !== undefined && current.installmentGroup) {
      const [, row] = await prisma.$transaction([
        prisma.transaction.updateMany({
          where: { userId, installmentGroup: current.installmentGroup, NOT: { id } },
          data: { note },
        }),
        updateRow,
      ]);
      return toDto(row);
    }
    return toDto(await updateRow);
  },

  /** scope "group" apaga todas as parcelas da compra. Retorna quantas saíram. */
  async remove(userId: string, id: string, scope: 'one' | 'group') {
    const tx = await prisma.transaction.findFirst({ where: { id, userId }, select: { installmentGroup: true } });
    if (!tx) throw notFound('Lançamento');
    if (scope === 'group' && tx.installmentGroup) {
      const { count } = await prisma.transaction.deleteMany({ where: { userId, installmentGroup: tx.installmentGroup } });
      return count;
    }
    await prisma.transaction.delete({ where: { id, userId } });
    return 1;
  },

  /**
   * "Memória" do lançamento rápido: descrição → categoria usada por último.
   * Ao digitar "uber 23", o cliente reconhece que "uber" costuma ir em Transporte.
   */
  async memory(userId: string) {
    const rows = await prisma.transaction.findMany({
      where: { userId },
      select: { description: true, categoryId: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 800,
    });
    const seen = new Map<string, { description: string; categoryId: string }>();
    for (const r of rows) {
      const key = r.description.trim().toLowerCase();
      if (key && !seen.has(key)) seen.set(key, r);
      if (seen.size >= 300) break;
    }
    return [...seen.values()];
  },

  async exportCsv(userId: string, month: string) {
    const { start, end } = monthBounds(month);
    const rows = await prisma.transaction.findMany({
      where: { userId, date: { gte: start, lte: end } },
      select: {
        date: true,
        description: true,
        amountCents: true,
        installmentIndex: true,
        installmentCount: true,
        paymentMethod: true,
        note: true,
        category: { select: { name: true, kind: true } },
        card: { select: { name: true } },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });

    // "pagamento": o cartão; senão a forma (Pix, boleto…); senão "conta"
    // (lançamentos sem forma informada, como todos os anteriores à v4.1).
    const paidWith = (r: (typeof rows)[number]) =>
      r.card
        ? `cartão ${r.card.name}`
        : r.paymentMethod && r.paymentMethod in PAYMENT_METHOD_LABELS
          ? PAYMENT_METHOD_LABELS[r.paymentMethod as PaymentMethod].toLowerCase()
          : 'conta';

    const lines = ['data;descricao;categoria;tipo;valor;pagamento;parcela;observacao'];
    for (const r of rows) {
      const [y, m, d] = r.date.split('-');
      const signed = (r.category.kind === 'EXPENSE' ? -r.amountCents : r.amountCents) / 100;
      lines.push(
        [
          `${d}/${m}/${y}`,
          csvField(r.description),
          csvField(r.category.name),
          r.category.kind === 'EXPENSE' ? 'despesa' : 'receita',
          signed.toFixed(2).replace('.', ','),
          csvField(paidWith(r)),
          r.installmentIndex ? `${r.installmentIndex}/${r.installmentCount}` : '',
          csvField(r.note ?? ''),
        ].join(';'),
      );
    }
    // BOM para o Excel abrir acentos corretamente.
    return '﻿' + lines.join('\r\n') + '\r\n';
  },
};
