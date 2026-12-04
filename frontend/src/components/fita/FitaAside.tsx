'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PayDialog, type PayTarget } from '@/components/cartoes/PayDialog';
import { LoansBlock } from '@/components/loans/LoansBlock';
import { MonthSeal } from '@/components/seal/MonthSeal';
import { useCards, useOverview } from '@/hooks/use-data';
import { formatDateBR } from '@/lib/dates';
import { headline } from '@/lib/headline';
import { formatBRL, formatPlain } from '@/lib/money';
import type { Overview } from '@/lib/types';
import { canJudgeBudgetPace, canJudgeComparison } from '@/lib/pace';
import { INK, paint, PREV, RULE, SHEET } from '@/lib/palette';

/**
 * Conta × cartões. "Disponível" é a resposta para "quanto posso gastar?":
 * o que está na conta menos o que já está comprometido nas faturas.
 * Cada cartão mostra a fatura que pede ação (fechada/vencida) com o botão Pagar.
 */
function AccountBlock({ overview }: { overview: Overview }) {
  const { cards } = useCards();
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const { account } = overview;
  if (cards.length === 0) return null;

  return (
    <div>
      <p className="eyebrow mb-3">Conta e cartões</p>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-ink-2">Em conta</dt>
          <dd className="font-mono">{formatPlain(account.balanceCents)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-2">Faturas a pagar</dt>
          <dd className="font-mono">− {formatPlain(account.cardsOwedCents)}</dd>
        </div>
        <div className="flex justify-between border-t border-rule pt-1.5 font-semibold">
          <dt>Disponível</dt>
          <dd className={`font-mono ${account.availableCents < 0 ? 'text-out' : ''}`}>{formatPlain(account.availableCents)}</dd>
        </div>
      </dl>
      {account.receivableCents ? (
        <p className="pt-2.5 text-[11px] text-ink-3">
          Fora do disponível: {formatBRL(account.receivableCents)} emprestados, a receber.
        </p>
      ) : null}
      {account.futureInstallmentsCents > 0 ? (
        <p className="pt-2.5 text-[11px] text-ink-3">
          + {formatBRL(account.futureInstallmentsCents)} em parcelas futuras, nas próximas faturas.
        </p>
      ) : null}

      <ul className="mt-4 space-y-2">
        {cards.map((card) => {
          const due = card.statements
            .filter((s) => (s.status === 'closed' || s.status === 'overdue') && s.remainingCents > 0)
            .sort((a, b) => a.statement.localeCompare(b.statement))[0];
          const open = card.statements.find((s) => s.status === 'open');
          return (
            <li key={card.id} className="rounded-xl border border-rule px-3 py-2.5">
              <div className="flex items-center gap-2 text-sm">
                <span className="h-2 w-3 rounded-[2px]" style={{ background: paint(card.color) }} />
                <span className="font-medium">{card.name}</span>
                <span className="ml-auto text-[11px] text-ink-3">
                  aberta {open ? formatPlain(open.totalCents) : '0,00'} · fecha {open ? formatDateBR(open.closingDate).slice(0, 5) : `dia ${card.closingDay}`}
                </span>
              </div>
              {due ? (
                <div className="mt-2 flex items-center gap-2">
                  <span className={`text-[12px] ${due.status === 'overdue' ? 'font-semibold text-out' : 'text-ink-2'}`}>
                    {due.status === 'overdue' ? 'Vencida' : 'Vence'} {formatDateBR(due.dueDate).slice(0, 5)} ·{' '}
                    <span className="font-mono">{formatPlain(due.remainingCents)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPayTarget({ card, statement: due })}
                    className="ml-auto h-8 rounded-lg bg-ink px-3 text-[13px] font-semibold text-paper"
                  >
                    Pagar
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Link href="/cartoes" className="mt-2 inline-block text-[12px] text-ink-3 underline underline-offset-4 hover:text-ink">
        Ver faturas
      </Link>
      <PayDialog target={payTarget} onClose={() => setPayTarget(null)} />
    </div>
  );
}

export function Delta({
  now,
  before,
  goodWhenUp,
  label,
  judge = true,
}: {
  now: number;
  before: number;
  goodWhenUp: boolean;
  label: string;
  /** false = mostra a variação sem cor de alerta/bom (cedo demais ou diferença irrisória; ver lib/pace). */
  judge?: boolean;
}) {
  if (before <= 0) return <span className="text-ink-3">sem base de comparação</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span className="text-ink-3">estável {label}</span>;
  const up = pct > 0;
  const good = up === goodWhenUp;
  return (
    <span>
      <span className={judge ? (good ? 'text-in' : 'text-out') : 'text-ink-2'}>
        {up ? '▲' : '▼'} {Math.abs(pct)}%
      </span>{' '}
      <span className="text-ink-3">{label}</span>
    </span>
  );
}

type Projection = NonNullable<Overview['projection']>;

/**
 * Projeção do RESULTADO do mês (entra − sai), não do saldo em conta. Sem dizer
 * de onde vêm as entradas, "sobra de R$ 1.007" ao lado de "Disponível R$ 151"
 * parece erro: a diferença é o salário que ainda não caiu.
 */
export function ProjectionSentence({ projection, short = false }: { projection: Projection; short?: boolean }) {
  const ok = projection.netCents >= 0;
  // short: o resultado já está em destaque logo acima; não repete.
  if (short) {
    return (
      <>
        Entram <span className="font-mono text-ink">~{formatBRL(projection.incomeCents)}</span> e saem{' '}
        <span className="font-mono text-ink">~{formatBRL(projection.expenseCents)}</span>.
      </>
    );
  }
  return (
    <>
      Entram <span className="font-mono text-ink">~{formatBRL(projection.incomeCents)}</span> e saem{' '}
      <span className="font-mono text-ink">~{formatBRL(projection.expenseCents)}</span>: {ok ? 'sobram' : 'faltam'}{' '}
      <span className={`font-mono ${ok ? 'text-in' : 'text-out'}`}>{formatBRL(Math.abs(projection.netCents))}</span> no mês.
    </>
  );
}

export function ProjectionBasis({ projection }: { projection: Projection }) {
  return (
    <>
      {projection.lowConfidence ? 'Pouco histórico: estimativa grosseira. ' : 'Pelo padrão dos seus últimos 3 meses. '}
      Conta o que costuma entrar até o fim do mês; não é o saldo em conta (esse é o Disponível).
    </>
  );
}

/** "vs mesmo dia do mês passado" no mês corrente; "vs mês anterior" em meses fechados. */
export function compareLabel(overview: Overview): string {
  return overview.isCurrentMonth ? `vs dia ${overview.totals.previousToDate.day} do mês passado` : 'vs mês anterior';
}

/** Sparkline de gasto acumulado: este mês (tinta) vs mês passado (cinza). */
function MiniPace({ overview }: { overview: Overview }) {
  const W = 260;
  const H = 64;
  const pts = overview.pace;
  const max = Math.max(1, ...pts.map((p) => Math.max(p.currentCents ?? 0, p.previousCents ?? 0, p.projectedCents ?? 0)));
  const x = (day: number) => ((day - 1) / Math.max(1, pts.length - 1)) * W;
  const y = (v: number) => H - 2 - (v / max) * (H - 6);
  const line = (key: 'currentCents' | 'previousCents' | 'projectedCents') =>
    pts
      .filter((p) => p[key] !== null)
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.day).toFixed(1)} ${y(p[key] ?? 0).toFixed(1)}`)
      .join('');
  const last = pts.filter((p) => p.currentCents !== null).at(-1);

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" role="img" aria-label="Gasto acumulado do mês comparado ao mês passado">
        <line x1="0" x2={W} y1={H - 2} y2={H - 2} stroke={RULE} />
        <path d={line('previousCents')} fill="none" stroke={PREV} strokeWidth="1.5" strokeLinejoin="round" />
        <path d={line('projectedCents')} fill="none" stroke={INK} strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d={line('currentCents')} fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {last ? <circle cx={x(last.day)} cy={y(last.currentCents ?? 0)} r="4" fill={INK} stroke={SHEET} strokeWidth="2" /> : null}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-ink" /> este mês</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[var(--color-prev)]" /> mês passado</span>
        {overview.projection ? (
          <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-ink/45" /> projeção</span>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * Barra de orçamento. Estourado = vermelho (cor de status, reservada). Acima do
 * ritmo esperado NÃO ganha outra cor — ganha um rótulo escrito (ver budgetStatus):
 * estado nunca é comunicado só por cor, e cores de categoria não viram alerta.
 */
export function budgetStatus(spent: number, budget: number, expected: number | null, scheduled = 0, judgePace = true) {
  const ratio = spent / budget;
  if (ratio > 1) return { ratio, label: 'estourado', tone: 'text-out' };
  // Parcelas já programadas para este mês vão passar do limite.
  if (spent + scheduled > budget) return { ratio, label: 'vai estourar', tone: 'text-out' };
  // "Acima do ritmo" só quando há ritmo para julgar (ver lib/pace): estourado/vai estourar valem sempre.
  if (judgePace && expected !== null && ratio > expected + 0.1) return { ratio, label: 'acima do ritmo', tone: 'text-ink' };
  return { ratio, label: null, tone: '' };
}

/** Barra de orçamento: gasto até hoje (sólido) + programado no mês (hachurado). */
export function Meter({
  spent,
  budget,
  expected,
  scheduled = 0,
}: {
  spent: number;
  budget: number;
  expected: number | null;
  scheduled?: number;
}) {
  const ratio = spent / budget;
  const tone = ratio > 1 ? 'bg-out' : 'bg-ink';
  const spentPct = Math.min(100, ratio * 100);
  const schedPct = Math.max(0, Math.min(100 - spentPct, (scheduled / budget) * 100));
  return (
    <div className="relative flex h-1.5 w-full overflow-visible rounded-full bg-rule-2">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${spentPct}%` }} />
      {schedPct > 0 ? (
        <div
          className="h-full rounded-r-full"
          title="Programado para este mês (ainda não aconteceu)"
          style={{
            width: `${schedPct}%`,
            background: 'repeating-linear-gradient(135deg, var(--color-ink-2) 0 2px, transparent 2px 5px)',
          }}
        />
      ) : null}
      {expected !== null ? (
        <span
          className="absolute -top-1 h-3.5 w-px bg-ink-3"
          style={{ left: `${Math.min(100, expected * 100)}%` }}
          title="Onde o gasto deveria estar hoje, se fosse distribuído pelo mês"
        />
      ) : null}
    </div>
  );
}

export function FitaAside({ onOpenLoan, onNewLoan }: { onOpenLoan: (loanId: string) => void; onNewLoan: () => void }) {
  const { overview, stale } = useOverview();

  if (!overview) {
    return <div className="card h-[560px] animate-pulse opacity-60" aria-busy="true" />;
  }

  const { totals, projection } = overview;
  const top = headline(overview);
  const expected = overview.isCurrentMonth ? overview.elapsedDays / overview.daysInMonth : null;
  const budgets = overview.categories
    .filter((c) => c.kind === 'EXPENSE' && c.budgetCents)
    .map((c) => ({ ...c, ratio: (c.totalCents + c.scheduledCents) / (c.budgetCents ?? 1) }))
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 4);

  return (
    <aside className={`card space-y-6 p-5 transition-opacity md:p-6 ${stale ? 'opacity-60' : ''}`} aria-label="Resumo do mês">
      <div className="flex justify-center">
        <MonthSeal overview={overview} size={232} />
      </div>

      <div className="text-center">
        <p className="eyebrow">{top.label}</p>
        <p className="mt-1 text-[2.6rem] leading-none font-semibold tracking-tight">{formatBRL(top.cents)}</p>
        <p className="mt-2 text-sm text-ink-2">{top.sub}</p>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-rule bg-rule">
        <div className="bg-sheet p-3">
          <dt className="eyebrow">Entrou</dt>
          <dd className="mt-1 font-mono text-[15px] text-in">+ {formatPlain(totals.incomeCents)}</dd>
          <dd className="mt-0.5 text-[11px]">
            <Delta
              now={totals.incomeCents}
              before={totals.previousToDate.incomeCents}
              goodWhenUp
              label={compareLabel(overview)}
              judge={canJudgeComparison(overview, totals.incomeCents, totals.previousToDate.incomeCents)}
            />
          </dd>
        </div>
        <div className="bg-sheet p-3">
          <dt className="eyebrow">Saiu</dt>
          <dd className="mt-1 font-mono text-[15px]">− {formatPlain(totals.expenseCents)}</dd>
          <dd className="mt-0.5 text-[11px]">
            <Delta
              now={totals.expenseCents}
              before={totals.previousToDate.expenseCents}
              goodWhenUp={false}
              label={compareLabel(overview)}
              judge={canJudgeComparison(overview, totals.expenseCents, totals.previousToDate.expenseCents)}
            />
          </dd>
          {totals.scheduled.expenseCents > 0 ? (
            <dd className="mt-1 text-[11px] text-ink-3">+ {formatPlain(totals.scheduled.expenseCents)} programado</dd>
          ) : null}
        </div>
      </dl>

      <AccountBlock overview={overview} />

      <LoansBlock onOpen={onOpenLoan} onNew={onNewLoan} />

      {projection ? (
        <div className="rounded-xl bg-paper/70 p-3 text-sm">
          <p className="eyebrow">Projeção para o fim do mês</p>
          <p className="mt-1.5 text-ink-2">
            <ProjectionSentence projection={projection} short={top.projected} />
          </p>
          <p className="mt-1 text-[11px] text-ink-3">
            <ProjectionBasis projection={projection} />
          </p>
        </div>
      ) : null}

      <div className="pb-1">
        <p className="eyebrow mb-2">Ritmo de gasto</p>
        <MiniPace overview={overview} />
      </div>

      {budgets.length > 0 ? (
        <div>
          <p className="eyebrow mb-3">Orçamentos mais apertados</p>
          <ul className="space-y-3">
            {budgets.map((b) => (
              <li key={b.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: paint(b.color) }} />
                    <span className="truncate">{b.name}</span>
                    {(() => {
                      const st = budgetStatus(b.totalCents, b.budgetCents ?? 1, expected, b.scheduledCents, canJudgeBudgetPace(overview, b.count));
                      return st.label ? <span className={`shrink-0 text-[11px] font-semibold ${st.tone}`}>· {st.label}</span> : null;
                    })()}
                  </span>
                  <span className="shrink-0 font-mono text-[12px] text-ink-2">
                    {formatPlain(b.totalCents)} <span className="text-ink-3">/ {formatPlain(b.budgetCents ?? 0)}</span>
                  </span>
                </div>
                <Meter spent={b.totalCents} budget={b.budgetCents ?? 1} expected={expected} scheduled={b.scheduledCents} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Link
        href="/painel"
        className="flex items-center justify-between rounded-xl border border-rule px-4 py-3 text-sm font-medium hover:border-ink-3"
      >
        Abrir painel completo <span aria-hidden="true">→</span>
      </Link>
    </aside>
  );
}

/** No celular, o resumo completo fica depois da fita; esta faixa dá o essencial no topo. */
export function MobileSummary() {
  const { overview } = useOverview();
  if (!overview) return null;
  const { totals } = overview;
  const top = headline(overview);
  return (
    <div className="card grid grid-cols-3 divide-x divide-rule-2 py-3 text-center lg:hidden">
      <div>
        <p className="eyebrow">{top.projected ? 'Projeção' : totals.netCents >= 0 ? 'Sobra' : 'Déficit'}</p>
        <p className="mt-1 font-mono text-[15px] font-semibold">
          {top.projected && (overview.projection?.netCents ?? 0) < 0 ? '− ' : ''}
          {formatPlain(top.cents)}
        </p>
      </div>
      <div>
        <p className="eyebrow">Entrou</p>
        <p className="mt-1 font-mono text-[15px] text-in">{formatPlain(totals.incomeCents)}</p>
      </div>
      <div>
        <p className="eyebrow">Saiu</p>
        <p className="mt-1 font-mono text-[15px]">{formatPlain(totals.expenseCents)}</p>
      </div>
    </div>
  );
}
