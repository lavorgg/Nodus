'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFilter } from '@/components/shell/FilterContext';
import { useCards, useCategories } from '@/hooks/use-data';
import { MAX_FILTER_CATEGORIES, paidWithOptions, reconcileFilter } from '@/lib/filters';
import type { PaidWith } from '@/lib/types';
import { paint } from '@/lib/palette';

const control =
  'h-9 rounded-lg border border-rule bg-paper/50 px-3 text-sm text-ink outline-none transition-colors hover:border-ink-3 focus-visible:border-accent';

/**
 * Filtro de DESPESAS do Painel e da Fita: categorias (várias, lado a lado,
 * até 6) e "pago com" (uma escolha). O mesmo filtro vale nas duas telas.
 */
export function FilterBar({ context }: { context: 'painel' | 'fita' }) {
  const { filter, active, setFilter, toggleCategory, setPaidWith, clear } = useFilter();
  const { categories, byId, isLoading: categoriesLoading } = useCategories();
  const { cards, isLoading: cardsLoading } = useCards();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const ids = useId();

  // Categoria excluída/mesclada ou cartão excluído saem do filtro guardado.
  useEffect(() => {
    if (categoriesLoading || cardsLoading) return;
    const next = reconcileFilter(filter, categories, cards);
    if (next !== filter) setFilter(next);
  }, [filter, categories, cards, categoriesLoading, cardsLoading, setFilter]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!panelRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const expense = categories.filter((c) => c.kind === 'EXPENSE');
  const full = filter.categoryIds.length >= MAX_FILTER_CATEGORIES;
  const count = filter.categoryIds.length;

  return (
    <section
      aria-label="Filtrar despesas"
      className={`card relative flex flex-wrap items-center gap-2 px-3 py-2.5 md:px-4 ${active ? 'border-accent/60' : ''}`}
    >
      <span className="eyebrow mr-1">Filtrar despesas</span>

      {/* Celular: a lista abre na largura da barra (presa à barra); desktop: sob o botão. */}
      <div className="md:relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={`${ids}-cats`}
          className={`${control} inline-flex items-center gap-2 font-medium`}
        >
          Categorias
          {count ? <span className="rounded-full bg-ink px-1.5 font-mono text-[11px] text-paper">{count}</span> : null}
          <span aria-hidden="true" className="text-ink-3">
            ▾
          </span>
        </button>
        {open ? (
          <div
            ref={panelRef}
            id={`${ids}-cats`}
            className="card animate-rise absolute inset-x-2 top-full z-40 mt-1 p-2 md:inset-x-auto md:top-auto md:left-0 md:mt-2 md:w-72"
          >
            <fieldset>
              <legend className="px-2 pt-1 pb-2 text-[12px] text-ink-3">
                Até {MAX_FILTER_CATEGORIES} de uma vez. Cada uma aparece separada, nunca somada.
              </legend>
              <ul className="max-h-[min(18rem,55dvh)] overflow-y-auto">
                {expense.map((c) => {
                  const checked = filter.categoryIds.includes(c.id);
                  return (
                    <li key={c.id}>
                      <label
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-rule-2 ${
                          !checked && full ? 'cursor-not-allowed opacity-50' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && full}
                          onChange={() => toggleCategory(c.id)}
                          className="h-4 w-4 accent-[var(--color-ink)]"
                        />
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: paint(c.color) }} aria-hidden="true" />
                        <span className="truncate">{c.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <div className="mt-1 flex justify-end border-t border-rule-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className="h-8 rounded-lg bg-ink px-3 text-sm font-semibold text-paper"
              >
                Pronto
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <label className="sr-only" htmlFor={`${ids}-pago`}>
        Pago com
      </label>
      <select
        id={`${ids}-pago`}
        value={filter.paidWith ?? ''}
        onChange={(e) => setPaidWith((e.target.value || null) as PaidWith | null)}
        className={`${control} max-w-[14rem] font-medium`}
      >
        <option value="">Pago com: qualquer</option>
        {paidWithOptions(cards).map((g) => (
          <optgroup key={g.group} label={g.group}>
            {g.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>

      {filter.categoryIds.length ? (
        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Categorias no filtro">
          {filter.categoryIds.map((id) => {
            const c = byId.get(id);
            if (!c) return null;
            return (
              <li key={id}>
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-rule bg-sheet pr-1 pl-2.5 text-[13px] font-medium">
                  <span className="h-2 w-2 rounded-full" style={{ background: paint(c.color) }} aria-hidden="true" />
                  {c.name}
                  <button
                    type="button"
                    onClick={() => toggleCategory(id)}
                    aria-label={`Tirar ${c.name} do filtro`}
                    className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-rule-2 hover:text-ink"
                  >
                    ×
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {active ? (
        <button type="button" onClick={clear} className="ml-auto h-9 rounded-lg px-3 text-sm font-medium text-ink-2 underline-offset-4 hover:underline">
          Limpar filtros
        </button>
      ) : (
        <span className="ml-auto hidden text-[12px] text-ink-3 md:inline">
          {context === 'painel' ? 'Escolha categorias ou um meio de pagamento' : 'Vale aqui e no Painel'}
        </span>
      )}
    </section>
  );
}
