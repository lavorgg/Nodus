'use client';

import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { budgetStatus } from '@/components/fita/FitaAside';
import { canJudgeComparison, canJudgeBudgetPace } from '@/lib/pace';
import { useMonth } from '@/components/shell/MonthContext';
import { useCategories } from '@/hooks/use-data';
import { formatDateBR, monthLabel, monthShort, relativeDay, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '@/lib/dates';
import { chartColors } from '@/lib/filters';
import { formatBRL, formatCompact, formatPlain } from '@/lib/money';
import { INK, INK_3, paint, paintAll, PREV, RULE, SHEET } from '@/lib/palette';
import type { FilteredOverview, Overview } from '@/lib/types';
import { CalendarHeatmap } from './CalendarHeatmap';
import { ChartCard, LegendKey, TooltipBox } from './ChartCard';

const axisTick = { fill: INK_3, fontSize: 11 };
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

type Props = { overview: Overview; filtered: FilteredOverview; colors: Record<string, string> };

/** "Mercado e Restaurantes · pago com Nubank" */
function describeFilter(filtered: FilteredOverview): string {
  const names = filtered.groups.filter((g) => g.key !== 'all').map((g) => g.name);
  const cats = names.length ? names.join(', ').replace(/, ([^,]*)$/, ' e $1') : 'Todas as despesas';
  return filtered.filter.paidWithLabel ? `${cats} · pago com ${filtered.filter.paidWithLabel}` : cats;
}

function GroupsSummary({ overview, filtered, colors }: Props) {
  const expected = overview.isCurrentMonth ? overview.elapsedDays / overview.daysInMonth : null;
  const vs = overview.isCurrentMonth ? `vs dia ${filtered.compareDay} do mês passado` : 'vs mês anterior';
  return (
    <section className="card overflow-hidden" aria-labelledby="filtro-titulo">
      <div className="border-b border-rule px-5 py-4 md:px-6">
        <p className="eyebrow">Despesas filtradas · {monthLabel(overview.month)}</p>
        <h2 id="filtro-titulo" className="mt-1 text-lg font-semibold">
          {describeFilter(filtered)}
        </h2>
        <p className="mt-1 text-[13px] text-ink-3">
          {filtered.groups.length > 1 ? 'Cada categoria com seus próprios números, sem somar. ' : ''}
          Saldo e faturas não mudam com filtro: disponível {formatBRL(overview.account.availableCents)}.
          {filtered.dataFrom ? ` Forma de pagamento registrada desde ${formatDateBR(filtered.dataFrom)}; antes disso não há dado.` : ''}
        </p>
      </div>
      {/* auto-fit: 2 categorias = 2 colunas, sem coluna vazia sobrando. */}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-px bg-rule">
        {filtered.groups.map((g) => {
          const st = g.budgetCents ? budgetStatus(g.totalCents, g.budgetCents, expected, g.scheduledCents, canJudgeBudgetPace(overview, g.count)) : null;
          const before = g.previousToDateCents;
          const pct = before && before > 0 ? Math.round(((g.totalCents - before) / before) * 100) : null;
          return (
            <li key={g.key} className="bg-sheet p-5 md:p-6">
              <p className="flex items-center gap-2 text-[13px] font-semibold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: paint(colors[g.key]) }} aria-hidden="true" />
                {g.name}
              </p>
              <p className="mt-2 font-mono text-[2rem] leading-none font-semibold tracking-tight">{formatPlain(g.totalCents)}</p>
              <ul className="mt-3 space-y-1 text-[13px] text-ink-2">
                <li>
                  {before === null ? (
                    <span className="text-ink-3">sem histórico para comparar</span>
                  ) : pct === null ? (
                    <span className="text-ink-3">sem base de comparação</span>
                  ) : pct === 0 ? (
                    <span className="text-ink-3">estável {vs}</span>
                  ) : (
                    <span>
                      <span className={canJudgeComparison(overview, g.totalCents, before ?? 0) ? (pct > 0 ? 'text-out' : 'text-in') : 'text-ink-2'}>
                        {pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%
                      </span>{' '}
                      <span className="text-ink-3">{vs}</span>
                    </span>
                  )}
                </li>
                {g.projection ? (
                  <li>
                    Projeção: <span className="font-mono text-ink">{formatPlain(g.projection.cents)}</span>
                    {g.projection.lowConfidence ? <span className="text-ink-3"> (pouco histórico)</span> : null}
                  </li>
                ) : null}
                {g.budgetCents ? (
                  <li>
                    Orçamento: <span className="font-mono text-ink">{formatPlain(g.budgetCents)}</span>
                    {st?.label ? <span className={`font-semibold ${st.tone}`}> · {st.label}</span> : null}
                  </li>
                ) : null}
                {g.scheduledCents ? (
                  <li>
                    Programado: <span className="font-mono text-ink">{formatPlain(g.scheduledCents)}</span>
                  </li>
                ) : null}
                <li className="text-ink-3">
                  {g.count} lançamento{g.count === 1 ? '' : 's'}
                </li>
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function GroupsPace({ overview, filtered, colors }: Props) {
  const single = filtered.groups.length === 1 ? filtered.groups[0]! : null;
  const days = overview.daysInMonth;
  const data = Array.from({ length: days }, (_, i) => {
    const row: Record<string, number | null> = { day: i + 1 };
    for (const g of filtered.groups) row[`c_${g.key}`] = g.pace.current[i] ?? null;
    if (single) {
      row.prev = single.pace.previous[i] ?? null;
      row.proj = single.pace.projected[i] ?? null;
    }
    return row;
  });
  const hasPrev = !!single && single.pace.previous.some((v) => v !== null);
  const hasProj = !!single && single.pace.projected.some((v) => v !== null);

  return (
    <ChartCard
      title="Ritmo de gasto"
      subtitle={single ? `Saída acumulada dia a dia · ${single.name}` : 'Saída acumulada dia a dia, uma linha por categoria'}
      legend={
        <>
          {filtered.groups.map((g) => (
            <LegendKey key={g.key} color={colors[g.key]!} label={`${g.name} · ${formatPlain(g.totalCents)}`} />
          ))}
          {hasPrev ? <LegendKey color={PREV} label="mês passado" /> : null}
          {hasProj ? <LegendKey color={colors[single!.key]!} label="projeção" variant="dash" /> : null}
        </>
      }
      table={{
        columns: ['Dia', ...filtered.groups.map((g) => g.name), ...(hasPrev ? ['Mês passado'] : []), ...(hasProj ? ['Projeção'] : [])],
        numeric: Array.from({ length: filtered.groups.length + (hasPrev ? 1 : 0) + (hasProj ? 1 : 0) }, (_, i) => i + 1),
        rows: data.map((d) => [
          d.day ?? 0,
          ...filtered.groups.map((g) => (d[`c_${g.key}`] != null ? formatPlain(d[`c_${g.key}`]!) : '—')),
          ...(hasPrev ? [d.prev != null ? formatPlain(d.prev) : '—'] : []),
          ...(hasProj ? [d.proj != null ? formatPlain(d.proj) : '—'] : []),
        ]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <ComposedChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={RULE} strokeOpacity={0.7} />
            <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={{ stroke: RULE }} interval={4} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCompact(v)} />
            <Tooltip
              cursor={{ stroke: INK_3, strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as Record<string, number | null>;
                const rows = filtered.groups
                  .filter((g) => d[`c_${g.key}`] != null)
                  .map((g) => ({ label: g.name, value: formatBRL(d[`c_${g.key}`]!), color: colors[g.key] }));
                if (hasPrev && d.prev != null) rows.push({ label: 'Mês passado', value: formatBRL(d.prev), color: PREV });
                if (hasProj && d.proj != null && d[`c_${single!.key}`] == null)
                  rows.push({ label: 'Projeção', value: formatBRL(d.proj), color: colors[single!.key] });
                return rows.length ? <TooltipBox title={`Dia ${label}`} rows={rows} /> : null;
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
            {hasPrev ? <Line dataKey="prev" stroke={PREV} strokeWidth={1.5} dot={false} isAnimationActive={false} /> : null}
            {hasProj ? (
              <Line
                dataKey="proj"
                stroke={colors[single!.key]}
                strokeOpacity={0.55}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : null}
            {filtered.groups.map((g) => (
              <Line
                key={g.key}
                dataKey={`c_${g.key}`}
                name={g.name}
                stroke={colors[g.key]}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
                activeDot={{ r: 4, fill: colors[g.key], stroke: SHEET, strokeWidth: 2 }}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function Breakdown({ filtered, colors }: Omit<Props, 'overview'>) {
  const { breakdown, groups } = filtered;
  const max = Math.max(1, ...breakdown.rows.flatMap((r) => Object.values(r.values)));
  const byPaid = breakdown.by === 'paidWith';
  const groupTotal = (key: string) => groups.find((g) => g.key === key)?.totalCents ?? 0;

  return (
    <ChartCard
      title={byPaid ? 'Com o que você pagou' : 'Onde foi o dinheiro'}
      subtitle={byPaid ? 'Cada categoria separada, por cartão e forma' : `Por categoria · ${groups[0]?.name ?? ''}`}
      legend={
        byPaid && groups.length > 1 ? (
          <>
            {groups.map((g) => (
              <LegendKey key={g.key} color={colors[g.key]!} label={g.name} variant="bar" />
            ))}
          </>
        ) : undefined
      }
      table={{
        columns: [byPaid ? 'Pago com' : 'Categoria', ...groups.map((g) => g.name)],
        numeric: groups.map((_, i) => i + 1),
        rows: breakdown.rows.map((r) => [r.label, ...groups.map((g) => formatPlain(r.values[g.key] ?? 0))]),
      }}
    >
      {breakdown.rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-3">Nenhuma despesa com esse filtro neste mês.</p>
      ) : (
        <ul className="space-y-4">
          {breakdown.rows.map((r) => (
            <li key={r.key}>
              <p className="mb-1.5 flex items-center gap-2 text-[13px] font-medium">
                {/* Com várias categorias, as cores são delas: a cor do cartão confundiria a legenda. */}
                {groups.length === 1 ? (
                  <span
                    className={`h-2 shrink-0 ${r.key.startsWith('card:') ? 'w-3 rounded-[2px]' : 'w-2 rounded-full'}`}
                    style={{ background: paint(r.color) }}
                    aria-hidden="true"
                  />
                ) : null}
                <span className="truncate">{r.label}</span>
                {groups.length === 1 ? (
                  <>
                    <span className="ml-auto font-mono text-ink">{formatPlain(r.values[groups[0]!.key] ?? 0)}</span>
                    <span className="w-9 text-right font-mono text-[11px] text-ink-3">
                      {groupTotal(groups[0]!.key) ? Math.round(((r.values[groups[0]!.key] ?? 0) / groupTotal(groups[0]!.key)) * 100) : 0}%
                    </span>
                  </>
                ) : null}
              </p>
              <div className="space-y-1">
                {groups.map((g) => {
                  const v = r.values[g.key] ?? 0;
                  return (
                    <div key={g.key} className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-rule-2">
                        <div className="h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: groups.length > 1 ? colors[g.key] : INK }} />
                      </div>
                      {groups.length > 1 ? (
                        <span className="w-24 shrink-0 text-right font-mono text-[12px] text-ink-2">
                          <span className="sr-only">{g.name}: </span>
                          {formatPlain(v)}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

function GroupedMonths({ filtered, colors }: Omit<Props, 'overview'>) {
  const { month, setMonth } = useMonth();
  const data = filtered.months.map((m) => {
    const row: Record<string, string | number | null> = { month: m.month, label: monthShort(m.month, m.month.endsWith('-01')) };
    for (const g of filtered.groups) row[g.key] = m.values[g.key] ?? null;
    return row;
  });
  return (
    <ChartCard
      title="Doze meses"
      subtitle={`${filtered.groups.length > 1 ? 'Uma barra por categoria' : filtered.groups[0]?.name ?? ''} · clique para abrir um mês`}
      legend={
        filtered.groups.length > 1 ? (
          <>
            {filtered.groups.map((g) => (
              <LegendKey key={g.key} color={colors[g.key]!} label={g.name} variant="bar" />
            ))}
          </>
        ) : undefined
      }
      table={{
        columns: ['Mês', ...filtered.groups.map((g) => g.name)],
        numeric: filtered.groups.map((_, i) => i + 1),
        rows: filtered.months.map((m) => [
          monthLabel(m.month),
          ...filtered.groups.map((g) => (m.values[g.key] === null ? 'sem dado' : formatPlain(m.values[g.key] ?? 0))),
        ]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barGap={2}
            barCategoryGap="24%"
            onClick={(state) => {
              const index = Number(state?.activeTooltipIndex);
              const target = Number.isInteger(index) ? filtered.months[index]?.month : undefined;
              if (target) setMonth(target);
            }}
          >
            <CartesianGrid vertical={false} stroke={RULE} strokeOpacity={0.7} />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: RULE }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => formatCompact(v)} />
            <Tooltip
              cursor={{ fill: INK, fillOpacity: 0.04 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as Record<string, string | number | null>;
                return (
                  <TooltipBox
                    title={monthLabel(String(d.month))}
                    rows={filtered.groups.map((g) => ({
                      label: g.name,
                      value: d[g.key] === null ? 'sem dado' : formatBRL(Number(d[g.key] ?? 0)),
                      color: colors[g.key],
                    }))}
                  />
                );
              }}
            />
            {filtered.groups.map((g) => (
              <Bar
                key={g.key}
                dataKey={g.key}
                name={g.name}
                fill={filtered.groups.length > 1 ? colors[g.key] : INK}
                radius={[3, 3, 0, 0]}
                maxBarSize={filtered.groups.length > 1 ? 10 : 18}
                isAnimationActive={false}
                className="cursor-pointer"
                // Mês aberto em destaque, os outros mais claros.
                shape={(props: unknown) => {
                  const p = props as { x: number; y: number; width: number; height: number; fill: string; payload: { month: string } };
                  if (!p.height || p.height <= 0) return <g />;
                  return (
                    <rect
                      x={p.x}
                      y={p.y}
                      width={p.width}
                      height={p.height}
                      rx={3}
                      fill={p.fill}
                      fillOpacity={p.payload.month === month ? 1 : 0.5}
                    />
                  );
                }}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function GroupedWeekdays({ filtered, colors }: Omit<Props, 'overview'>) {
  const byDay = new Map(filtered.weekdays.map((w) => [w.weekday, w.values]));
  const data = WEEK_ORDER.map((wd) => ({ weekday: wd, label: WEEKDAYS_SHORT[wd], ...(byDay.get(wd) ?? {}) }));
  return (
    <ChartCard
      title="Dias da semana"
      subtitle={`Gasto médio por dia · ${filtered.dataFrom ? `desde ${formatDateBR(filtered.dataFrom)}` : '12 meses'}`}
      table={{
        columns: ['Dia', ...filtered.groups.map((g) => g.name)],
        numeric: filtered.groups.map((_, i) => i + 1),
        rows: data.map((d) => [WEEKDAYS_LONG[d.weekday]!, ...filtered.groups.map((g) => formatPlain(Number((d as Record<string, unknown>)[g.key] ?? 0)))]),
      }}
    >
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: 280 }}>
          <BarChart data={data} margin={{ top: 12, right: 4, bottom: 0, left: 4 }} barGap={1} barCategoryGap="24%">
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: RULE }} />
            <Tooltip
              cursor={{ fill: INK, fillOpacity: 0.04 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as Record<string, number> & { weekday: number };
                return (
                  <TooltipBox
                    title={WEEKDAYS_LONG[d.weekday]!}
                    rows={filtered.groups.map((g) => ({ label: g.name, value: formatBRL(d[g.key] ?? 0), color: colors[g.key] }))}
                  />
                );
              }}
            />
            {filtered.groups.map((g) => (
              <Bar
                key={g.key}
                dataKey={g.key}
                name={g.name}
                fill={filtered.groups.length > 1 ? colors[g.key] : INK}
                radius={[3, 3, 0, 0]}
                maxBarSize={filtered.groups.length > 1 ? 10 : 24}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function FilteredTop({ overview, filtered }: Omit<Props, 'colors'>) {
  const { byId } = useCategories();
  return (
    <ChartCard title="Maiores despesas" subtitle="As cinco maiores com esse filtro no mês">
      {filtered.top.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-3">Nenhuma despesa com esse filtro neste mês.</p>
      ) : (
        <ol className="divide-y divide-rule-2">
          {filtered.top.map((t, i) => {
            const cat = byId.get(t.categoryId);
            return (
              <li key={t.id} className="flex items-baseline gap-3 py-2.5">
                <span className="w-4 font-mono text-[12px] text-ink-3">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{t.description}</span>
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: paint(cat?.color) }} aria-hidden="true" />
                    {cat?.name} · {t.paidWith} · {relativeDay(t.date, overview.today)}
                  </span>
                </span>
                <span className="font-mono text-[15px]">{formatPlain(t.amountCents)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </ChartCard>
  );
}

/** Painel com filtro: só despesas, categorias lado a lado, saldo sem filtro. */
export function FilteredPainel({ overview, filtered }: { overview: Overview; filtered: FilteredOverview }) {
  // Cores de dado: deduplicadas em hex, pintadas para o tema (paint).
  const colors = paintAll(chartColors(filtered.groups.map((g) => ({ key: g.key, color: g.color }))));
  const showBreakdown = filtered.breakdown.rows.length > 1;
  return (
    <div className="space-y-6">
      <GroupsSummary overview={overview} filtered={filtered} colors={colors} />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className={showBreakdown ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <GroupsPace overview={overview} filtered={filtered} colors={colors} />
        </div>
        {showBreakdown ? (
          <div className="lg:col-span-5">
            <Breakdown filtered={filtered} colors={colors} />
          </div>
        ) : null}
      </div>
      {filtered.heatmap ? (
        <CalendarHeatmap
          overview={{ heatmap: filtered.heatmap, today: overview.today }}
          title="Calendário de gastos"
          subtitle={`${filtered.groups[0]?.name ?? ''} · ${filtered.dataFrom ? `desde ${formatDateBR(filtered.dataFrom)}` : 'últimos 12 meses'} · clique num dia para abrir o mês`}
        />
      ) : (
        <section className="card px-5 py-4 text-[13px] text-ink-2 md:px-6">
          <h3 className="text-[15px] font-semibold text-ink">Calendário de gastos</h3>
          <p className="mt-1">
            O calendário pinta cada dia com uma cor só, então mostra uma categoria por vez. Deixe só uma categoria no filtro para vê-lo.
          </p>
        </section>
      )}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <GroupedMonths filtered={filtered} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <GroupedWeekdays filtered={filtered} colors={colors} />
        </div>
      </div>
      <FilteredTop overview={overview} filtered={filtered} />
    </div>
  );
}
