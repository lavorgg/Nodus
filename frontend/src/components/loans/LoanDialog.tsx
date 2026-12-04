'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMonth } from '@/components/shell/MonthContext';
import { useToast } from '@/components/shell/Toaster';
import { useCategories, useLoans, useRefreshLedger } from '@/hooks/use-data';
import { api, ApiError } from '@/lib/api';
import { formatDateBR, isValidDate } from '@/lib/dates';
import { LOAN_STATUS_LABEL } from '@/lib/loans';
import { formatBRL, formatPlain, parseAmount } from '@/lib/money';
import { MAX_NOTE, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, isPaymentMethod } from '@/lib/transaction-form';
import type { Loan, PaymentMethod } from '@/lib/types';

/** null = fechado; create = "Emprestei"; manage = um empréstimo já registrado. */
export type LoanTarget = { mode: 'create' } | { mode: 'manage'; loanId: string } | null;

const field =
  'h-11 w-full rounded-xl border border-rule bg-paper/40 px-3 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet';
const ghost = 'h-10 rounded-xl px-3 text-sm font-medium text-ink-2 hover:bg-rule-2';
const primary = 'h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50';

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/**
 * Empréstimo "a receber": sai da conta, NÃO é despesa, não entra no Disponível
 * até voltar. Devolução pode ser parcial. Se não voltar, "Virou gasto" cria uma
 * despesa normal com o que faltava (ver schema.prisma, decisão 9).
 */
export function LoanDialog({ target, onClose }: { target: LoanTarget; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { loans } = useLoans();
  const loan = target?.mode === 'manage' ? loans.find((l) => l.id === target.loanId) : undefined;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target && !dialog.open) dialog.showModal();
    else if (!target && dialog.open) dialog.close();
  }, [target]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="loan-title"
      className="card m-auto w-[min(460px,calc(100vw-2rem))] p-0 text-ink backdrop:bg-scrim"
    >
      {target?.mode === 'create' ? <LoanForm key="create" onDone={onClose} onCancel={onClose} /> : null}
      {target?.mode === 'manage' && loan ? <ManageLoan key={loan.id} loan={loan} onClose={onClose} /> : null}
      {target?.mode === 'manage' && !loan ? <p className="p-6 text-sm text-ink-3">Carregando…</p> : null}
    </dialog>
  );
}

