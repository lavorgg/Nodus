'use client';

import { useCallback, useEffect } from 'react';
import { useSWRConfig } from 'swr';
import { useToast } from '@/components/shell/Toaster';
import { api, ApiError } from '@/lib/api';
import { monthName } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { TransactionPatch } from '@/lib/transaction-form';
import type { CardPayment, Kind, PaymentMethod, Transaction } from '@/lib/types';
import { keys, useRefreshLedger } from './use-data';

type MonthList = { transactions: Transaction[]; payments: CardPayment[] };

export interface NewEntry {
  description: string;
  amountCents: number; // com parcelas, é o TOTAL
  date: string;
  categoryId: string;
  kind: Kind;
  cardId: string | null;
  installments: number | null;
  /** Só pelo formulário; o lançamento rápido não manda (fica "não informada"). */
  paymentMethod?: PaymentMethod | null;
  note?: string | null;
}

export type TransactionChanges = TransactionPatch;

const UNDO_MS = 5000;

/**
 * Exclusões aguardando a janela de "Desfazer", fora do React para sobreviver a
 * trocas de página. Se a aba fechar antes do prazo, `pagehide` dispara as
 * exclusões com keepalive: nada some da tela sem ser apagado de verdade, nem é
 * apagado sem a pessoa ter tido a chance de desfazer.
 * Chave: id do lançamento, ou "g:<grupo>" para uma compra parcelada inteira.
 */
const pendingDeletes = new Map<string, { timer: ReturnType<typeof setTimeout>; url: string }>();

/**
 * Uma revalidação (foco na aba, outro lançamento) pode trazer do servidor um
 * item que está na janela de desfazer. A fita filtra por aqui para ele não
 * "ressuscitar" na tela.
 */
export const isPendingDelete = (tx: Pick<Transaction, 'id' | 'installmentGroup'>) =>
  pendingDeletes.has(tx.id) || (!!tx.installmentGroup && pendingDeletes.has(`g:${tx.installmentGroup}`));

function flushPendingDeletes() {
  for (const { timer, url } of pendingDeletes.values()) {
    clearTimeout(timer);
    void fetch(url, { method: 'DELETE', keepalive: true, credentials: 'same-origin' });
  }
  pendingDeletes.clear();
}

const sortTape = (list: Transaction[]) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

