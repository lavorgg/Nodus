'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { EMPTY_FILTER, isFilterActive, MAX_FILTER_CATEGORIES, parseFilter, type Filter } from '@/lib/filters';
import type { PaidWith } from '@/lib/types';

interface FilterState {
  filter: Filter;
  active: boolean;
  setFilter: (next: Filter) => void;
  toggleCategory: (id: string) => void;
  setPaidWith: (pw: PaidWith | null) => void;
  clear: () => void;
}

const Ctx = createContext<FilterState | null>(null);
const STORAGE_KEY = 'nodus:filtro';

/**
 * Filtro de despesas compartilhado por Painel e Fita. Guardado como o mês:
 * na aba (sobrevive a F5 e à troca Painel ↔ Fita, some ao fechar a aba).
 */
export function FilterProvider({ children }: { children: React.ReactNode }) {
  const [filter, setState] = useState<Filter>(EMPTY_FILTER);

  useEffect(() => {
    try {
      setState(parseFilter(sessionStorage.getItem(STORAGE_KEY)));
    } catch {
      /* sem storage: começa sem filtro */
    }
  }, []);

  const setFilter = useCallback((next: Filter) => {
    setState(next);
    try {
      if (isFilterActive(next)) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignora */
    }
  }, []);

  const value = useMemo<FilterState>(
    () => ({
      filter,
      active: isFilterActive(filter),
      setFilter,
      toggleCategory: (id) => {
        const has = filter.categoryIds.includes(id);
        if (!has && filter.categoryIds.length >= MAX_FILTER_CATEGORIES) return;
        setFilter({ ...filter, categoryIds: has ? filter.categoryIds.filter((c) => c !== id) : [...filter.categoryIds, id] });
      },
      setPaidWith: (pw) => setFilter({ ...filter, paidWith: pw }),
      clear: () => setFilter(EMPTY_FILTER),
    }),
    [filter, setFilter],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFilter(): FilterState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFilter precisa de <FilterProvider>.');
  return ctx;
}
