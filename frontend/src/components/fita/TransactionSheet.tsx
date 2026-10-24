'use client';

import { useEffect, useRef, useState } from 'react';
import { useLedger } from '@/hooks/use-ledger';
import { ApiError } from '@/lib/api';
import { isValidDate, monthShort } from '@/lib/dates';
import { formatPlain, parseAmount } from '@/lib/money';
import { statementFor } from '@/lib/statements';
import type { Card, Category, Transaction } from '@/lib/types';

interface Props {
  tx: Transaction | null;
  categories: Category[];
  cards: Card[];
  onClose: () => void;
}

const field =
  'h-11 w-full rounded-xl border border-rule bg-paper/40 px-3 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet';

export function TransactionSheet({ tx, categories, cards, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { update, remove } = useLedger();

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [cardId, setCardId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (tx) {
      setDescription(tx.description);
      setAmount(formatPlain(tx.amountCents));
      setDate(tx.date);
      setCategoryId(tx.categoryId);
      setCardId(tx.cardId ?? '');
      setError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [tx]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tx) return;
    const cents = parseAmount(amount);
    if (!description.trim()) return setError('Escreva uma descrição.');
    if (!cents) return setError('Valor inválido. Ex.: 42,90');
    if (!isValidDate(date)) return setError('Data inválida.');

    const changes: Parameters<typeof update>[1] = {};
    if (description.trim() !== tx.description) changes.description = description.trim();
    if (cents !== tx.amountCents) changes.amountCents = cents;
    if (date !== tx.date) changes.date = date;
    if (categoryId !== tx.categoryId) changes.categoryId = categoryId;
    if ((cardId || null) !== tx.cardId) changes.cardId = cardId || null;
    if (Object.keys(changes).length === 0) return onClose();

    setSaving(true);
    try {
      await update(tx, changes);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const isInstallment = !!tx?.installmentCount;
  const selectedCard = cards.find((c) => c.id === cardId);

  const groups: [string, Category[]][] = [
    ['Despesas', categories.filter((c) => c.kind === 'EXPENSE')],
    ['Receitas', categories.filter((c) => c.kind === 'INCOME')],
  ];

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="sheet-title"
      className="card fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-b-none p-0 text-ink backdrop:bg-ink/35 md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-none md:w-[420px] md:rounded-none md:rounded-l-[14px]"
    >
      {tx ? (
      <form onSubmit={save} className="flex h-full flex-col gap-5 p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="eyebrow">
              {tx.kind === 'EXPENSE' ? 'Despesa' : 'Receita'}
              {isInstallment ? ` · parcela ${tx.installmentIndex} de ${tx.installmentCount}` : ''}
            </p>
            <h2 id="sheet-title" className="mt-1 text-lg font-semibold">
              Editar lançamento
            </h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-ink-3 hover:bg-rule-2" aria-label="Fechar">
            ✕
          </button>
        </div>

        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Descrição
          <input className={field} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm font-medium text-ink-2">
            Valor (R$)
            <input
              className={`${field} font-mono`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-ink-2">
            Data
            <input type="date" className={`${field} font-mono`} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Categoria
          <select className={field} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {groups.map(([label, list]) => (
              <optgroup key={label} label={label}>
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="text-xs font-normal text-ink-3">Trocar para uma categoria de outro tipo muda o lançamento de despesa para receita (ou o contrário).</span>
        </label>

        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Pago com
          <select
            className={`${field} disabled:opacity-60`}
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
            disabled={isInstallment}
          >
            <option value="">Conta (débito, Pix, dinheiro)</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                Cartão {c.name}
              </option>
            ))}
          </select>
          <span className="text-xs font-normal text-ink-3">
            {isInstallment
              ? 'Parcelas não trocam de cartão. Para mudar, apague a compra e lance de novo.'
              : selectedCard && isValidDate(date)
                ? `Cai na fatura de ${monthShort(statementFor(date, selectedCard), true)}. Conta como despesa na data da compra; sai da conta quando a fatura for paga.`
                : 'Sai da conta na data do lançamento.'}
          </span>
        </label>

        {error ? (
          <p role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
            {error}
          </p>
        ) : null}

        <div className="mt-auto flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              remove(tx);
              onClose();
            }}
            className="h-11 rounded-xl px-4 text-sm font-semibold text-out hover:bg-out-soft"
          >
            {isInstallment ? `Apagar as ${tx.installmentCount} parcelas` : 'Apagar'}
          </button>
          <button type="button" onClick={onClose} className="ml-auto h-11 rounded-xl px-4 text-sm font-medium text-ink-2 hover:bg-rule-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-paper disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
      ) : null}
    </dialog>
  );
}
