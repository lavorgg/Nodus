'use client';

import { useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useToast } from '@/components/shell/Toaster';
import { useCategories, useRefreshLedger } from '@/hooks/use-data';
import { useLedger } from '@/hooks/use-ledger';
import { api, ApiError } from '@/lib/api';
import { formatDateBR, monthShort } from '@/lib/dates';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Card, StatementDetail, StatementStatus, StatementSummary } from '@/lib/types';
import { CardForm, type CardFormValues } from './CardForm';
import type { PayTarget } from './PayDialog';
import { paint } from '@/lib/palette';

const STATUS: Record<StatementStatus, { label: (s: StatementSummary) => string; tone: string }> = {
  open: { label: (s) => `Aberta · fecha ${formatDateBR(s.closingDate).slice(0, 5)}`, tone: 'bg-accent-soft text-accent' },
  closed: { label: (s) => `Fechada · vence ${formatDateBR(s.dueDate).slice(0, 5)}`, tone: 'bg-ink text-paper' },
  overdue: { label: (s) => `Vencida em ${formatDateBR(s.dueDate).slice(0, 5)}`, tone: 'bg-out text-on-out' },
  paid: { label: () => 'Paga', tone: 'bg-in-soft text-in' },
  future: { label: (s) => `Futura · vence ${formatDateBR(s.dueDate).slice(0, 5)}`, tone: 'bg-rule-2 text-ink-2' },
};

/** Ordem de leitura: o que pede ação primeiro, depois a aberta, depois o resto. */
const ORDER: Record<StatementStatus, number> = { overdue: 0, closed: 1, open: 2, future: 3, paid: 4 };

