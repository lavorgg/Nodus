'use client';

import useSWR, { useSWRConfig } from 'swr';
import { useCallback, useMemo } from 'react';
import { useFilter } from '@/components/shell/FilterContext';
import { useMonth } from '@/components/shell/MonthContext';
import { filterQuery } from '@/lib/filters';
import { buildMemoryIndex } from '@/lib/quick-entry';
import type { Card, CardPayment, Category, Loan, MemoryEntry, Overview, Transaction, User } from '@/lib/types';

export const keys = {
  me: '/auth/me',
  categories: '/categories',
  cards: (today: string) => `/cards?today=${today}`,
  memory: '/transactions/memory',
  loans: '/loans',
  month: (month: string) => `/transactions?month=${month}`,
  overview: (month: string, today: string, filter = '') => `/overview?month=${month}&today=${today}${filter}`,
};

export function useMe() {
  const { data, error, isLoading } = useSWR<{ user: User }>(keys.me);
  return { user: data?.user, error, isLoading };
}

export function useCategories() {
  const { data, isLoading } = useSWR<{ categories: Category[] }>(keys.categories);
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  return { categories, byId, isLoading };
}

export function useCards() {
  const { today } = useMonth();
  const { data, isLoading, error } = useSWR<{ cards: Card[] }>(keys.cards(today));
  const cards = useMemo(() => data?.cards ?? [], [data]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  return { cards, byId, isLoading, error };
}

/** Todos os empréstimos (são poucos). Erro = API antiga sem a rota: a tela só esconde o bloco. */
export function useLoans() {
  const { data, error, isLoading } = useSWR<{ loans: Loan[] }>(keys.loans);
  const loans = useMemo(() => data?.loans ?? [], [data]);
  return { loans, error, isLoading, ready: !!data };
}

export function useMemoryIndex() {
  const { data } = useSWR<{ memory: MemoryEntry[] }>(keys.memory);
  return useMemo(() => buildMemoryIndex(data?.memory ?? []), [data]);
}

export function useMonthTransactions(month: string) {
  const { data, error, isLoading } = useSWR<{ transactions: Transaction[]; payments: CardPayment[] }>(keys.month(month));
  return { transactions: data?.transactions, payments: data?.payments ?? [], error, isLoading };
}

/**
 * `filtered`: o Painel pede com o filtro de despesas; o resumo da Fita, sem
 * (ele é do mês inteiro). Cada combinação tem seu cache no SWR.
 */
export function useOverview({ filtered = false }: { filtered?: boolean } = {}) {
  const { month, today } = useMonth();
  const { filter } = useFilter();
  const { data, error, isLoading, isValidating } = useSWR<Overview>(keys.overview(month, today, filtered ? filterQuery(filter) : ''));
  // keepPreviousData (no SWRConfig) mantém o mês anterior na tela durante a
  // troca; `stale` deixa a UI esmaecer em vez de piscar um esqueleto.
  const stale = !!data && data.month !== month;
  return { overview: data, error, isLoading, isValidating, stale };
}

/** Revalida tudo que depende de lançamentos depois de uma escrita. */
export function useRefreshLedger() {
  const { mutate } = useSWRConfig();
  return useCallback(
    () =>
      mutate(
        (key) =>
          typeof key === 'string' &&
          (key.startsWith('/overview') ||
            key.startsWith('/transactions') ||
            key.startsWith('/cards') ||
            key.startsWith('/loans') ||
            key === keys.categories),
      ),
    [mutate],
  );
}
