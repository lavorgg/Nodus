'use client';

import { MonthSeal } from '@/components/seal/MonthSeal';
import { compareLabel, Delta } from '@/components/fita/FitaAside';
import { useCategories, useOverview } from '@/hooks/use-data';
import { monthLabel, relativeDay } from '@/lib/dates';
import { buildInsights } from '@/lib/insights';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Overview } from '@/lib/types';
import { CalendarHeatmap } from './CalendarHeatmap';
import { CategoryBars } from './CategoryBars';
import { ChartCard } from './ChartCard';
import { FlowChart } from './FlowChart';
import { MonthsChart } from './MonthsChart';
import { PaceChart } from './PaceChart';
import { PainelSkeleton } from './PainelSkeleton';
import { WeekdayChart } from './WeekdayChart';

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: 'in' | 'out' }) {
  return (
    <div className="bg-sheet p-4 md:p-5">
      <p className="eyebrow">{label}</p>
      <p className={`mt-2 text-[1.55rem] leading-none font-semibold tracking-tight ${tone === 'in' ? 'text-in' : tone === 'out' ? 'text-out' : ''}`}>
        {value}
      </p>
      {sub ? <p className="mt-2 text-[12px] text-ink-3">{sub}</p> : null}
    </div>
  );
}

function Hero({ overview }: { overview: Overview }) {
  const { totals, projection } = overview;
  const result = totals.netCents >= 0 ? 'Sobra' : 'Déficit';
  return (
    <section className="card grid gap-0 overflow-hidden md:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex flex-col items-center justify-center gap-4 border-b border-rule p-6 md:border-r md:border-b-0">
        {/* key = mês: trocar de mês "regrava" o selo. */}
        <MonthSeal key={overview.month} overview={overview} size={250} animate />
        <p className="max-w-[16rem] text-center text-[12px] leading-relaxed text-ink-3">
          Selo de {monthLabel(overview.month)}: lóbulos, amplitude e cor saem dos números deste mês.
        </p>
      </div>
      <div className="flex flex-col">
        <div className="border-b border-rule p-6 md:p-7">
          <p className="eyebrow">
            {result} {overview.isCurrentMonth ? 'até hoje' : `de ${monthLabel(overview.month)}`}
          </p>
          <p className="mt-2 text-[3.4rem] leading-none font-semibold tracking-tight md:text-[4.2rem]">
            {formatBRL(Math.abs(totals.netCents))}
          </p>
          <p className="mt-3 text-[15px] text-ink-2">
            {totals.savingsRate !== null && totals.savingsRate > 0
              ? `${Math.round(totals.savingsRate * 100)}% do que entrou ficou.`
              : totals.netCents < 0
                ? 'Saiu mais do que entrou.'
                : 'Nenhuma receita no mês.'}
            {projection ? (
              <>
                {' '}
                Projeção para o fim do mês: {projection.netCents >= 0 ? 'sobra de' : 'déficit de'}{' '}
                <span className="font-semibold text-ink">{formatBRL(Math.abs(projection.netCents))}</span>
                {projection.lowConfidence ? ' (pouco histórico)' : ''}.
              </>
            ) : null}
          </p>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-px bg-rule lg:grid-cols-4">
          <Tile
            label="Entrou"
            value={formatPlain(totals.incomeCents)}
            tone="in"
            sub={<Delta now={totals.incomeCents} before={totals.previousToDate.incomeCents} goodWhenUp label={compareLabel(overview)} />}
          />
          <Tile
            label="Saiu"
            value={formatPlain(totals.expenseCents)}
            sub={<Delta now={totals.expenseCents} before={totals.previousToDate.expenseCents} goodWhenUp={false} label={compareLabel(overview)} />}
          />
          <Tile
            label="Disponível"
            value={formatPlain(overview.account.availableCents)}
            sub={
              overview.account.cardsOwedCents > 0
                ? `em conta ${formatPlain(overview.account.balanceCents)} − faturas ${formatPlain(overview.account.cardsOwedCents)}`
                : 'em conta, sem faturas a pagar'
            }
          />
          <Tile
            label="Dias sem gasto"
            value={`${totals.zeroSpendDays}`}
            sub={`de ${overview.elapsedDays} dia${overview.elapsedDays === 1 ? '' : 's'} · ${totals.transactionCount} lançamentos`}
          />
        </div>
      </div>
    </section>
  );
}

function Insights({ overview }: { overview: Overview }) {
  const items = buildInsights(overview);
  if (items.length === 0) return null;
  return (
    <section className="card p-5 md:p-6" aria-labelledby="insights-title">
      <h2 id="insights-title" className="eyebrow mb-4">
        Leituras do mês
      </h2>
      <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
        {items.map((i) => (
          <li key={i.id} className="flex gap-3 text-[15px] leading-snug">
            <span
              aria-hidden="true"
              className={`mt-[3px] grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                i.tone === 'good' ? 'bg-in-soft text-in' : i.tone === 'bad' ? 'bg-out-soft text-out' : 'bg-rule-2 text-ink-2'
              }`}
            >
              {i.tone === 'good' ? '✓' : i.tone === 'bad' ? '!' : '·'}
            </span>
            <span>
              <span className="sr-only">{i.tone === 'good' ? 'Positivo: ' : i.tone === 'bad' ? 'Atenção: ' : ''}</span>
              {i.text}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TopExpenses({ overview }: { overview: Overview }) {
  const { byId } = useCategories();
  return (
    <ChartCard title="Maiores despesas" subtitle="As cinco que mais pesaram no mês">
      {overview.top.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-3">Sem despesas neste mês.</p>
      ) : (
        <ol className="divide-y divide-rule-2">
          {overview.top.map((t, i) => {
            const cat = byId.get(t.categoryId);
            return (
              <li key={t.id} className="flex items-baseline gap-3 py-2.5">
                <span className="w-4 font-mono text-[12px] text-ink-3">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{t.description}</span>
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: cat?.color }} />
                    {cat?.name} · {relativeDay(t.date, overview.today)}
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

export default function PainelView() {
  const { overview, error, stale } = useOverview();

  if (error && !overview) {
    return (
      <p role="alert" className="card p-10 text-center text-sm text-out">
        {error.message ?? 'Não foi possível carregar o painel.'}
      </p>
    );
  }
  if (!overview) return <PainelSkeleton />;

  return (
    <div className={`space-y-6 transition-opacity ${stale ? 'opacity-55' : ''}`} aria-busy={stale}>
      <Hero overview={overview} />
      <Insights overview={overview} />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PaceChart overview={overview} />
        </div>
        <div className="lg:col-span-5">
          <CategoryBars overview={overview} />
        </div>
      </div>
      <FlowChart overview={overview} />
      <CalendarHeatmap overview={overview} />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MonthsChart overview={overview} />
        </div>
        <div className="lg:col-span-4">
          <WeekdayChart overview={overview} />
        </div>
      </div>
      <TopExpenses overview={overview} />
    </div>
  );
}
