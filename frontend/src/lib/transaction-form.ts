/**
 * Regras do formulário de lançamento (criar e editar), sem React: as mesmas
 * validações da API, para o erro aparecer no campo antes de ir ao servidor.
 *
 *  - O tipo (despesa/receita) continua morando na categoria: a escolha de tipo
 *    no formulário só filtra a lista de categorias.
 *  - Forma de pagamento só existe fora do cartão (o cartão já é a forma).
 *  - Parcelas: só no cartão, só despesa, 2 a 48, valor digitado é o TOTAL.
 *  - Descrição vazia vira o nome da categoria (igual ao lançamento rápido).
 *  - Observação: opcional, até 500 caracteres; só espaços = sem observação.
 */
import { isValidDate } from './dates';
import { parseAmount } from './money';
import { MAX_INSTALLMENTS } from './quick-entry';
import { addMonthsToDate, splitInstallments, statementFor } from './statements';
import type { Card, Category, Kind, PaymentMethod, Transaction } from './types';

export const MAX_NOTE = 500;
export const MAX_DESCRIPTION = 120;

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['PIX', 'DEBITO', 'DINHEIRO', 'BOLETO', 'CHEQUE', 'TRANSFERENCIA'];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  DEBITO: 'Débito',
  DINHEIRO: 'Dinheiro',
  BOLETO: 'Boleto',
  CHEQUE: 'Cheque',
  TRANSFERENCIA: 'Transferência',
};

export const isPaymentMethod = (v: unknown): v is PaymentMethod =>
  typeof v === 'string' && (PAYMENT_METHODS as readonly string[]).includes(v);

/** Rótulo de "pago com": a forma, se houver; senão null (a fita mostra o cartão à parte). */
export function methodLabel(tx: Pick<Transaction, 'cardId' | 'paymentMethod'>): string | null {
  if (tx.cardId || !tx.paymentMethod) return null;
  return PAYMENT_METHOD_LABELS[tx.paymentMethod] ?? null;
}

export interface Draft {
  kind: Kind;
  amount: string;
  date: string;
  categoryId: string;
  /** '' = conta */
  cardId: string;
  /** '' = não informada */
  paymentMethod: PaymentMethod | '';
  /** 1 = à vista */
  installments: number;
  description: string;
  note: string;
}

export interface ValidEntry {
  description: string;
  amountCents: number;
  date: string;
  categoryId: string;
  kind: Kind;
  cardId: string | null;
  installments: number | null;
  paymentMethod: PaymentMethod | null;
  note: string | null;
}

export type DraftResult = { ok: true; entry: ValidEntry } | { ok: false; error: string; field: keyof Draft };

export function emptyDraft(today: string, kind: Kind = 'EXPENSE'): Draft {
  return { kind, amount: '', date: today, categoryId: '', cardId: '', paymentMethod: '', installments: 1, description: '', note: '' };
}

export function validateDraft(
  d: Draft,
  categories: Category[],
  cards: Card[],
  options: { requireDescription?: boolean } = {},
): DraftResult {
  const amountCents = parseAmount(d.amount);
  if (!amountCents) return { ok: false, error: 'Valor inválido. Ex.: 42,90', field: 'amount' };
  if (!isValidDate(d.date)) return { ok: false, error: 'Data inválida.', field: 'date' };

  const category = categories.find((c) => c.id === d.categoryId);
  if (!category) return { ok: false, error: 'Escolha uma categoria.', field: 'categoryId' };

  const card = d.cardId ? cards.find((c) => c.id === d.cardId) : undefined;
  if (d.cardId && !card) return { ok: false, error: 'Cartão inválido.', field: 'cardId' };

  const description = d.description.trim();
  if (description.length > MAX_DESCRIPTION) {
    return { ok: false, error: `Descrição longa demais (máx. ${MAX_DESCRIPTION}).`, field: 'description' };
  }
  if (options.requireDescription && !description) return { ok: false, error: 'Escreva uma descrição.', field: 'description' };

  const note = d.note.trim();
  if (note.length > MAX_NOTE) return { ok: false, error: `Observação longa demais (máx. ${MAX_NOTE}).`, field: 'note' };

  let installments: number | null = null;
  if (d.installments > 1) {
    if (!card) return { ok: false, error: 'Parcelas só no cartão de crédito.', field: 'installments' };
    if (category.kind !== 'EXPENSE') return { ok: false, error: 'Parcelas só para despesas.', field: 'installments' };
    if (d.installments > MAX_INSTALLMENTS) return { ok: false, error: `Máximo de ${MAX_INSTALLMENTS} parcelas.`, field: 'installments' };
    if (amountCents < d.installments) return { ok: false, error: 'Valor pequeno demais para tantas parcelas.', field: 'amount' };
    installments = d.installments;
  }

  return {
    ok: true,
    entry: {
      description: description || category.name,
      amountCents,
      date: d.date,
      categoryId: category.id,
      kind: category.kind,
      cardId: card?.id ?? null,
      installments,
      // No cartão a forma não existe; o formulário nem mostra o campo.
      paymentMethod: card || !d.paymentMethod ? null : d.paymentMethod,
      note: note || null,
    },
  };
}

/** Plano de parcelas para a prévia: valores e a primeira/última fatura. */
export function installmentPlan(amountCents: number, count: number, date: string, card: Pick<Card, 'closingDay' | 'dueDay'>) {
  const parcels = splitInstallments(amountCents, count);
  return {
    parcels,
    firstStatement: statementFor(date, card),
    lastStatement: statementFor(addMonthsToDate(date, count - 1), card),
  };
}

export type TransactionPatch = Partial<
  Pick<Transaction, 'description' | 'amountCents' | 'date' | 'categoryId' | 'cardId' | 'paymentMethod' | 'note'>
>;

/** Só o que mudou, para o PATCH. Parcelas não trocam de cartão (a API recusa). */
export function changesFrom(tx: Transaction, entry: ValidEntry): TransactionPatch {
  const changes: TransactionPatch = {};
  if (entry.description !== tx.description) changes.description = entry.description;
  if (entry.amountCents !== tx.amountCents) changes.amountCents = entry.amountCents;
  if (entry.date !== tx.date) changes.date = entry.date;
  if (entry.categoryId !== tx.categoryId) changes.categoryId = entry.categoryId;
  if (!tx.installmentGroup && entry.cardId !== tx.cardId) changes.cardId = entry.cardId;
  const cardAfter = tx.installmentGroup ? tx.cardId : entry.cardId;
  const methodAfter = cardAfter ? null : entry.paymentMethod;
  if (methodAfter !== (tx.paymentMethod ?? null)) changes.paymentMethod = methodAfter;
  if (entry.note !== (tx.note ?? null)) changes.note = entry.note;
  return changes;
}
