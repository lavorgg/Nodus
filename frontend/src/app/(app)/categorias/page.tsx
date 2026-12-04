'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { budgetStatus, Meter } from '@/components/fita/FitaAside';
import { canJudgeBudgetPace } from '@/lib/pace';
import { useMonth } from '@/components/shell/MonthContext';
import { useToast } from '@/components/shell/Toaster';
import { keys, useCategories, useOverview, useRefreshLedger } from '@/hooks/use-data';
import { api, ApiError } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { formatPlain, parseAmount } from '@/lib/money';
import { NEUTRAL, paint, PALETTE } from '@/lib/palette';
import type { Category, Kind } from '@/lib/types';

const input =
  'h-9 rounded-lg border border-transparent bg-transparent px-2 text-[15px] outline-none transition-colors hover:border-rule focus:border-accent focus:bg-sheet';

function useCategoryActions() {
  const { mutate } = useSWRConfig();
  const refresh = useRefreshLedger();
  const toast = useToast();

  const fail = (err: unknown) => toast.show(err instanceof ApiError ? err.message : 'Algo deu errado.', { tone: 'error' });

  return {
    async patch(id: string, changes: Partial<Pick<Category, 'name' | 'color' | 'budgetCents'>>) {
      try {
        await api(`/categories/${id}`, { method: 'PATCH', json: changes });
        await mutate(keys.categories);
        void refresh();
        return true;
      } catch (err) {
        fail(err);
        await mutate(keys.categories);
        return false;
      }
    },
    async create(body: { name: string; kind: Kind; color: string; budgetCents: number | null }) {
      try {
        await api('/categories', { method: 'POST', json: body });
        await mutate(keys.categories);
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    async remove(c: Category) {
      try {
        await api(`/categories/${c.id}`, { method: 'DELETE' });
        await mutate(keys.categories);
        toast.show(`"${c.name}" excluída.`);
      } catch (err) {
        fail(err);
      }
    },
    async merge(c: Category, target: Category) {
      try {
        const res = await api<{ moved: number }>(`/categories/${c.id}/merge`, { method: 'POST', json: { targetId: target.id } });
        await mutate(keys.categories);
        void refresh();
        toast.show(`${res.moved} lançamento(s) movidos para "${target.name}".`);
      } catch (err) {
        fail(err);
      }
    },
  };
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Trocar cor"
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-lg hover:bg-rule-2"
      >
        <span className="h-4 w-4 rounded-full ring-2 ring-sheet" style={{ background: paint(value) }} />
      </button>
      {open ? (
        <div className="card animate-rise absolute top-full left-0 z-30 mt-1 grid grid-cols-5 gap-1.5 p-2">
          {[...PALETTE, NEUTRAL].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Cor ${c}`}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className={`h-7 w-7 rounded-full ${c.toLowerCase() === value.toLowerCase() ? 'ring-2 ring-ink ring-offset-2 ring-offset-sheet' : ''}`}
              style={{ background: paint(c) }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Row({
  c,
  siblings,
  spent,
  scheduled,
  expected,
  judgePace,
}: {
  c: Category;
  siblings: Category[];
  spent: number;
  scheduled: number;
  expected: number | null;
  judgePace: boolean;
}) {
  const actions = useCategoryActions();
  const [name, setName] = useState(c.name);
  const [budget, setBudget] = useState(c.budgetCents ? formatPlain(c.budgetCents) : '');
  const [merging, setMerging] = useState(false);

  useEffect(() => setName(c.name), [c.name]);
  useEffect(() => setBudget(c.budgetCents ? formatPlain(c.budgetCents) : ''), [c.budgetCents]);

  const saveName = () => {
    const next = name.trim();
    if (!next) return setName(c.name);
    if (next !== c.name) void actions.patch(c.id, { name: next });
  };
  const saveBudget = () => {
    const cents = budget.trim() ? parseAmount(budget) : null;
    if (budget.trim() && !cents) return setBudget(c.budgetCents ? formatPlain(c.budgetCents) : '');
    if (cents !== c.budgetCents) void actions.patch(c.id, { budgetCents: cents });
  };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  const st = c.budgetCents ? budgetStatus(spent, c.budgetCents, expected, scheduled, judgePace) : null;

  const action =
    c.transactionCount === 0 ? (
      <button
        type="button"
        onClick={() => void actions.remove(c)}
        className="rounded-lg px-2.5 py-1.5 text-[13px] text-ink-3 hover:bg-out-soft hover:text-out"
      >
        Excluir
      </button>
    ) : merging ? (
      <select
        autoFocus
        className="h-9 max-w-40 rounded-lg border border-rule bg-sheet px-2 text-[13px]"
        defaultValue=""
        onBlur={() => setMerging(false)}
        onChange={(e) => {
          const target = siblings.find((s) => s.id === e.target.value);
          setMerging(false);
          if (target) void actions.merge(c, target);
        }}
        aria-label={`Mesclar ${c.name} em outra categoria`}
      >
        <option value="" disabled>
          Mover para…
        </option>
        {siblings
          .filter((s) => s.id !== c.id)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
    ) : (
      <button
        type="button"
        onClick={() => setMerging(true)}
        title="Move os lançamentos para outra categoria e remove esta"
        className="rounded-lg px-2.5 py-1.5 text-[13px] text-ink-3 hover:bg-rule-2 hover:text-ink"
      >
        Mesclar…
      </button>
    );

  // Celular: [cor · nome · ação] numa linha, medidor e orçamento embaixo.
  // Desktop: o wrapper vira `contents` e tudo entra numa grade de 5 colunas
  // (a ação vai para o fim com `order-last`).
  return (
    <li className="grid gap-2 border-b border-rule-2 py-3 last:border-0 md:grid-cols-[auto_minmax(0,1fr)_170px_150px_88px] md:items-center md:gap-x-4">
      <div className="flex min-w-0 items-center gap-1 md:contents">
        <ColorPicker value={c.color} onChange={(color) => void actions.patch(c.id, { color })} />
        <div className="min-w-0 flex-1">
          <input
            className={`${input} w-full font-medium`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={enter}
            aria-label={`Nome da categoria ${c.name}`}
            maxLength={40}
          />
          <p className="px-2 text-[12px] text-ink-3">
            {c.transactionCount} lançamento{c.transactionCount === 1 ? '' : 's'}
            {st?.label ? <span className={`font-semibold ${st.tone}`}> · {st.label}</span> : null}
          </p>
        </div>
        <div className="flex shrink-0 justify-end md:order-last">{action}</div>
      </div>

      {c.kind === 'EXPENSE' ? (
        <div className="grid gap-1.5 pl-10 md:pl-0">
          <div className="flex items-baseline justify-between font-mono text-[12px] text-ink-2">
            <span>
              {formatPlain(spent)}
              {scheduled > 0 ? <span className="text-ink-3"> + {formatPlain(scheduled)} prog.</span> : null}
            </span>
            <span className="text-ink-3">{c.budgetCents ? `de ${formatPlain(c.budgetCents)}` : 'sem orçamento'}</span>
          </div>
          {c.budgetCents ? <Meter spent={spent} budget={c.budgetCents} expected={expected} scheduled={scheduled} /> : <div className="h-1.5 rounded-full bg-rule-2" />}
        </div>
      ) : (
        <div className="pl-12 font-mono text-[12px] text-ink-2 md:pl-0">
          {spent > 0 ? <span className="text-in">+ {formatPlain(spent)}</span> : <span className="text-ink-3">nada recebido</span>}
        </div>
      )}

      {c.kind === 'EXPENSE' ? (
        <label className="flex items-center gap-1 pl-10 text-[12px] text-ink-3 md:pl-0">
          R$
          <input
            className={`${input} w-full font-mono`}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            onBlur={saveBudget}
            onKeyDown={enter}
            placeholder="orçamento/mês"
            inputMode="decimal"
            aria-label={`Orçamento mensal de ${c.name}`}
          />
        </label>
      ) : (
        <div className="hidden md:block" />
      )}
    </li>
  );
}

function NewCategory({ kind, used }: { kind: Kind; used: string[] }) {
  const actions = useCategoryActions();
  const nextColor = PALETTE.find((c) => !used.includes(c.toLowerCase())) ?? NEUTRAL;
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(nextColor);
  const [budget, setBudget] = useState('');

  useEffect(() => setColor(nextColor), [nextColor]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await actions.create({
      name: name.trim(),
      kind,
      color,
      budgetCents: kind === 'EXPENSE' && budget.trim() ? parseAmount(budget) : null,
    });
    if (ok) {
      setName('');
      setBudget('');
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-rule p-2">
      <ColorPicker value={color} onChange={setColor} />
      <input
        className={`${input} min-w-40 flex-1 border-rule!`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={kind === 'EXPENSE' ? 'Nova categoria de despesa' : 'Nova categoria de receita'}
        maxLength={40}
        aria-label="Nome da nova categoria"
      />
      {kind === 'EXPENSE' ? (
        <input
          className={`${input} w-36 border-rule! font-mono`}
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          placeholder="orçamento"
          inputMode="decimal"
          aria-label="Orçamento mensal da nova categoria"
        />
      ) : null}
      <button type="submit" disabled={!name.trim()} className="h-9 rounded-lg bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-30">
        Criar
      </button>
    </form>
  );
}

export default function CategoriasPage() {
  const { categories, isLoading } = useCategories();
  const { overview } = useOverview();
  const { month, isCurrent } = useMonth();

  useEffect(() => {
    document.title = 'Categorias · Nodus';
  }, []);

  const spentById = useMemo(() => new Map((overview?.categories ?? []).map((c) => [c.id, c.totalCents])), [overview]);
  const scheduledById = useMemo(() => new Map((overview?.categories ?? []).map((c) => [c.id, c.scheduledCents])), [overview]);
  const countById = useMemo(() => new Map((overview?.categories ?? []).map((c) => [c.id, c.count])), [overview]);
  const expected = isCurrent && overview ? overview.elapsedDays / overview.daysInMonth : null;
  const groups: [Kind, string, string][] = [
    ['EXPENSE', 'Despesas', `Gasto em ${monthLabel(month)} e orçamento mensal`],
    ['INCOME', 'Receitas', `Recebido em ${monthLabel(month)}`],
  ];

  if (isLoading && categories.length === 0) return <div className="card h-96 animate-pulse opacity-60" />;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Categorias</h1>
          <p className="mt-1 text-sm text-ink-2">
            Clique no nome, na cor ou no orçamento para editar. No lançamento rápido, use <span className="font-mono">#nome</span> para
            escolher uma.
          </p>
        </div>
      </header>

      {groups.map(([kind, title, subtitle]) => {
        const list = categories.filter((c) => c.kind === kind);
        return (
          <section key={kind} className="card p-4 md:p-6" aria-labelledby={`g-${kind}`}>
            <div className="mb-2 flex items-baseline gap-3">
              <h2 id={`g-${kind}`} className="text-[15px] font-semibold">
                {title}
              </h2>
              <span className="text-[13px] text-ink-3">{subtitle}</span>
            </div>
            <ul>
              {list.map((c) => (
                <Row
                  key={c.id}
                  c={c}
                  siblings={list}
                  spent={spentById.get(c.id) ?? 0}
                  scheduled={scheduledById.get(c.id) ?? 0}
                  expected={expected}
                  judgePace={!!overview && canJudgeBudgetPace(overview, countById.get(c.id) ?? 0)}
                />
              ))}
            </ul>
            <NewCategory kind={kind} used={list.map((c) => c.color.toLowerCase())} />
          </section>
        );
      })}
    </div>
  );
}
