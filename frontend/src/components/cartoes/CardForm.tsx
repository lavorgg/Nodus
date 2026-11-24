'use client';

import { useState } from 'react';
import { formatPlain, parseAmount } from '@/lib/money';
import { paint, PALETTE } from '@/lib/palette';
import type { Card } from '@/lib/types';

export interface CardFormValues {
  name: string;
  color: string;
  closingDay: number;
  dueDay: number;
  limitCents: number | null;
}

const field =
  'h-10 w-full rounded-lg border border-rule bg-paper/40 px-3 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

interface Props {
  initial?: Partial<Card>;
  submitLabel: string;
  note?: string;
  /** Retorna mensagem de erro, ou null em caso de sucesso. */
  onSubmit: (values: CardFormValues) => Promise<string | null>;
}

export function CardForm({ initial, submitLabel, note, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? PALETTE[4]);
  const [closingDay, setClosingDay] = useState(initial?.closingDay ?? 28);
  const [dueDay, setDueDay] = useState(initial?.dueDay ?? 5);
  const [limit, setLimit] = useState(initial?.limitCents ? formatPlain(initial.limitCents) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Dê um nome ao cartão.');
    if (closingDay === dueDay) return setError('Fechamento e vencimento não podem ser no mesmo dia.');
    const limitCents = limit.trim() ? parseAmount(limit) : null;
    if (limit.trim() && !limitCents) return setError('Limite inválido. Ex.: 5.000');

    setSaving(true);
    const message = await onSubmit({ name: name.trim(), color, closingDay, dueDay, limitCents });
    setSaving(false);
    setError(message);
    if (!message && !initial) {
      setName('');
      setLimit('');
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Nome
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank" maxLength={30} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Fecha dia
          <select className={field} value={closingDay} onChange={(e) => setClosingDay(Number(e.target.value))}>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Vence dia
          <select className={field} value={dueDay} onChange={(e) => setDueDay(Number(e.target.value))}>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          Limite (opcional)
          <input
            className={`${field} font-mono`}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            placeholder="5.000,00"
            inputMode="decimal"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <fieldset className="flex items-center gap-1.5">
          <legend className="sr-only">Cor</legend>
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Cor ${c}`}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-full ${c === color ? 'ring-2 ring-ink ring-offset-2 ring-offset-sheet' : ''}`}
              style={{ background: paint(c) }}
            />
          ))}
        </fieldset>
        <button type="submit" disabled={saving} className="ml-auto h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50">
          {saving ? 'Salvando…' : submitLabel}
        </button>
      </div>

      <p className="text-xs text-ink-3">
        {note ??
          'Compras a partir do dia do fechamento caem na fatura seguinte. Dia 31 em meses mais curtos vale o último dia do mês.'}
      </p>
      {error ? (
        <p role="alert" className="rounded-lg bg-out-soft px-3 py-2 text-sm text-out">
          {error}
        </p>
      ) : null}
    </form>
  );
}