export function useLedger() {
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const refresh = useRefreshLedger();

  useEffect(() => {
    window.addEventListener('pagehide', flushPendingDeletes);
    return () => window.removeEventListener('pagehide', flushPendingDeletes);
  }, []);

  const patchMonth = useCallback(
    (month: string, fn: (list: Transaction[]) => Transaction[]) =>
      mutate<MonthList>(
        keys.month(month),
        (cur) => (cur ? { ...cur, transactions: fn(cur.transactions) } : cur),
        { revalidate: false },
      ),
    [mutate],
  );

  /**
   * Cria com resposta otimista. Parcelado: mostra a 1ª parcela na hora; as
   * demais aparecem nos meses seguintes quando os dados são revalidados.
   * Lança ApiError para o chamador devolver o texto ao campo.
   */
  const create = useCallback(
    async (entry: NewEntry): Promise<{ transaction: Transaction; created: number }> => {
      const month = entry.date.slice(0, 7);
      const tempId = `tmp-${Date.now()}`;
      const first = entry.installments ? Math.ceil(entry.amountCents / entry.installments) : entry.amountCents;
      const optimistic: Transaction = {
        id: tempId,
        description: entry.description,
        amountCents: first,
        date: entry.date,
        categoryId: entry.categoryId,
        kind: entry.kind,
        cardId: entry.cardId,
        statement: null,
        installmentGroup: entry.installments ? tempId : null,
        installmentIndex: entry.installments ? 1 : null,
        installmentCount: entry.installments,
        paymentMethod: entry.paymentMethod ?? null,
        note: entry.note ?? null,
        createdAt: new Date().toISOString(),
        pending: true,
      };
      await patchMonth(month, (list) => sortTape([optimistic, ...list]));

      try {
        const result = await api<{ transaction: Transaction; created: number }>('/transactions', {
          method: 'POST',
          json: {
            description: entry.description,
            amountCents: entry.amountCents,
            date: entry.date,
            categoryId: entry.categoryId,
            cardId: entry.cardId,
            ...(entry.installments ? { installments: entry.installments } : {}),
            ...(entry.paymentMethod ? { paymentMethod: entry.paymentMethod } : {}),
            ...(entry.note ? { note: entry.note } : {}),
          },
        });
        await patchMonth(month, (list) => sortTape(list.map((t) => (t.id === tempId ? result.transaction : t))));
        void refresh();
        return result;
      } catch (err) {
        await patchMonth(month, (list) => list.filter((t) => t.id !== tempId));
        throw err instanceof ApiError ? err : new ApiError('Não foi possível anotar.', 0, 'UNKNOWN');
      }
    },
    [patchMonth, refresh],
  );

  const update = useCallback(
    async (before: Transaction, changes: TransactionChanges) => {
      const { transaction } = await api<{ transaction: Transaction }>(`/transactions/${before.id}`, {
        method: 'PATCH',
        json: changes,
      });
      const oldMonth = before.date.slice(0, 7);
      const newMonth = transaction.date.slice(0, 7);
      if (oldMonth === newMonth) {
        await patchMonth(oldMonth, (list) => sortTape(list.map((t) => (t.id === transaction.id ? transaction : t))));
      } else {
        await patchMonth(oldMonth, (list) => list.filter((t) => t.id !== transaction.id));
      }
      void refresh();
      return transaction;
    },
    [patchMonth, refresh],
  );

  /**
   * Some da tela na hora; só é apagado no servidor depois da janela de
   * desfazer. Parcela → apaga a compra inteira (todas as parcelas).
   */
  const remove = useCallback(
    (tx: Transaction) => {
      const month = tx.date.slice(0, 7);
      const group = tx.installmentGroup && tx.installmentCount ? tx.installmentGroup : null;
      const key = group ? `g:${group}` : tx.id;
      const url = `/api/transactions/${tx.id}${group ? '?scope=group' : ''}`;
      void patchMonth(month, (list) => list.filter((t) => (group ? t.installmentGroup !== group : t.id !== tx.id)));

      const timer = setTimeout(async () => {
        pendingDeletes.delete(key);
        try {
          await api(url.replace(/^\/api/, ''), { method: 'DELETE' });
        } catch (err) {
          toast.show(err instanceof ApiError ? err.message : 'Não foi possível apagar.', { tone: 'error' });
        }
        void refresh();
      }, UNDO_MS);
      pendingDeletes.set(key, { timer, url });

      toast.show(group ? `"${tx.description}" apagado (${tx.installmentCount} parcelas).` : `"${tx.description}" apagado.`, {
        duration: UNDO_MS,
        action: {
          label: 'Desfazer',
          onClick: () => {
            clearTimeout(timer);
            pendingDeletes.delete(key);
            void patchMonth(month, (list) => sortTape([tx, ...list]));
          },
        },
      });
    },
    [patchMonth, refresh, toast],
  );

  /** Registra o pagamento (total ou parcial) de uma fatura. */
  const pay = useCallback(
    async (cardId: string, statement: string, amountCents: number, date: string, today: string) => {
      const { payment } = await api<{ payment: CardPayment }>(`/cards/${cardId}/payments?today=${today}`, {
        method: 'POST',
        json: { statement, amountCents, date },
      });
      void refresh();
      return payment;
    },
    [refresh],
  );

  const unpay = useCallback(
    async (payment: Pick<CardPayment, 'id' | 'amountCents'>) => {
      await api(`/cards/payments/${payment.id}`, { method: 'DELETE' });
      toast.show(`Pagamento de ${formatBRL(payment.amountCents)} desfeito.`);
      void refresh();
    },
    [refresh, toast],
  );

  return { create, update, remove, pay, unpay, monthName };
}
