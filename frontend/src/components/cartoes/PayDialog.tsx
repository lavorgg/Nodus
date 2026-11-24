'use client';

import { useEffect, useRef, useState } from 'react';
import { useMonth } from '@/components/shell/MonthContext';
import { useToast } from '@/components/shell/Toaster';
import { useLedger } from '@/hooks/use-ledger';
import { ApiError } from '@/lib/api';
import { formatDateBR, isValidDate, monthShort } from '@/lib/dates';
import { formatBRL, formatPlain, parseAmount } from '@/lib/money';
import type { Card, StatementSummary } from '@/lib/types';
import { paint } from '@/lib/palette';

export interface PayTarget {
  card: Card;
  statement: StatementSummary;
}

const field =
  'h-11 w-full rounded-xl border border-rule bg-paper/40 px-3 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet';

/**
 * "Paguei a fatura". Valor sugerido = o que falta; dá para pagar só parte.
 * O pagamento tira da conta e abate a fatura. Não cria despesa: as compras
 * já contaram como despesa quando foram feitas.
 */
export function PayDialog({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { today } = useMonth();
  const { pay } = useLedger();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target) {
      setAmount(formatPlain(target.statement.remainingCents));
      setDate(today);
      setError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [target, today]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const cents = parseAmount(amount);
    if (!cents) return setError('Valor inválido. Ex.: 1.234,56');
    if (cents > target.statement.remainingCents) {
      return setError(`Falta só ${formatBRL(target.statement.remainingCents)} nessa fatura.`);
    }
    if (!isValidDate(date)) return setError('Data inválida.');

    setSaving(true);
    try {
      await pay(target.card.id, target.statement.statement, cents, date, today);
      const partial = cents < target.statement.remainingCents;
      toast.show(
        partial
          ? `Pago ${formatBRL(cents)} da fatura ${target.card.name}. Ainda falta ${formatBRL(target.statement.remainingCents - cents)}.`
          : `Fatura ${target.card.name} de ${monthShort(target.statement.statement)} paga.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível registrar o pagamento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="pay-title"
      className="card m-auto w-[min(440px,calc(100vw-2rem))] p-0 text-ink backdrop:bg-scrim"
    >
      {target ? (
        <form onSubmit={submit} className="space-y-5 p-6">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <span className="h-2 w-3 rounded-[2px]" style={{ background: paint(target.card.color) }} />
              {target.card.name} · fatura de {monthShort(target.statement.statement, true)}
            </p>
            <h2 id="pay-title" className="mt-1 text-lg font-semibold">
              Registrar pagamento
            </h2>
            <p className="mt-2 text-sm text-ink-2">
              Total {formatBRL(target.statement.totalCents)}
              {target.statement.paidCents > 0 ? ` · já pago ${formatBRL(target.statement.paidCents)}` : ''} · vence{' '}
              {formatDateBR(target.statement.dueDate)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-sm font-medium text-ink-2">
              Valor pago (R$)
              <input
                className={`${field} font-mono`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                autoFocus
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-ink-2">
              Pago em
              <input type="date" className={`${field} font-mono`} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>

          <p className="rounded-xl bg-paper/70 px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">
            Sai {formatBRL(parseAmount(amount) ?? 0)} da conta. Não vira despesa: as compras dessa fatura já contaram
            como despesa nos dias em que foram feitas.
          </p>

          {error ? (
            <p role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-medium text-ink-2 hover:bg-rule-2">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-paper disabled:opacity-50">
              {saving ? 'Registrando…' : 'Registrar pagamento'}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
