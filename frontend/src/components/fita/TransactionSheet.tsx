'use client';

import { useEffect, useRef, useState } from 'react';
import { useMonth } from '@/components/shell/MonthContext';
import { useToast } from '@/components/shell/Toaster';
import { useLedger } from '@/hooks/use-ledger';
import { ApiError } from '@/lib/api';
import { isValidDate, monthName, monthShort } from '@/lib/dates';
import { formatBRL, formatPlain, parseAmount } from '@/lib/money';
import { MAX_INSTALLMENTS } from '@/lib/quick-entry';
import { statementFor } from '@/lib/statements';
import {
  changesFrom,
  emptyDraft,
  installmentPlan,
  MAX_DESCRIPTION,
  MAX_NOTE,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  validateDraft,
  type Draft,
} from '@/lib/transaction-form';
import type { Card, Category, Kind, Transaction } from '@/lib/types';

/** O que a folha mostra: editar um lançamento, criar um novo (com rascunho opcional) ou nada. */
export type SheetTarget = { mode: 'edit'; tx: Transaction } | { mode: 'create'; draft?: Partial<Draft> } | null;

interface Props {
  target: SheetTarget;
  categories: Category[];
  cards: Card[];
  onClose: () => void;
  /** Depois de criar: id do 1º lançamento, para a fita destacar. */
  onCreated?: (id: string) => void;
  /** Presente só quando a despesa aberta pode virar empréstimo "a receber" (v4.4). */
  onMakeLoan?: (tx: Transaction) => void;
}

/**
 * Rótulo + controle + dica. A dica fica FORA do <label>: dentro, ela entraria
 * no nome do campo e o leitor de tela a leria duas vezes (nome e descrição).
 */
