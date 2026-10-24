'use client';

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useMonth } from '@/components/shell/MonthContext';
import { monthLabel, monthShort } from '@/lib/dates';
import { formatBRL, formatCompact, formatPlain } from '@/lib/money';
import { IN, INK, INK_3, OUT, RULE } from '@/lib/palette';
import type { Overview } from '@/lib/types';
import { ChartCard, LegendKey, TooltipBox } from './ChartCard';

/**
 * 12 meses: entradas e saídas lado a lado, sobra como linha — tudo em reais,
 * num eixo só (sem eixo duplo). O mês aberto fica em destaque; clicar numa
 * barra navega para aquele mês.
 */
export function MonthsChart({ overview }: { overview: Overview }) {
  const { month, setMonth } = useMonth();
  const data = overview.months.map((m) => ({ ...m, label: monthShort(m.month, m.month.endsWith('-01')) }));

  return (
    <ChartCard
      title="Doze meses"
      subtitle="Entradas, saídas e o que sobrou · clique para abrir um mês"
      legend={
        <>
          <LegendKey color={IN} label="entrou" variant="bar" />
          <LegendKey color={OUT} label="saiu" variant="bar" />
          <LegendKey color={INK} label="sobra" />
        </>
      }
      table={{
        columns: ['Mês', 'Entrou', 'Saiu', 'Sobra'],
        numeric: [1, 2, 3],
        rows: overview.months.map((m) => [monthLabel(m.month), formatPlain(m.incomeCents), formatPlain(m.expenseCents), formatPlain(m.netCents)]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barGap={2}
            barCategoryGap="28%"
            onClick={(state) => {
              const index = Number(state?.activeTooltipIndex);
              const target = Number.isInteger(index) ? overview.months[index]?.month : undefined;
              if (target) setMonth(target);
            }}
          >
            <CartesianGrid vertical={false} stroke={RULE} strokeOpacity={0.7} />
            <XAxis dataKey="label" tick={{ fill: INK_3, fontSize: 11 }} tickLine={false} axisLine={{ stroke: RULE }} />
            <YAxis tick={{ fill: INK_3, fontSize: 11 }} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCompact(v)} />
            <Tooltip
              cursor={{ fill: '#142028', fillOpacity: 0.04 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as Overview['months'][number];
                return (
                  <TooltipBox
                    title={monthLabel(d.month)}
                    rows={[
                      { label: 'Entrou', value: formatBRL(d.incomeCents), color: IN },
                      { label: 'Saiu', value: formatBRL(d.expenseCents), color: OUT },
                      { label: d.netCents >= 0 ? 'Sobrou' : 'Faltou', value: formatBRL(Math.abs(d.netCents)), color: INK },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="incomeCents" fill={IN} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} className="cursor-pointer">
              {data.map((d) => (
                <Cell key={d.month} fillOpacity={d.month === month ? 1 : 0.45} />
              ))}
            </Bar>
            <Bar dataKey="expenseCents" fill={OUT} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} className="cursor-pointer">
              {data.map((d) => (
                <Cell key={d.month} fillOpacity={d.month === month ? 1 : 0.45} />
              ))}
            </Bar>
            <Line
              dataKey="netCents"
              stroke={INK}
              strokeWidth={2}
              dot={{ r: 3, fill: INK, stroke: '#F7F8F4', strokeWidth: 2 }}
              activeDot={{ r: 4.5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
