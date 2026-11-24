'use client';

import { memo, useMemo } from 'react';
import { isPendingDelete } from '@/hooks/use-ledger';
import { dayHeader, monthShort, relativeDay } from '@/lib/dates';
import { formatPlain, formatSigned } from '@/lib/money';
import { normalize } from '@/lib/text';
import { methodLabel } from '@/lib/transaction-form';
import type { Card, CardPayment, Category, Transaction } from '@/lib/types';
import { paint } from '@/lib/palette';

interface TapeProps {
  transactions: Transaction[];
  payments: CardPayment[];
  byId: Map<string, Category>;
  cardsById: Map<string, Card>;
  today: string;
  filter: string;
  /** Mensagem da fita vazia sem busca de texto (ex.: filtro de despesas sem resultado). */
  emptyText?: string;
  highlightId: string | null;
  onOpen: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

interface Day {
  date: string;
  items: Transaction[];
  payments: CardPayment[];
  netCents: number;
}

/** Selo pequeno do cartão: retângulo na cor do cartão + nome (cor nunca sozinha). */
export function CardChip({ card }: { card: Card | undefined }) {
  if (!card) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-rule bg-paper/60 px-1.5 py-px text-[11px] font-medium text-ink-2">
      <span className="h-1.5 w-2.5 rounded-[2px]" style={{ background: paint(card.color) }} />
      {card.name}
    </span>
  );
}

const Row = memo(function Row({
  tx,
  category,
  card,
  highlighted,
  onOpen,
  onDelete,
}: {
  tx: Transaction;
  category: Category | undefined;
  card: Card | undefined;
  highlighted: boolean;
  onOpen: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}) {
  const expense = tx.kind === 'EXPENSE';
  const method = methodLabel(tx);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(tx)}
        onKeyDown={(e) => {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            onDelete(tx);
          }
        }}
        disabled={tx.pending}
        // O nome acessível é o próprio texto visível (WCAG 2.5.3, "rótulo no nome"):
        // quem usa comando de voz fala o que vê. As instruções vão na descrição.
        aria-describedby="tape-hint"
        className={`group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-rule-2/70 focus-visible:bg-rule-2/70 md:grid-cols-[8.5rem_minmax(0,1fr)_auto] md:px-3 ${
          highlighted ? 'animate-flash' : ''
        } ${tx.pending ? 'opacity-55' : ''}`}
      >
        <span className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-ink-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: paint(category?.color) }} />
          <span className="hidden truncate md:inline">{category?.name ?? '—'}</span>
        </span>
        {/* Celular: descrição na 1ª linha, categoria e cartão na 2ª. Desktop: tudo numa linha com pontilhado. */}
        <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[15px] text-ink">{tx.description}</span>
            {tx.installmentIndex ? (
              <span className="shrink-0 font-mono text-[11px] text-ink-3">
                {tx.installmentIndex}/{tx.installmentCount}
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-ink-3 md:mt-0 md:contents">
            <span className="truncate md:hidden">{category?.name}</span>
            <CardChip card={card} />
            {method ? (
              <span className="inline-flex shrink-0 items-center rounded-[5px] border border-rule px-1.5 py-px text-[11px] font-medium text-ink-2">
                {method}
              </span>
            ) : null}
          </span>
          <span className="leader hidden md:block" aria-hidden="true" />
        </span>
        <span className={`font-mono text-[15px] tabular-nums ${expense ? 'text-ink' : 'text-in'}`}>
          {tx.pending ? <span className="mr-2 text-[11px] text-ink-3">salvando</span> : null}
          {formatSigned(tx.amountCents, tx.kind)}
          <span className="sr-only">{expense ? ', despesa' : ', receita'}</span>
        </span>
        {/* Observação: 2ª linha discreta, sob a descrição (o texto inteiro fica no editor). */}
        {tx.note ? (
          <span className="col-start-2 mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[12.5px] text-ink-2">
            <span aria-hidden="true" className="shrink-0 text-ink-3">↳</span>
            <span className="sr-only">Observação: </span>
            <span className="truncate">{tx.note}</span>
          </span>
        ) : null}
      </button>
    </li>
  );
});

