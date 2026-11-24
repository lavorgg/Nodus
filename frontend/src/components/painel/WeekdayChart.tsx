'use client';

import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { WEEKDAYS_LONG, WEEKDAYS_SHORT } from '@/lib/dates';
import { formatBRL, formatCompact, formatPlain } from '@/lib/money';
import { INK, INK_3, MUTED_MARK, RULE } from '@/lib/palette';
import type { Overview } from '@/lib/types';
import { ChartCard, TooltipBox } from './ChartCard';

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro

/**
 * Média de gasto por dia da semana nos últimos 12 meses. Uma série = uma cor;
 * o dia mais caro ganha ênfase e os demais ficam em cinza (destaque, não arco-íris).
 */
export function WeekdayChart({ overview }: { overview: Overview }) {
  const byDay = new Map(overview.weekdays.map((w) => [w.weekday, w]));
  const data = ORDER.map((wd) => ({ weekday: wd, label: WEEKDAYS_SHORT[wd], avgCents: byDay.get(wd)?.avgCents ?? 0 }));
  const max = Math.max(...data.map((d) => d.avgCents));

  return (
    <ChartCard
      title="Dias da semana"
      subtitle="Gasto médio por dia · 12 meses"
      table={{
        columns: ['Dia', 'Média'],
        numeric: [1],
        rows: data.map((d) => [WEEKDAYS_LONG[d.weekday]!, formatPlain(d.avgCents)]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <BarChart data={data} margin={{ top: 22, right: 4, bottom: 0, left: 4 }} barCategoryGap="30%">
            <XAxis dataKey="label" tick={{ fill: INK_3, fontSize: 11 }} tickLine={false} axisLine={{ stroke: RULE }} />
            <Tooltip
              cursor={{ fill: INK, fillOpacity: 0.04 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as (typeof data)[number];
                return <TooltipBox title={WEEKDAYS_LONG[d.weekday]!} rows={[{ label: 'Média', value: formatBRL(d.avgCents) }]} />;
              }}
            />
            <Bar dataKey="avgCents" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.weekday} fill={d.avgCents === max ? INK : MUTED_MARK} />
              ))}
              <LabelList
                dataKey="avgCents"
                content={(props) => {
                  const { x, y, width, value } = props as { x?: number; y?: number; width?: number; value?: number };
                  if (value !== max || x === undefined || y === undefined || width === undefined) return null;
                  return (
                    <text x={x + width / 2} y={y - 7} textAnchor="middle" fontSize={11} fill={INK} fontFamily="var(--font-plex-mono)">
                      {formatCompact(value)}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