function StatementItems({ card, statement }: { card: Card; statement: StatementSummary }) {
  const { byId } = useCategories();
  const { unpay } = useLedger();
  const { data } = useSWR<StatementDetail>(`/cards/${card.id}/statements/${statement.statement}`);

  if (!data) return <p className="px-3 py-4 text-sm text-ink-3">Carregando…</p>;
  if (data.items.length === 0 && data.payments.length === 0) {
    return <p className="px-3 py-4 text-sm text-ink-3">Nenhuma compra nesta fatura ainda.</p>;
  }

  return (
    <div className="space-y-3 px-1 pt-1 pb-3 md:px-3">
      <ul className="divide-y divide-rule-2 rounded-lg border border-rule-2 bg-sheet">
        {data.items.map((t) => {
          const cat = byId.get(t.categoryId);
          return (
            <li key={t.id} className="flex items-baseline gap-3 px-3 py-2 text-[14px]">
              <span className="w-11 shrink-0 font-mono text-[12px] text-ink-3">{formatDateBR(t.date).slice(0, 5)}</span>
              <span className="min-w-0 flex-1 truncate">
                {t.description}
                {t.installmentIndex ? (
                  <span className="ml-2 font-mono text-[11px] text-ink-3">
                    {t.installmentIndex}/{t.installmentCount}
                  </span>
                ) : null}
              </span>
              <span className="hidden items-center gap-1.5 text-[12px] text-ink-3 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: paint(cat?.color) }} />
                {cat?.name}
              </span>
              <span className={`font-mono tabular-nums ${t.kind === 'INCOME' ? 'text-in' : ''}`}>
                {t.kind === 'INCOME' ? '− ' : ''}
                {formatPlain(t.amountCents)}
              </span>
            </li>
          );
        })}
      </ul>
      {data.payments.length > 0 ? (
        <ul className="space-y-1.5">
          {data.payments.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 text-[13px] text-ink-2">
              <span aria-hidden="true">⇄</span>
              <span className="flex-1">
                Pagamento em {formatDateBR(p.date)} · <span className="font-mono">{formatPlain(p.amountCents)}</span>
              </span>
              <button type="button" onClick={() => void unpay(p)} className="rounded-md px-2 py-1 text-[12px] text-ink-3 hover:bg-rule-2 hover:text-ink">
                Desfazer pagamento
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function StatementRow({ card, s, onPay }: { card: Card; s: StatementSummary; onPay: (t: PayTarget) => void }) {
  const [open, setOpen] = useState(false);
  const st = STATUS[s.status];
  const canPay = s.remainingCents > 0 && s.status !== 'future';
  const urgent = s.status === 'closed' || s.status === 'overdue';

  return (
    <li className="border-b border-rule-2 last:border-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-left"
        >
          <span className={`text-ink-3 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true">
            ›
          </span>
          <span className="w-14 shrink-0 font-semibold capitalize sm:w-16">{monthShort(s.statement, true)}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.label(s)}</span>
          <span className="hidden text-[12px] text-ink-3 sm:inline">
            {s.count} {s.count === 1 ? 'item' : 'itens'}
          </span>
        </button>
        <span className="ml-auto text-right">
          <span className="block font-mono text-[15px] tabular-nums">{formatPlain(s.totalCents)}</span>
          {s.paidCents > 0 && s.remainingCents > 0 ? (
            <span className="block text-[11px] text-ink-3">falta {formatPlain(s.remainingCents)}</span>
          ) : null}
        </span>
        {canPay ? (
          <button
            type="button"
            onClick={() => onPay({ card, statement: s })}
            className={`h-9 rounded-lg px-3 text-sm font-semibold ${urgent ? 'bg-ink text-paper' : 'border border-rule text-ink-2 hover:border-ink-3 hover:text-ink'}`}
          >
            {urgent ? 'Pagar' : 'Adiantar'}
          </button>
        ) : (
          <span className="w-[68px]" aria-hidden="true" />
        )}
      </div>
      {open ? <StatementItems card={card} statement={s} /> : null}
    </li>
  );
}

export function CardPanel({ card, onPay }: { card: Card; onPay: (t: PayTarget) => void }) {
  const { mutate } = useSWRConfig();
  const refresh = useRefreshLedger();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const sorted = [...card.statements].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.statement.localeCompare(b.statement));
  const main = sorted.filter((s) => s.status !== 'future' && s.status !== 'paid');
  const future = sorted.filter((s) => s.status === 'future');
  const paid = sorted.filter((s) => s.status === 'paid').sort((a, b) => b.statement.localeCompare(a.statement));
  const futureTotal = future.reduce((a, s) => a + s.totalCents, 0);

  const used = card.owedCents + card.futureCents;
  const ratio = card.limitCents ? Math.min(1, used / card.limitCents) : 0;

  const save = async (values: CardFormValues) => {
    try {
      await api(`/cards/${card.id}`, { method: 'PATCH', json: values });
      await mutate((k) => typeof k === 'string' && k.startsWith('/cards'));
      void refresh();
      setEditing(false);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : 'Não foi possível salvar.';
    }
  };

  const remove = async () => {
    try {
      await api(`/cards/${card.id}`, { method: 'DELETE' });
      toast.show(`Cartão "${card.name}" excluído.`);
      void refresh();
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : 'Não foi possível excluir.', { tone: 'error' });
    }
  };

  return (
    <section className="card overflow-hidden" aria-labelledby={`card-${card.id}`}>
      <header className="relative border-b border-rule p-5 md:p-6">
        <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: paint(card.color) }} aria-hidden="true" />
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1">
            <h2 id={`card-${card.id}`} className="text-lg font-semibold">
              {card.name}
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Fecha dia {card.closingDay} · vence dia {card.dueDay}
            </p>
          </div>
          <dl className="flex gap-6 text-right">
            <div>
              <dt className="eyebrow">A pagar</dt>
              <dd className="mt-1 font-mono text-[15px]">{formatPlain(card.owedCents)}</dd>
            </div>
            <div>
              <dt className="eyebrow">Parcelas futuras</dt>
              <dd className="mt-1 font-mono text-[15px] text-ink-2">{formatPlain(card.futureCents)}</dd>
            </div>
            {card.limitCents ? (
              <div>
                <dt className="eyebrow">Limite livre</dt>
                <dd className={`mt-1 font-mono text-[15px] ${(card.availableLimitCents ?? 0) < 0 ? 'text-out' : ''}`}>
                  {formatPlain(card.availableLimitCents ?? 0)}
                </dd>
              </div>
            ) : null}
          </dl>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-expanded={editing}
            className="rounded-lg border border-rule px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-ink-3 hover:text-ink"
          >
            {editing ? 'Fechar' : 'Editar'}
          </button>
        </div>
        {card.limitCents ? (
          <div className="mt-4" title={`${formatBRL(used)} de ${formatBRL(card.limitCents)} comprometidos (inclui parcelas futuras)`}>
            <div className="h-1.5 rounded-full bg-rule-2">
              <div className={`h-full rounded-full ${used > card.limitCents ? 'bg-out' : 'bg-ink'}`} style={{ width: `${ratio * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] text-ink-3">
              {Math.round((used / card.limitCents) * 100)}% do limite comprometido, contando parcelas futuras
            </p>
          </div>
        ) : null}
        {editing ? (
          <div className="mt-5 border-t border-rule-2 pt-5">
            <CardForm
              initial={card}
              submitLabel="Salvar"
              onSubmit={save}
              note="Mudar fechamento ou vencimento recalcula as faturas ainda não pagas. Faturas pagas ficam como foram cobradas."
            />
            <div className="mt-4 flex justify-end">
              {card.transactionCount === 0 ? (
                <button type="button" onClick={() => void remove()} className="rounded-lg px-3 py-1.5 text-sm text-out hover:bg-out-soft">
                  Excluir cartão
                </button>
              ) : (
                <p className="text-xs text-ink-3">
                  Tem {card.transactionCount} lançamento(s): para excluir, mova-os para outro meio de pagamento.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <div className="px-5 md:px-6">
        <ul>
          {main.map((s) => (
            <StatementRow key={s.statement} card={card} s={s} onPay={onPay} />
          ))}
        </ul>

        {future.length > 0 || paid.length > 0 ? (
          <div className="border-t border-rule-2 py-3">
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              {showAll ? 'Esconder' : 'Mostrar'}{' '}
              {future.length > 0 ? `${future.length} fatura(s) futura(s) · ${formatBRL(futureTotal)} em parcelas` : ''}
              {future.length > 0 && paid.length > 0 ? ' e ' : ''}
              {paid.length > 0 ? `${paid.length} paga(s)` : ''}
            </button>
            {showAll ? (
              <ul className="mt-2">
                {[...future, ...paid].map((s) => (
                  <StatementRow key={s.statement} card={card} s={s} onPay={onPay} />
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