function Field({
  id,
  text,
  aside,
  hint,
  children,
}: {
  id: string;
  text: string;
  aside?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-medium text-ink-2">
        {text}
        {aside}
      </label>
      {children}
      {hint ? (
        <span id={`${id}-hint`} className="text-xs text-ink-3">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

const field =
  'h-11 w-full rounded-xl border border-rule bg-paper/40 px-3 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet aria-[invalid=true]:border-out disabled:opacity-60';

const ID: Record<keyof Draft, string> = {
  kind: 'sheet-kind-EXPENSE',
  amount: 'sheet-amount',
  date: 'sheet-date',
  categoryId: 'sheet-category',
  cardId: 'sheet-card',
  paymentMethod: 'sheet-method',
  installments: 'sheet-installments',
  description: 'sheet-description',
  note: 'sheet-note',
};

function draftFromTx(tx: Transaction): Draft {
  return {
    kind: tx.kind,
    amount: formatPlain(tx.amountCents),
    date: tx.date,
    categoryId: tx.categoryId,
    cardId: tx.cardId ?? '',
    paymentMethod: tx.paymentMethod ?? '',
    installments: 1,
    description: tx.description,
    note: tx.note ?? '',
  };
}

export function TransactionSheet({ target, categories, cards, onClose, onCreated, onMakeLoan }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { create, update, remove } = useLedger();
  const { today, month, setMonth } = useMonth();
  const toast = useToast();

  const [d, setD] = useState<Draft>(() => emptyDraft(today));
  const [error, setError] = useState<{ message: string; field: keyof Draft | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const tx = target?.mode === 'edit' ? target.tx : null;
  const creating = target?.mode === 'create';

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target) {
      setD(target.mode === 'edit' ? draftFromTx(target.tx) : { ...emptyDraft(today), ...target.draft });
      setError(null);
      setSaving(false);
      if (!dialog.open) dialog.showModal();
      // Criar: o cursor já começa no valor (no editar, o foco fica no topo da folha).
      if (target.mode === 'create') requestAnimationFrame(() => document.getElementById(ID.amount)?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
    // O rascunho é montado ao abrir; `today` só muda à meia-noite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setD((prev) => ({ ...prev, [key]: value }));
    setError((e) => (e?.field === key || e?.field === null ? null : e));
  };

  /** Trocar o tipo só filtra as categorias; a categoria escolhida sai se for do outro tipo. */
  const setKind = (kind: Kind) => {
    setD((prev) => {
      const current = categories.find((c) => c.id === prev.categoryId);
      return {
        ...prev,
        kind,
        categoryId: current && current.kind === kind ? prev.categoryId : '',
        installments: kind === 'INCOME' ? 1 : prev.installments,
      };
    });
    setError(null);
  };

  const setCard = (cardId: string) => {
    setD((prev) => ({ ...prev, cardId, installments: cardId ? prev.installments : 1 }));
    setError(null);
  };

  const fail = (message: string, key: keyof Draft | null) => {
    setError({ message, field: key });
    if (key) requestAnimationFrame(() => document.getElementById(ID[key])?.focus());
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || saving) return;
    const result = validateDraft(d, categories, cards, { requireDescription: !creating });
    if (!result.ok) return fail(result.error, result.field);

    if (tx) {
      const changes = changesFrom(tx, result.entry);
      if (Object.keys(changes).length === 0) return onClose();
      setSaving(true);
      try {
        await update(tx, changes);
        onClose();
      } catch (err) {
        fail(err instanceof ApiError ? err.message : 'Não foi possível salvar.', null);
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      const { transaction, created } = await create(result.entry);
      onCreated?.(transaction.id);
      onClose();
      const target = result.entry.date.slice(0, 7);
      const card = cards.find((c) => c.id === result.entry.cardId);
      if (created > 1 && card) {
        const plan = installmentPlan(result.entry.amountCents, created, result.entry.date, card);
        toast.show(`${created} parcelas no ${card.name}, até a fatura de ${monthShort(plan.lastStatement, true)}.`);
      } else if (target !== month) {
        toast.show(`Anotado em ${monthName(target)}.`, { action: { label: 'Ver', onClick: () => setMonth(target) } });
      }
    } catch (err) {
      // A folha continua aberta com tudo preenchido: é só tentar de novo.
      fail(err instanceof ApiError ? err.message : 'Não foi possível anotar.', null);
    } finally {
      setSaving(false);
    }
  };

  const isInstallment = !!tx?.installmentCount;
  const selectedCategory = categories.find((c) => c.id === d.categoryId);
  const kind: Kind = creating ? d.kind : (selectedCategory?.kind ?? tx?.kind ?? 'EXPENSE');
  const selectedCard = cards.find((c) => c.id === d.cardId);
  const canInstall = creating && !!selectedCard && kind === 'EXPENSE';
  const amountCents = parseAmount(d.amount);
  const plan =
    canInstall && d.installments > 1 && amountCents && amountCents >= d.installments && isValidDate(d.date)
      ? installmentPlan(amountCents, d.installments, d.date, selectedCard)
      : null;
  const invalid = (key: keyof Draft) => (error?.field === key ? true : undefined);
  const describedBy = (key: keyof Draft, extra?: string) =>
    [error?.field === key ? 'sheet-error' : null, extra].filter(Boolean).join(' ') || undefined;

  const groups: [string, Category[]][] = creating
    ? [[kind === 'EXPENSE' ? 'Despesas' : 'Receitas', categories.filter((c) => c.kind === kind)]]
    : [
        ['Despesas', categories.filter((c) => c.kind === 'EXPENSE')],
        ['Receitas', categories.filter((c) => c.kind === 'INCOME')],
      ];

  const paidWithHint = (() => {
    if (isInstallment) return 'Parcelas não trocam de cartão. Para mudar, apague a compra e lance de novo.';
    if (selectedCard && isValidDate(d.date)) {
      const statement = monthShort(statementFor(d.date, selectedCard), true);
      if (kind === 'INCOME') return `Receita no cartão é estorno: abate a fatura de ${statement}.`;
      if (plan) {
        const first = plan.parcels[0]!;
        const rest = plan.parcels[plan.parcels.length - 1]!;
        const parcels = first === rest ? `${plan.parcels.length}× ${formatBRL(rest)}` : `1× ${formatBRL(first)} + ${plan.parcels.length - 1}× ${formatBRL(rest)}`;
        return `${parcels}, nas faturas de ${monthShort(plan.firstStatement, true)} a ${monthShort(plan.lastStatement, true)}.`;
      }
      return `Cai na fatura de ${statement}. Conta como despesa na data da compra; sai da conta quando a fatura for paga.`;
    }
    return kind === 'INCOME' ? 'Entra na conta na data do lançamento.' : 'Sai da conta na data do lançamento.';
  })();

  const noteParcels = isInstallment ? tx!.installmentCount! : canInstall && d.installments > 1 ? d.installments : 0;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="sheet-title"
      className="card fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-b-none p-0 text-ink backdrop:bg-scrim md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-[14px]"
    >
      {target ? (
        <form onSubmit={save} noValidate className="flex min-h-full flex-col gap-5 p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="eyebrow">
                {kind === 'EXPENSE' ? 'Despesa' : 'Receita'}
                {isInstallment ? ` · parcela ${tx!.installmentIndex} de ${tx!.installmentCount}` : ''}
              </p>
              <h2 id="sheet-title" className="mt-1 text-lg font-semibold">
                {creating ? 'Novo lançamento' : 'Editar lançamento'}
              </h2>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-ink-3 hover:bg-rule-2" aria-label="Fechar">
              ✕
            </button>
          </div>

          {creating ? (
            <fieldset className="grid grid-cols-2 gap-1 rounded-xl border border-rule bg-paper/40 p-1">
              <legend className="sr-only">Tipo</legend>
              {(['EXPENSE', 'INCOME'] as const).map((k) => (
                <label
                  key={k}
                  className={`flex h-10 cursor-pointer items-center justify-center rounded-lg text-sm font-semibold transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent ${
                    kind === k ? (k === 'EXPENSE' ? 'bg-out-soft text-out' : 'bg-in-soft text-in') : 'text-ink-2 hover:bg-rule-2'
                  }`}
                >
                  <input
                    id={`sheet-kind-${k}`}
                    type="radio"
                    name="sheet-kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => setKind(k)}
                    className="sr-only"
                  />
                  {k === 'EXPENSE' ? '− Despesa' : '+ Receita'}
                </label>
              ))}
            </fieldset>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Field id={ID.amount} text="Valor (R$)">
              <input
                id={ID.amount}
                className={`${field} font-mono`}
                value={d.amount}
                onChange={(e) => set('amount', e.target.value)}
                inputMode="decimal"
                placeholder="0,00"
                autoComplete="off"
                aria-invalid={invalid('amount')}
                aria-describedby={describedBy('amount')}
              />
            </Field>
            <Field id={ID.date} text="Data">
              <input
                id={ID.date}
                type="date"
                className={`${field} font-mono`}
                value={d.date}
                onChange={(e) => set('date', e.target.value)}
                aria-invalid={invalid('date')}
                aria-describedby={describedBy('date')}
              />
            </Field>
          </div>

          <Field
            id={ID.categoryId}
            text="Categoria"
            hint={
              creating
                ? groups[0]![1].length === 0
                  ? `Nenhuma categoria de ${kind === 'EXPENSE' ? 'despesa' : 'receita'}. Crie uma em Categorias.`
                  : undefined
                : 'Trocar para uma categoria de outro tipo muda o lançamento de despesa para receita (ou o contrário).'
            }
          >
            <select
              id={ID.categoryId}
              className={field}
              value={d.categoryId}
              onChange={(e) => set('categoryId', e.target.value)}
              aria-invalid={invalid('categoryId')}
              aria-describedby={describedBy('categoryId', creating && groups[0]![1].length > 0 ? undefined : `${ID.categoryId}-hint`)}
            >
              {creating ? <option value="">Escolha a categoria</option> : null}
              {groups.map(([name, list]) => (
                <optgroup key={name} label={name}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>

          <Field id={ID.cardId} text="Pago com" hint={paidWithHint}>
            <select
              id={ID.cardId}
              className={field}
              value={d.cardId}
              onChange={(e) => setCard(e.target.value)}
              disabled={isInstallment}
              aria-invalid={invalid('cardId')}
              aria-describedby={describedBy('cardId', `${ID.cardId}-hint`)}
            >
              <option value="">Conta (Pix, débito, boleto…)</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  Cartão {c.name}
                </option>
              ))}
            </select>
          </Field>

          {!d.cardId ? (
            <Field id={ID.paymentMethod} text="Forma de pagamento">
              <select
                id={ID.paymentMethod}
                className={field}
                value={d.paymentMethod}
                onChange={(e) => set('paymentMethod', e.target.value as Draft['paymentMethod'])}
                aria-invalid={invalid('paymentMethod')}
                aria-describedby={describedBy('paymentMethod')}
              >
                <option value="">Não informada</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
          ) : canInstall ? (
            <Field id={ID.installments} text="Parcelas" hint={d.installments > 1 ? 'O valor acima é o total da compra.' : undefined}>
              <select
                id={ID.installments}
                className={field}
                value={d.installments}
                onChange={(e) => set('installments', Number(e.target.value))}
                aria-invalid={invalid('installments')}
                aria-describedby={describedBy('installments', d.installments > 1 ? `${ID.installments}-hint` : undefined)}
              >
                <option value={1}>À vista</option>
                {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n}x
                  </option>
                ))}
              </select>
            </Field>
          ) : null}

          <Field id={ID.description} text="Descrição" hint={creating ? 'Opcional. Vazia, usa o nome da categoria.' : undefined}>
            <input
              id={ID.description}
              className={field}
              value={d.description}
              onChange={(e) => set('description', e.target.value)}
              maxLength={MAX_DESCRIPTION}
              placeholder={creating ? (selectedCategory?.name ?? 'Ex.: Mercado do mês') : undefined}
              aria-invalid={invalid('description')}
              aria-describedby={describedBy('description', creating ? `${ID.description}-hint` : undefined)}
            />
          </Field>

          <Field
            id={ID.note}
            text="Observação"
            aside={
              <span className="font-mono text-[11px] font-normal text-ink-3" aria-hidden="true">
                {d.note.length}/{MAX_NOTE}
              </span>
            }
            hint={`${noteParcels > 1 ? `Vale para todas as ${noteParcels} parcelas da compra. ` : ''}Opcional, até ${MAX_NOTE} caracteres.`}
          >
            <textarea
              id={ID.note}
              className={`${field} h-auto min-h-[5.5rem] resize-y py-2.5 leading-snug`}
              value={d.note}
              onChange={(e) => set('note', e.target.value)}
              maxLength={MAX_NOTE}
              rows={3}
              placeholder="Ex.: onde está a nota fiscal, garantia, como foi pago…"
              aria-invalid={invalid('note')}
              aria-describedby={describedBy('note', `${ID.note}-hint`)}
            />
          </Field>

          {error ? (
            <p id="sheet-error" role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
              {error.message}
            </p>
          ) : null}

          {tx && onMakeLoan ? (
            <p className="rounded-xl bg-paper/70 px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">
              Emprestou esse dinheiro?{' '}
              <button type="button" onClick={() => onMakeLoan(tx)} className="font-medium text-accent underline underline-offset-4">
                Converter em a receber
              </button>
              <span className="text-ink-3"> · sai das despesas e fica fora do Disponível até voltar.</span>
            </p>
          ) : null}

          <div className="mt-auto flex items-center gap-3 pt-2">
            {tx ? (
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
            ) : null}
            <button type="button" onClick={onClose} className="ml-auto h-11 rounded-xl px-4 text-sm font-medium text-ink-2 hover:bg-rule-2">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-paper disabled:opacity-50">
              {saving ? 'Salvando…' : creating ? 'Lançar' : 'Salvar'}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