/** Criar ou editar. Editar não deixa o valor abaixo do que já voltou (a API confere). */
function LoanForm({ loan, onDone, onCancel }: { loan?: Loan; onDone: () => void; onCancel: () => void }) {
  const { today } = useMonth();
  const refresh = useRefreshLedger();
  const toast = useToast();
  const uid = useId();
  const [person, setPerson] = useState(loan?.person ?? '');
  const [amount, setAmount] = useState(loan ? formatPlain(loan.amountCents) : '');
  const [date, setDate] = useState(loan?.date ?? today);
  const [method, setMethod] = useState<PaymentMethod | ''>(loan?.paymentMethod ?? 'PIX');
  const [note, setNote] = useState(loan?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseAmount(amount);
    if (!person.trim()) return setError('Para quem foi o empréstimo?');
    if (!cents) return setError('Valor inválido. Ex.: 50 ou 1.234,56');
    if (!isValidDate(date)) return setError('Data inválida.');
    const body = { person: person.trim(), amountCents: cents, date, paymentMethod: method || null, note: note.trim() || null };
    setSaving(true);
    try {
      if (loan) await api(`/loans/${loan.id}`, { method: 'PATCH', json: body });
      else await api('/loans', { method: 'POST', json: body });
      void refresh();
      toast.show(loan ? 'Empréstimo atualizado.' : `Emprestou ${formatBRL(cents)} a ${body.person}. Fica a receber, fora do Disponível.`);
      onDone();
    } catch (err) {
      setError(errorText(err, 'Não foi possível salvar o empréstimo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 p-6">
      <div>
        <p className="eyebrow">A receber</p>
        <h2 id="loan-title" className="mt-1 text-lg font-semibold">
          {loan ? 'Editar empréstimo' : 'Emprestei dinheiro'}
        </h2>
      </div>
      <label className="grid gap-1.5 text-sm font-medium text-ink-2">
        Para quem
        <input className={field} value={person} onChange={(e) => setPerson(e.target.value)} maxLength={60} autoFocus />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Valor (R$)
          <input className={`${field} font-mono`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Saiu em
          <input type="date" className={`${field} font-mono`} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {/* <label for> explícito: com o <select> dentro do <label>, o nome acessível
          virava o rótulo + o texto de todas as opções. */}
      <div className="grid gap-1.5 text-sm font-medium text-ink-2">
        <label htmlFor={`${uid}-method`}>Como saiu da conta</label>
        <select id={`${uid}-method`} className={field} value={method} onChange={(e) => setMethod(isPaymentMethod(e.target.value) ? e.target.value : '')}>
          <option value="">Não informar</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_METHOD_LABELS[m]}
            </option>
          ))}
        </select>
      </div>
      <label className="grid gap-1.5 text-sm font-medium text-ink-2">
        Observação
        <input className={field} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_NOTE} placeholder="opcional" />
      </label>
      <p className="rounded-xl bg-paper/70 px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">
        Sai da conta, mas não é gasto: não entra em categorias nem no mês. Fica fora do Disponível até voltar.
      </p>
      {error ? (
        <p role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={ghost}>
          Cancelar
        </button>
        <button type="submit" disabled={saving} className={primary}>
          {saving ? 'Salvando…' : loan ? 'Salvar' : 'Registrar'}
        </button>
      </div>
    </form>
  );
}

type Panel = 'repay' | 'writeoff' | 'edit' | null;

function ManageLoan({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const uid = useId();
  const { today } = useMonth();
  const { categories, byId } = useCategories();
  const refresh = useRefreshLedger();
  const toast = useToast();
  const expenseCats = useMemo(() => categories.filter((c) => c.kind === 'EXPENSE'), [categories]);
  const [panel, setPanel] = useState<Panel>(loan.status === 'open' ? 'repay' : null);
  const [amount, setAmount] = useState(formatPlain(loan.outstandingCents));
  const [date, setDate] = useState(today);
  const [categoryId, setCategoryId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Depois de cada devolução o "falta" muda: o valor sugerido acompanha.
  useEffect(() => setAmount(formatPlain(loan.outstandingCents)), [loan.outstandingCents]);
  useEffect(() => {
    if (!categoryId && expenseCats.length) setCategoryId((expenseCats.find((c) => c.name === 'Outros') ?? expenseCats[0]!).id);
  }, [categoryId, expenseCats]);

  const run = async (work: () => Promise<unknown>, message: string, fallback: string, close = false) => {
    setError(null);
    setBusy(true);
    try {
      await work();
      await refresh();
      toast.show(message);
      if (close) onClose();
    } catch (err) {
      setError(errorText(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const repay = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseAmount(amount);
    if (!cents) return setError('Valor inválido.');
    if (cents > loan.outstandingCents) return setError(`Falta receber só ${formatBRL(loan.outstandingCents)}.`);
    if (!isValidDate(date)) return setError('Data inválida.');
    const left = loan.outstandingCents - cents;
    void run(
      () => api(`/loans/${loan.id}/repayments`, { method: 'POST', json: { amountCents: cents, date } }),
      left > 0 ? `${loan.person} devolveu ${formatBRL(cents)}. Ainda falta ${formatBRL(left)}.` : `${loan.person} devolveu tudo.`,
      'Não foi possível registrar a devolução.',
      left === 0,
    );
  };

  const writeOff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) return setError('Escolha a categoria da despesa.');
    if (!isValidDate(date)) return setError('Data inválida.');
    void run(
      () => api(`/loans/${loan.id}/write-off`, { method: 'POST', json: { date, categoryId } }),
      `${formatBRL(loan.outstandingCents)} viraram despesa em ${byId.get(categoryId)?.name ?? 'categoria'}.`,
      'Não foi possível converter em gasto.',
      true,
    );
  };

  if (panel === 'edit') return <LoanForm loan={loan} onDone={() => setPanel(null)} onCancel={() => setPanel(null)} />;

  const wo = loan.writeOffTransaction;
  return (
    <div className="space-y-5 p-6">
      <div>
        <p className="eyebrow">A receber · {LOAN_STATUS_LABEL[loan.status]}</p>
        <h2 id="loan-title" className="mt-1 text-lg font-semibold">
          {loan.person}
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Emprestou {formatBRL(loan.amountCents)} em {formatDateBR(loan.date)}
          {loan.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[loan.paymentMethod]}` : ''}
        </p>
        {loan.note ? <p className="mt-1 text-sm text-ink-3">↳ {loan.note}</p> : null}
      </div>

      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-rule bg-rule text-center">
        <div className="bg-sheet p-2.5">
          <dt className="eyebrow">Voltou</dt>
          <dd className="mt-1 font-mono text-[14px] text-in">{formatPlain(loan.repaidCents)}</dd>
        </div>
        <div className="bg-sheet p-2.5">
          <dt className="eyebrow">Virou gasto</dt>
          <dd className="mt-1 font-mono text-[14px]">{formatPlain(loan.writtenOffCents)}</dd>
        </div>
        <div className="bg-sheet p-2.5">
          <dt className="eyebrow">Falta</dt>
          <dd className="mt-1 font-mono text-[14px] font-semibold">{formatPlain(loan.outstandingCents)}</dd>
        </div>
      </dl>

      {loan.repayments.length > 0 ? (
        <ul className="space-y-1 text-sm" aria-label="Devoluções">
          {loan.repayments.map((r) => (
            <li key={r.id} className="flex items-center gap-2">
              <span className="text-ink-2">Devolveu em {formatDateBR(r.date)}</span>
              <span className="ml-auto font-mono text-in">+ {formatPlain(r.amountCents)}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => api(`/loans/repayments/${r.id}`, { method: 'DELETE' }), 'Devolução apagada.', 'Não foi possível apagar.')}
                className="rounded-md px-1.5 text-ink-3 hover:bg-rule-2 hover:text-out"
                aria-label={`Apagar devolução de ${formatBRL(r.amountCents)} em ${formatDateBR(r.date)}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {wo ? (
        <div className="flex items-center gap-2 rounded-xl bg-paper/70 px-3 py-2.5 text-[13px] text-ink-2">
          <span>
            Virou despesa em {formatDateBR(wo.date)}: {formatBRL(wo.amountCents)} em {byId.get(wo.categoryId)?.name ?? 'categoria'}.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(() => api(`/loans/${loan.id}/write-off`, { method: 'DELETE' }), 'Desfeito: voltou a ficar a receber.', 'Não foi possível desfazer.')
            }
            className="ml-auto shrink-0 font-medium text-accent underline underline-offset-4"
          >
            Desfazer
          </button>
        </div>
      ) : null}

      {loan.status === 'open' ? (
        <div className="space-y-3">
          <div role="tablist" aria-label="O que aconteceu" className="flex gap-1 rounded-xl bg-rule-2 p-1">
            {(
              [
                ['repay', 'Recebi'],
                ['writeoff', 'Não vai voltar'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={panel === key}
                onClick={() => {
                  setPanel(key);
                  setError(null);
                }}
                className={`h-9 flex-1 rounded-lg text-sm font-medium ${panel === key ? 'bg-sheet text-ink shadow-sm' : 'text-ink-2'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {panel === 'repay' ? (
            <form onSubmit={repay} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                Valor (R$)
                <input className={`${field} font-mono`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                Voltou em
                <input type="date" className={`${field} font-mono`} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <button type="submit" disabled={busy} className={`${primary} h-11`}>
                Registrar
              </button>
            </form>
          ) : null}

          {panel === 'writeoff' ? (
            <form onSubmit={writeOff} className="space-y-3">
              <p className="text-[13px] leading-relaxed text-ink-2">
                Os {formatBRL(loan.outstandingCents)} que faltam viram uma despesa normal nesta data: passam a contar no mês, na
                categoria e no orçamento. A conta não perde de novo.
              </p>
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <div className="grid gap-1.5 text-sm font-medium text-ink-2">
                  <label htmlFor={`${uid}-cat`}>Categoria</label>
                  <select id={`${uid}-cat`} className={field} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    {expenseCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                  Data
                  <input type="date" className={`${field} font-mono`} value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <button type="submit" disabled={busy} className={`${primary} h-11`}>
                  Virou gasto
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-4">
        {confirmDelete ? (
          <>
            <span className="text-[13px] text-out">Apagar o empréstimo, as devoluções{wo ? ' e a despesa criada' : ''}?</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => api(`/loans/${loan.id}`, { method: 'DELETE' }), 'Empréstimo apagado.', 'Não foi possível apagar.', true)}
              className="h-10 rounded-xl bg-out px-3 text-sm font-semibold text-paper"
            >
              Apagar
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className={ghost}>
              Não
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setConfirmDelete(true)} className={`${ghost} text-out`}>
              Apagar
            </button>
            <button type="button" onClick={() => setPanel('edit')} className={ghost}>
              Editar
            </button>
            <button type="button" onClick={onClose} className={`${primary} ml-auto`}>
              Fechar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
