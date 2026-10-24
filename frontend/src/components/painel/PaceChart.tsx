'use client';

import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBRL, formatCompact, formatPlain, formatShortBRL } from '@/lib/money';
import { INK, INK_3, RULE } from '@/lib/palette';
import type { Overview } from '@/lib/types';
import { ChartCard, LegendKey, TooltipBox } from './ChartCard';

const PREV = '#9AA6A1';

const axisTick = { fill: INK_3, fontSize: 11 };

/**
 * Ritmo de gasto: curvas ACUMULADAS do mês. Responde "estou gastando mais
 * rápido que o mês passado?" melhor que barras diárias, porque o acumulado
 * absorve o ruído de um dia caro isolado.
 *
 * Sem linha de "soma dos orçamentos" de propósito: ela compararia o gasto
 * TOTAL (com aluguel, que não tem orçamento) com a soma só das categorias
 * orçadas — pareceria sempre estourado. Orçamento vive em "Onde foi o dinheiro".
 */
export function PaceChart({ overview }: { overview: Overview }) {
  const data = overview.pace;
  const hasProjection = data.some((d) => d.projectedCents !== null);
  const last = data.filter((d) => d.currentCents !== null).at(-1);

  return (
    <ChartCard
      title="Ritmo de gasto"
      subtitle="Saída acumulada dia a dia"
      legend={
        <>
          <LegendKey color={INK} label="este mês" />
          <LegendKey color={PREV} label="mês passado" />
          {hasProjection ? <LegendKey color={INK} label="projeção" variant="dash" /> : null}
        </>
      }
      table={{
        columns: ['Dia', 'Este mês', 'Mês passado', 'Projeção'],
        numeric: [1, 2, 3],
        rows: data.map((d) => [
          d.day,
          d.currentCents !== null ? formatPlain(d.currentCents) : '—',
          d.previousCents !== null ? formatPlain(d.previousCents) : '—',
          d.projectedCents !== null ? formatPlain(d.projectedCents) : '—',
        ]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <ComposedChart data={data} margin={{ top: 12, right: 64, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={RULE} strokeOpacity={0.7} />
            <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={{ stroke: RULE }} interval={4} />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(v: number) => formatCompact(v)}
            />
            <Tooltip
              cursor={{ stroke: INK_3, strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as Overview['pace'][number];
                const rows = [
                  d.currentCents !== null ? { label: 'Este mês', value: formatBRL(d.currentCents), color: INK } : null,
                  d.previousCents !== null ? { label: 'Mês passado', value: formatBRL(d.previousCents), color: PREV } : null,
                  d.projectedCents !== null && d.currentCents === null
                    ? { label: 'Projeção', value: formatBRL(d.projectedCents), color: INK }
                    : null,
                ].filter((r): r is NonNullable<typeof r> => r !== null);
                return <TooltipBox title={`Dia ${label}`} rows={rows} />;
              }}
            />
            {overview.isCurrentMonth ? (
              <ReferenceLine
                x={overview.elapsedDays}
                stroke={INK_3}
                strokeOpacity={0.5}
                label={{ value: 'hoje', position: 'insideTopLeft', fill: INK_3, fontSize: 11 }}
              />
            ) : null}
            <Line dataKey="previousCents" stroke={PREV} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            {hasProjection ? (
              <Line
                dataKey="projectedCents"
                stroke={INK}
                strokeOpacity={0.5}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : null}
            <Line
              dataKey="currentCents"
              stroke={INK}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              connectNulls={false}
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; index?: number }) =>
                last && props.index === last.day - 1 && props.cx !== undefined && props.cy !== undefined ? (
                  <g key="end">
                    <circle cx={props.cx} cy={props.cy} r={4.5} fill={INK} stroke="#F7F8F4" strokeWidth={2} />
                    <text x={props.cx + 9} y={props.cy + 4} fontSize={12} fill={INK} fontFamily="var(--font-plex-mono)">
                      {formatShortBRL(last.currentCents ?? 0)}
                    </text>
                  </g>
                ) : (
                  <g key={`d${props.index}`} />
                )
              }
              activeDot={{ r: 4, fill: INK, stroke: '#F7F8F4', strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
