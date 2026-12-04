'use client';

import { useMonth } from '@/components/shell/MonthContext';
import { budgetStatus } from '@/components/fita/FitaAside';
import { canJudgeBudgetPace } from '@/lib/pace';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Overview } from '@/lib/types';
import { ChartCard, LegendKey } from './ChartCard';
import { INK, paint } from '@/lib/palette';

/**
 * "Onde foi o dinheiro": barras horizontais por categoria, com o orçamento
 * marcado como um traço vertical sobre a barra. Barras horizontais porque
 * nomes de categoria são longos — rótulo legível vence economia de espaço.
 */
export function CategoryBars({ overview }: { overview: Overview }) {
  const { isCurrent } = useMonth();
  const rows = overview.categories.filter((c) => c.kind === 'EXPENSE');
  const scaleMax = Math.max(1, ...rows.map((r) => Math.max(r.totalCents + r.scheduledCents, r.budgetCents ?? 0)));
  const expected = isCurrent ? overview.elapsedDays / overview.daysInMonth : null;

  return (
    <ChartCard
      title="Onde foi o dinheiro"
      subtitle="Saídas por categoria e seus orçamentos"
      legend={
        <>
          <LegendKey color={INK} label="gasto até hoje" variant="bar" />
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{ background: 'repeating-linear-gradient(135deg, var(--color-ink-2) 0 2px, transparent 2px 5px)' }}
            />
            programado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-[2px] bg-ink-2" /> orçamento
          </span>
        </>
      }
      table={{
        columns: ['Categoria', 'Gasto até hoje', 'Programado', 'Orçamento', '% das saídas'],
        numeric: [1, 2, 3, 4],
        rows: rows.map((r) => [
          r.name,
          formatPlain(r.totalCents),
          r.scheduledCents ? formatPlain(r.scheduledCents) : '—',
          r.budgetCents ? formatPlain(r.budgetCents) : '—',
          `${Math.round(r.share * 100)}%`,
        ]),
      }}
    >
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-3">Sem despesas neste mês.</p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r) => {
            const st = r.budgetCents ? budgetStatus(r.totalCents, r.budgetCents, expected, r.scheduledCents, canJudgeBudgetPace(overview, r.count)) : null;
            return (
              <li key={r.id}>
                <div className="mb-1.5 flex items-baseline gap-2 text-[13px]">
                  <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: paint(r.color) }} />
                  <span className="truncate font-medium">{r.name}</span>
                  {st?.label ? <span className={`shrink-0 text-[11px] font-semibold ${st.tone}`}>· {st.label}</span> : null}
                  <span className="ml-auto shrink-0 font-mono text-ink">{formatPlain(r.totalCents)}</span>
                  <span className="w-9 shrink-0 text-right font-mono text-[11px] text-ink-3">{Math.round(r.share * 100)}%</span>
                </div>
                <div className="relative flex h-2 rounded-full bg-rule-2" title={r.budgetCents ? `Orçamento: ${formatBRL(r.budgetCents)}` : undefined}>
                  <div
                    className={`h-full rounded-full ${st && st.ratio > 1 ? 'bg-out' : 'bg-ink'}`}
                    style={{ width: `${(r.totalCents / scaleMax) * 100}%` }}
                  />
                  {r.scheduledCents > 0 ? (
                    <div
                      className="h-full rounded-r-full"
                      title={`${formatBRL(r.scheduledCents)} programado para este mês`}
                      style={{
                        width: `${(r.scheduledCents / scaleMax) * 100}%`,
                        background: 'repeating-linear-gradient(135deg, var(--color-ink-2) 0 2px, transparent 2px 5px)',
                      }}
                    />
                  ) : null}
                  {r.budgetCents ? (
                    <span
                      className="absolute -top-1 h-4 w-[2px] rounded-full bg-ink-2"
                      style={{ left: `calc(${(r.budgetCents / scaleMax) * 100}% - 1px)` }}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </ChartCard>
  );
}
