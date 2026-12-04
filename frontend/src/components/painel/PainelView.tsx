'use client';

import { FilterBar } from '@/components/filters/FilterBar';
import { MonthSeal } from '@/components/seal/MonthSeal';
import { compareLabel, Delta, ProjectionSentence } from '@/components/fita/FitaAside';
import { useFilter } from '@/components/shell/FilterContext';
import { useCategories, useOverview } from '@/hooks/use-data';
import { monthLabel, relativeDay } from '@/lib/dates';
import { filterQuery } from '@/lib/filters';
import { headline } from '@/lib/headline';
import { buildInsights } from '@/lib/insights';
import { canJudgeComparison } from '@/lib/pace';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Overview } from '@/lib/types';
import { CalendarHeatmap } from './CalendarHeatmap';
import { CategoryBars } from './CategoryBars';
import { ChartCard } from './ChartCard';
import { FilteredPainel } from './FilteredPainel';
import { FlowChart } from './FlowChart';
import { MonthsChart } from './MonthsChart';
import { PaceChart } from './PaceChart';
import { PainelSkeleton } from './PainelSkeleton';
import { WeekdayChart } from './WeekdayChart';
import { paint } from '@/lib/palette';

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
  const top = headline(overview);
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
            {top.projected || overview.isCurrentMonth ? top.label : `${top.label.split(' ')[0]} de ${monthLabel(overview.month)}`}
          </p>
          <p className="mt-2 text-[3.4rem] leading-none font-semibold tracking-tight md:text-[4.2rem]">{formatBRL(top.cents)}</p>
          <p className="mt-3 text-[15px] text-ink-2">
            {top.sub}
            {projection ? (
              <>
                {' '}
                {top.projected ? '' : 'Projeção do mês: '}
                <ProjectionSentence projection={projection} short={top.projected} />
                {projection.lowConfidence ? ' Estimativa grosseira: pouco histórico.' : ''}
              </>
            ) : null}
          </p>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-px bg-rule lg:grid-cols-4">
          <Tile
            label="Entrou"
            value={formatPlain(totals.incomeCents)}
            tone="in"
            sub={
              <Delta
                now={totals.incomeCents}
                before={totals.previousToDate.incomeCents}
                goodWhenUp
                label={compareLabel(overview)}
                judge={canJudgeComparison(overview, totals.incomeCents, totals.previousToDate.incomeCents)}
              />
            }
          />
          <Tile
            label="Saiu"
            value={formatPlain(totals.expenseCents)}
            sub={
              <Delta
                now={totals.expenseCents}
                before={totals.previousToDate.expenseCents}
                goodWhenUp={false}
                label={compareLabel(overview)}
                judge={canJudgeComparison(overview, totals.expenseCents, totals.previousToDate.expenseCents)}
              />
            }
          />
          <Tile
            label="Disponível"
            value={formatPlain(overview.account.availableCents)}
            sub={
              overview.account.cardsOwedCents > 0
                ? `em conta ${formatPlain(overview.account.balanceCents)} − faturas ${formatPlain(overview.account.cardsOwedCents)}${
                    overview.account.receivableCents ? ` · ${formatPlain(overview.account.receivableCents)} a receber, fora daqui` : ''
                  }`
                : `em conta, sem faturas a pagar${overview.account.receivableCents ? ` · ${formatPlain(overview.account.receivableCents)} a receber, fora daqui` : ''}`
            }
          />
          <Tile
            label="Dias sem gasto"
            value={`${totals.zeroSpendDays}`}
            sub={`de ${overview.elapsedDays} dia${overview.elapsedDays === 1 ? '' : 's'} · ${totals.transactionCount} lançamento${totals.transactionCount === 1 ? '' : 's'}`}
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
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: paint(cat?.color) }} />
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

/**
 * "Com o que você pagou": despesas do mês por cartão e por forma. Responde
 * "com o que eu gastei?" sem precisar de filtro.
 */
function PaidWithBars({ overview }: { overview: Overview }) {
  const rows = overview.paidWith;
  const max = Math.max(1, ...rows.map((r) => r.totalCents));
  return (
    <ChartCard
      title="Com o que você pagou"
      subtitle="Saídas do mês por cartão e forma de pagamento"
      table={{
        columns: ['Pago com', 'Gasto até hoje', '% das saídas'],
        numeric: [1, 2],
        rows: rows.map((r) => [r.label, formatPlain(r.totalCents), `${Math.round(r.share * 100)}%`]),
      }}
    >
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-3">Sem despesas neste mês.</p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="mb-1.5 flex items-baseline gap-2 text-[13px]">
                <span
                  className={`h-2 shrink-0 translate-y-[-1px] ${r.key.startsWith('card:') ? 'w-3 rounded-[2px]' : 'w-2 rounded-full'}`}
                  style={{ background: paint(r.color) }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium">{r.label}</span>
                <span className="ml-auto shrink-0 font-mono text-ink">{formatPlain(r.totalCents)}</span>
                <span className="w-9 shrink-0 text-right font-mono text-[11px] text-ink-3">{Math.round(r.share * 100)}%</span>
              </div>
              <div className="h-2 rounded-full bg-rule-2">
                <div className="h-full rounded-full bg-ink" style={{ width: `${(r.totalCents / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.some((r) => r.key === 'method:none') ? (
        <p className="mt-4 text-[12px] text-ink-3">
          "Forma não informada": lançamentos da conta sem forma (os anteriores à v4.1 e os do lançamento rápido).
        </p>
      ) : null}
    </ChartCard>
  );
}

export default function PainelView() {
  const { overview, error, stale } = useOverview({ filtered: true });
  const { filter, active } = useFilter();

  if (error && !overview) {
    return (
      <div className="space-y-6">
        <FilterBar context="painel" />
        <p role="alert" className="card p-10 text-center text-sm text-out">
          {error.message ?? 'Não foi possível carregar o painel.'}
        </p>
      </div>
    );
  }
  if (!overview) return <PainelSkeleton />;

  // Trocou o filtro e a resposta nova ainda não chegou: mostra a anterior esmaecida.
  const wanted = active ? filterQuery(filter) : '';
  const got = overview.filtered ? filterQuery(overview.filtered.filter) : '';
  const pending = stale || wanted !== got;

  return (
    <div className="space-y-6">
      <FilterBar context="painel" />
      <div className={`space-y-6 transition-opacity ${pending ? 'opacity-55' : ''}`} aria-busy={pending}>
        {overview.filtered ? (
          <FilteredPainel overview={overview} filtered={overview.filtered} />
        ) : (
          <FullPainel overview={overview} />
        )}
      </div>
    </div>
  );
}

function FullPainel({ overview }: { overview: Overview }) {
  return (
    <>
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
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TopExpenses overview={overview} />
        </div>
        <div className="lg:col-span-5">
          <PaidWithBars overview={overview} />
        </div>
      </div>
    </>
  );
}
