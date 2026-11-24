'use client';

import { useMemo, useState } from 'react';
import { useMonth } from '@/components/shell/MonthContext';
import { addDays, formatDateBR, monthShort, WEEKDAYS_LONG, weekdayOf } from '@/lib/dates';
import { formatBRL, formatPlain } from '@/lib/money';
import { HEAT, INK_3 } from '@/lib/palette';
import type { Overview } from '@/lib/types';
import { ChartCard } from './ChartCard';

const CELL = 12;
const GAP = 3;
const STEP = CELL + GAP;
const TOP = 18;
const LEFT = 26;

/**
 * Calendário de 12 meses (despesa por dia). Escala por QUANTIS dos dias com
 * gasto, não linear: com aluguel de R$ 2.000 num dia e cafés de R$ 8 nos
 * outros, uma escala linear pintaria o ano inteiro do tom mais claro.
 */
export function CalendarHeatmap({
  overview,
  title = 'Calendário de gastos',
  subtitle = 'Últimos 12 meses · clique num dia para abrir o mês',
}: {
  /** Só o calendário e o "hoje": o Painel filtrado passa o calendário do grupo. */
  overview: Pick<Overview, 'heatmap' | 'today'>;
  title?: string;
  subtitle?: string;
}) {
  const { setMonth, month } = useMonth();
  const { start, days } = overview.heatmap;
  // Dias que ainda não aconteceram não são "dias sem gasto": nem são desenhados.
  const end = overview.heatmap.end < overview.today ? overview.heatmap.end : overview.today;
  const [hover, setHover] = useState<{ date: string; x: number; y: number } | null>(null);

  const model = useMemo(() => {
    // Começa no domingo da semana do primeiro dia.
    const first = addDays(start, -weekdayOf(start));
    const cells: { date: string; col: number; row: number; value: number; inRange: boolean }[] = [];
    const monthMarks: { col: number; label: string }[] = [];
    let col = 0;
    for (let d = first; d <= end; d = addDays(d, 1)) {
      const row = weekdayOf(d);
      if (row === 0 && d !== first) col += 1;
      const inRange = d >= start && d <= end;
      cells.push({ date: d, col, row, value: days[d] ?? 0, inRange });
      if (inRange && d.endsWith('-01')) monthMarks.push({ col, label: monthShort(d.slice(0, 7)) });
    }

    const values = Object.values(days).filter((v) => v > 0).sort((a, b) => a - b);
    const q = (p: number) => values[Math.min(values.length - 1, Math.floor(p * values.length))] ?? 0;
    const thresholds = [q(0.2), q(0.4), q(0.6), q(0.8)];
    const level = (v: number) => (v <= 0 ? 0 : 1 + thresholds.filter((t) => v > t).length);

    return { cells, monthMarks, cols: col + 1, level, thresholds };
  }, [start, end, days]);

  const width = LEFT + model.cols * STEP;
  const height = TOP + 7 * STEP;
  const hovered = hover ? (days[hover.date] ?? 0) : 0;

  const toPct = (v: number, total: number) => `${(v / total) * 100}%`;
  const top10 = Object.entries(days)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      table={{
        columns: ['Dia', 'Despesa'],
        numeric: [1],
        rows: top10.map(([d, v]) => [formatDateBR(d), formatPlain(v)]),
      }}
      legend={
        <span className="inline-flex items-center gap-1.5">
          menos
          {HEAT.map((c) => (
            <span key={c} className="h-3 w-3 rounded-[3px]" style={{ background: c }} />
          ))}
          mais
          <span className="ml-3 text-ink-3">(cada tom = 20% dos dias com gasto)</span>
        </span>
      }
    >
      {/* Rola na horizontal no celular: focável para quem navega por teclado. */}
      <div className="relative -mx-1 overflow-x-auto px-1 pb-1" tabIndex={0} role="region" aria-label="Mapa de calor (role para os lados)">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full min-w-[680px]"
          role="img" aria-label="Mapa de calor das despesas diárias dos últimos 12 meses">
          {model.monthMarks.map((m) => (
            <text key={m.label + m.col} x={LEFT + m.col * STEP} y={11} fontSize={9} fill={INK_3}>
              {m.label}
            </text>
          ))}
          {[1, 3, 5].map((r) => (
            <text key={r} x={0} y={TOP + r * STEP + CELL - 2} fontSize={8.5} fill={INK_3}>
              {WEEKDAYS_LONG[r]!.slice(0, 3)}
            </text>
          ))}
          {model.cells.map((c) =>
            c.inRange ? (
              <rect
                key={c.date}
                x={LEFT + c.col * STEP}
                y={TOP + c.row * STEP}
                width={CELL}
                height={CELL}
                rx={3}
                fill={HEAT[model.level(c.value)]}
                stroke={c.date.slice(0, 7) === month ? '#142028' : 'none'}
                strokeOpacity={0.35}
                strokeWidth={c.date.slice(0, 7) === month ? 1 : 0}
                className="cursor-pointer"
                onMouseEnter={() => setHover({ date: c.date, x: LEFT + c.col * STEP, y: TOP + c.row * STEP })}
                onMouseLeave={() => setHover(null)}
                onClick={() => setMonth(c.date.slice(0, 7))}
              >
                <title>{`${formatDateBR(c.date)}: ${c.value ? formatBRL(c.value) : 'sem gasto'}`}</title>
              </rect>
            ) : null,
          )}
        </svg>
        {hover ? (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-paper shadow-lg"
            style={{ left: toPct(hover.x + CELL / 2, width), top: toPct(hover.y - 4, height) }}
          >
            {WEEKDAYS_LONG[weekdayOf(hover.date)]}, {formatDateBR(hover.date)} ·{' '}
            <span className="font-mono">{hovered ? formatBRL(hovered) : 'sem gasto'}</span>
          </div>
        ) : null}
      </div>
    </ChartCard>
  );
}
