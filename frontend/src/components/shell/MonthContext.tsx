'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { addMonths, todayLocal } from '@/lib/dates';

interface MonthState {
  month: string;
  today: string;
  isCurrent: boolean;
  setMonth: (month: string) => void;
  shift: (delta: number) => void;
  goToday: () => void;
}

const Ctx = createContext<MonthState | null>(null);
const STORAGE_KEY = 'nodus:month';

export function MonthProvider({ children }: { children: React.ReactNode }) {
  const [today, setToday] = useState(todayLocal);
  const [month, setMonthState] = useState(() => today.slice(0, 7));

  // Restaura o mês da aba (sobrevive a F5, some ao fechar a aba). Em try/catch:
  // storage pode estar bloqueado (aba anônima, política do navegador).
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved && /^\d{4}-\d{2}$/.test(saved)) setMonthState(saved);
    } catch {
      /* sem storage: fica no mês atual */
    }
  }, []);

  // Virou a meia-noite com o app aberto? Atualiza o "hoje".
  useEffect(() => {
    const tick = setInterval(() => setToday((prev) => (prev === todayLocal() ? prev : todayLocal())), 60_000);
    return () => clearInterval(tick);
  }, []);

  const setMonth = useCallback((next: string) => {
    setMonthState(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignora */
    }
  }, []);

  const value = useMemo<MonthState>(
    () => ({
      month,
      today,
      isCurrent: month === today.slice(0, 7),
      setMonth,
      shift: (delta) => setMonth(addMonths(month, delta)),
      goToday: () => setMonth(today.slice(0, 7)),
    }),
    [month, today, setMonth],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMonth(): MonthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMonth precisa de <MonthProvider>.');
  return ctx;
}
