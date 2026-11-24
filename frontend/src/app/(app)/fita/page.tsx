'use client';

import { useCallback, useEffect, useState } from 'react';
import { FitaAside, MobileSummary } from '@/components/fita/FitaAside';
import { QuickEntry } from '@/components/fita/QuickEntry';
import { Tape } from '@/components/fita/Tape';
import { TransactionSheet, type SheetTarget } from '@/components/fita/TransactionSheet';
import { useMonth } from '@/components/shell/MonthContext';
import { useCards, useCategories, useMonthTransactions } from '@/hooks/use-data';
import { useHotkeys } from '@/hooks/use-hotkeys';
import { useLedger } from '@/hooks/use-ledger';
import { monthLabel } from '@/lib/dates';
import { formatPlain } from '@/lib/money';
import type { Draft } from '@/lib/transaction-form';
import type { Transaction } from '@/lib/types';

export default function FitaPage() {
  const { month, today } = useMonth();
  const { transactions, payments, error, isLoading } = useMonthTransactions(month);
  const { categories, byId } = useCategories();
  const { cards, byId: cardsById } = useCards();
  const { remove } = useLedger();

  const [filter, setFilter] = useState('');
  const [sheet, setSheet] = useState<SheetTarget>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // Sobe quando um lançamento criado pelo formulário salva (limpa o texto levado do campo rápido).
  const [formSaved, setFormSaved] = useState(0);

  useEffect(() => {
    document.title = 'Fita · Nodus';
  }, []);

  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => setHighlightId(null), 1600);
    return () => clearTimeout(t);
  }, [highlightId]);

  const onOpen = useCallback((tx: Transaction) => setSheet({ mode: 'edit', tx }), []);
  const onDelete = useCallback((tx: Transaction) => remove(tx), [remove]);
  const openForm = useCallback((draft: Partial<Draft> = {}) => setSheet({ mode: 'create', draft }), []);
  const onFormCreated = useCallback((id: string) => {
    setHighlightId(id);
    setFormSaved((n) => n + 1);
  }, []);

  useHotkeys({
    // Com uma folha ou a ajuda aberta, "n" não troca o que está na tela (perderia a edição).
    n: () => {
      if (!document.querySelector('dialog[open]')) openForm();
    },
  });

  const list = transactions ?? [];
  const stale = transactions !== undefined && list.length > 0 && list[0]!.date.slice(0, 7) !== month;
  // Totais "até hoje"; o que tem data futura (parcelas) aparece à parte como programado.
  const sum = (kind: 'INCOME' | 'EXPENSE', future: boolean) =>
    list.filter((t) => t.kind === kind && t.date > today === future).reduce((a, t) => a + t.amountCents, 0);
  const income = sum('INCOME', false);
  const expense = sum('EXPENSE', false);
  const scheduled = sum('EXPENSE', true);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
      <h1 className="sr-only">Fita de {monthLabel(month)}</h1>
      <div className="min-w-0 space-y-6">
        <QuickEntry onCreated={setHighlightId} onOpenForm={openForm} clearSignal={formSaved} />
        <MobileSummary />

        <section className="card p-3 md:p-5" aria-labelledby="tape-title">
          <div className="mb-4 flex flex-wrap items-center gap-3 px-2 md:px-3">
            <h2 id="tape-title" className="text-base font-semibold capitalize">
              {monthLabel(month)}
            </h2>
            <span className="font-mono text-[12px] text-ink-3">
              <span className="text-in">+ {formatPlain(income)}</span> · − {formatPlain(expense)}
              {scheduled > 0 ? <span> · {formatPlain(scheduled)} programado</span> : null}
            </span>
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar a fita…"
              aria-label="Filtrar lançamentos por descrição, categoria, cartão, forma de pagamento ou observação"
              className="ml-auto h-9 w-full rounded-lg border border-rule bg-paper/50 px-3 text-sm outline-none focus:border-accent sm:w-56"
            />
          </div>

          {error ? (
            <p role="alert" className="px-3 py-10 text-center text-sm text-out">
              {error.message ?? 'Não foi possível carregar a fita.'}
            </p>
          ) : isLoading && !transactions ? (
            <div className="space-y-3 px-3 py-4" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-6 animate-pulse rounded bg-rule-2" style={{ width: `${90 - i * 7}%` }} />
              ))}
            </div>
          ) : (
            <div className={`transition-opacity ${stale ? 'opacity-50' : ''}`}>
              <Tape
                transactions={list}
                payments={payments}
                byId={byId}
                cardsById={cardsById}
                today={today}
                filter={filter}
                highlightId={highlightId}
                onOpen={onOpen}
                onDelete={onDelete}
              />
            </div>
          )}
        </section>
      </div>

      <FitaAside />

      <TransactionSheet
        target={sheet}
        categories={categories}
        cards={cards}
        onClose={() => setSheet(null)}
        onCreated={onFormCreated}
      />
    </div>
  );
}
