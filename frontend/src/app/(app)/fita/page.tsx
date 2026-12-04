'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FilterBar } from '@/components/filters/FilterBar';
import { FitaAside, MobileSummary } from '@/components/fita/FitaAside';
import { QuickEntry } from '@/components/fita/QuickEntry';
import { Tape } from '@/components/fita/Tape';
import { TransactionSheet, type SheetTarget } from '@/components/fita/TransactionSheet';
import { LoanDialog, type LoanTarget } from '@/components/loans/LoanDialog';
import { useFilter } from '@/components/shell/FilterContext';
import { useToast } from '@/components/shell/Toaster';
import { useMonth } from '@/components/shell/MonthContext';
import { useCards, useCategories, useLoans, useMonthTransactions, useRefreshLedger } from '@/hooks/use-data';
import { useHotkeys } from '@/hooks/use-hotkeys';
import { useLedger } from '@/hooks/use-ledger';
import { api, ApiError } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { fitaGroups, matchesFilter } from '@/lib/filters';
import { canBecomeLoan, loanMovesInMonth } from '@/lib/loans';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Draft } from '@/lib/transaction-form';
import type { Loan, Transaction } from '@/lib/types';
import { paint } from '@/lib/palette';

export default function FitaPage() {
  const { month, today } = useMonth();
  const { transactions, payments, error, isLoading } = useMonthTransactions(month);
  const { categories, byId } = useCategories();
  const { cards, byId: cardsById } = useCards();
  const { remove } = useLedger();
  const { loans } = useLoans();
  const refresh = useRefreshLedger();
  const toast = useToast();
  const [loanTarget, setLoanTarget] = useState<LoanTarget>(null);

  const [text, setText] = useState('');
  const { filter, active } = useFilter();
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
  const onOpenLoan = useCallback((loanId: string) => setLoanTarget({ mode: 'manage', loanId }), []);
  const onNewLoan = useCallback(() => setLoanTarget({ mode: 'create' }), []);
  // "Foi empréstimo": a despesa já lançada vira "a receber" (o saldo não muda).
  const onMakeLoan = useCallback(
    async (tx: Transaction) => {
      try {
        const { loan } = await api<{ loan: Loan }>(`/loans/from-transaction/${tx.id}`, { method: 'POST' });
        await refresh();
        setSheet(null);
        toast.show(`${formatBRL(loan.amountCents)} para ${loan.person} agora é a receber: saiu das despesas e do Disponível.`);
        setLoanTarget({ mode: 'manage', loanId: loan.id });
      } catch (err) {
        toast.show(err instanceof ApiError ? err.message : 'Não foi possível converter em empréstimo.', { tone: 'error' });
      }
    },
    [refresh, toast],
  );
  const loanMoves = useMemo(() => loanMovesInMonth(loans, month), [loans, month]);
  const onDelete = useCallback((tx: Transaction) => remove(tx), [remove]);
  const openForm = useCallback((draft: Partial<Draft> = {}) => setSheet({ mode: 'create', draft }), []);
  const onFormCreated = useCallback((id: string) => {
    setHighlightId(id);
    setFormSaved((n) => n + 1);
  }, []);

  useHotkeys({
    // Com uma folha ou a ajuda aberta o useHotkeys já ignora a tecla (perderia a edição).
    n: () => openForm(),
  });

  const list = useMemo(() => transactions ?? [], [transactions]);
  // Filtro de despesas (o mesmo do Painel): receitas e pagamentos de fatura saem da fita.
  const visible = useMemo(() => (active ? list.filter((t) => matchesFilter(t, filter)) : list), [active, list, filter]);
  const groups = active ? fitaGroups(list, filter, today, byId, cards) : [];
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
        <FilterBar context="fita" />

        <section className="card p-3 md:p-5" aria-labelledby="tape-title">
          <div className="mb-4 flex flex-wrap items-center gap-3 px-2 md:px-3">
            <h2 id="tape-title" className="text-base font-semibold capitalize">
              {monthLabel(month)}
            </h2>
            {active ? (
              // Lado a lado: um total por categoria do filtro, nunca a soma delas.
              <ul className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[12px] text-ink-3" aria-label="Totais do filtro">
                {groups.map((g) => (
                  <li key={g.key} className="inline-flex items-center gap-1.5">
                    {g.key !== 'all' ? <span className="h-2 w-2 rounded-full" style={{ background: paint(g.color) }} aria-hidden="true" /> : null}
                    <span className="font-sans text-ink-2">{g.name}</span> − {formatPlain(g.totalCents)}
                    {g.scheduledCents > 0 ? <span> · {formatPlain(g.scheduledCents)} programado</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="font-mono text-[12px] text-ink-3">
                <span className="text-in">+ {formatPlain(income)}</span> · − {formatPlain(expense)}
                {scheduled > 0 ? <span> · {formatPlain(scheduled)} programado</span> : null}
              </span>
            )}
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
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
                transactions={visible}
                payments={active ? [] : payments}
                loanMoves={active ? [] : loanMoves}
                onOpenLoan={onOpenLoan}
                byId={byId}
                cardsById={cardsById}
                today={today}
                filter={text}
                emptyText={active ? 'Nenhuma despesa com esse filtro neste mês.' : undefined}
                highlightId={highlightId}
                onOpen={onOpen}
                onDelete={onDelete}
              />
            </div>
          )}
        </section>
      </div>

      <FitaAside onOpenLoan={onOpenLoan} onNewLoan={onNewLoan} />

      <TransactionSheet
        target={sheet}
        categories={categories}
        cards={cards}
        onClose={() => setSheet(null)}
        onCreated={onFormCreated}
        onMakeLoan={sheet?.mode === 'edit' && canBecomeLoan(sheet.tx, loans, sheet.tx.id) ? onMakeLoan : undefined}
      />

      <LoanDialog target={loanTarget} onClose={() => setLoanTarget(null)} />
    </div>
  );
}