function PaymentRow({ payment, card }: { payment: CardPayment; card: Card | undefined }) {
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 px-2 py-2 md:grid-cols-[8.5rem_minmax(0,1fr)_auto] md:px-3"
      aria-label={`Pagamento da fatura ${card?.name ?? ''} de ${formatPlain(payment.amountCents)} reais. Transferência da conta para o cartão, não é despesa.`}
    >
      <span className="flex items-center gap-2 text-[12px] font-medium text-ink-3">
        <span aria-hidden="true">⇄</span>
        <span className="hidden md:inline">Fatura</span>
      </span>
      <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2">
        <span className="truncate text-[15px] text-ink-2">
          Fatura {card?.name ?? 'cartão'} de {monthShort(payment.statement)} paga
        </span>
        <span className="truncate text-[12px] text-ink-3">transferência · não é despesa</span>
        <span className="leader hidden md:block" aria-hidden="true" />
      </span>
      <span className="font-mono text-[15px] text-ink-3 tabular-nums">{formatPlain(payment.amountCents)}</span>
    </li>
  );
}

export function Tape({ transactions, payments, byId, cardsById, today, filter, emptyText, highlightId, onOpen, onDelete }: TapeProps) {
  const days = useMemo<Day[]>(() => {
    const q = normalize(filter);
    const visible = transactions.filter((t) => {
      if (isPendingDelete(t)) return false;
      if (!q) return true;
      const cat = byId.get(t.categoryId)?.name ?? '';
      const card = t.cardId ? (cardsById.get(t.cardId)?.name ?? '') : '';
      // Filtra também pela forma (pix, boleto…) e pela observação.
      return normalize(`${t.description} ${cat} ${card} ${methodLabel(t) ?? ''} ${t.note ?? ''}`).includes(q);
    });
    const visiblePayments = payments.filter((p) => {
      if (!q) return true;
      return normalize(`fatura ${cardsById.get(p.cardId)?.name ?? ''} paga`).includes(q);
    });

    const map = new Map<string, Day>();
    const dayOf = (date: string) => map.get(date) ?? { date, items: [], payments: [], netCents: 0 };
    for (const t of visible) {
      const day = dayOf(t.date);
      day.items.push(t);
      // Total do dia = receitas − despesas (por competência). Pagamento de fatura não entra.
      day.netCents += t.kind === 'EXPENSE' ? -t.amountCents : t.amountCents;
      map.set(t.date, day);
    }
    for (const p of visiblePayments) {
      const day = dayOf(p.date);
      day.payments.push(p);
      map.set(p.date, day);
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, payments, byId, cardsById, filter]);

  if (days.length === 0) {
    return (
      <p className="px-3 py-14 text-center text-sm text-ink-3">
        {filter ? 'Nada encontrado com esse filtro.' : (emptyText ?? 'Nada anotado neste mês ainda. Escreva o primeiro gasto no campo acima.')}
      </p>
    );
  }

  return (
    <>
    <p id="tape-hint" className="sr-only">
      Enter para editar, Delete para apagar.
    </p>
    <ol className="space-y-5">
      {days.map((day) => {
        const relative = relativeDay(day.date, today);
        const showRelative = ['hoje', 'ontem', 'anteontem'].includes(relative);
        const future = day.date > today;
        return (
          // Programado: borda tracejada + rótulo, sem esmaecer o texto — opacidade
          // derrubava o contraste para 2,4–4,3:1 (abaixo do mínimo WCAG de 4,5:1).
          <li key={day.date} className={future ? 'rounded-lg border-l-2 border-dashed border-ink-3/60 bg-rule-2/40 pl-1' : undefined}>
            <div className="flex items-baseline gap-3 border-b border-rule px-2 pb-1.5 md:px-3">
              <h3 className="font-mono text-[12px] font-semibold tracking-[0.12em] text-ink uppercase">{dayHeader(day.date)}</h3>
              {showRelative ? <span className="text-[12px] text-ink-3">{relative}</span> : null}
              {future ? (
                <span className="rounded-full border border-rule px-2 py-px text-[11px] font-medium text-ink-2">programado</span>
              ) : null}
              {day.items.length > 0 ? (
                <span className={`ml-auto font-mono text-[12px] tabular-nums ${day.netCents < 0 ? 'text-ink-2' : 'text-in'}`}>
                  {day.netCents < 0 ? '−' : '+'} {formatPlain(Math.abs(day.netCents))}
                </span>
              ) : null}
            </div>
            <ul className="mt-1">
              {day.items.map((tx) => (
                <Row
                  key={tx.id}
                  tx={tx}
                  category={byId.get(tx.categoryId)}
                  card={tx.cardId ? cardsById.get(tx.cardId) : undefined}
                  highlighted={tx.id === highlightId}
                  onOpen={onOpen}
                  onDelete={onDelete}
                />
              ))}
              {day.payments.map((p) => (
                <PaymentRow key={p.id} payment={p} card={cardsById.get(p.cardId)} />
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
    </>
  );
}
