'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMonth } from '@/components/shell/MonthContext';
import { useToast } from '@/components/shell/Toaster';
import { useCards, useCategories, useMemoryIndex } from '@/hooks/use-data';
import { useLedger } from '@/hooks/use-ledger';
import { ApiError } from '@/lib/api';
import { monthName, monthShort, relativeDay } from '@/lib/dates';
import { formatBRL, formatPlain } from '@/lib/money';
import {
  MAX_INSTALLMENTS,
  parseEntry,
  resolveCard,
  resolveCategory,
  SOURCE_LABEL,
  suggestCards,
  suggestCategories,
} from '@/lib/quick-entry';
import { addMonthsToDate, splitInstallments, statementFor } from '@/lib/statements';
import { normalize } from '@/lib/text';
import type { Draft } from '@/lib/transaction-form';
import type { Card, Category } from '@/lib/types';
import { paint } from '@/lib/palette';

/** Token sob o cursor, para o autocompletar de #categoria e @cartão. */
function tokenAt(text: string, caret: number) {
  const start = text.lastIndexOf(' ', caret - 1) + 1;
  const endIdx = text.indexOf(' ', caret);
  const end = endIdx === -1 ? text.length : endIdx;
  return { start, end, token: text.slice(start, end) };
}

const slug = (name: string) => normalize(name).replace(/\s+/g, '-');

type Suggestion = { type: 'category'; item: Category } | { type: 'card'; item: Card };

interface QuickEntryProps {
  onCreated: (id: string) => void;
  /** Abre o formulário completo; com texto digitado, ele chega preenchido. */
  onOpenForm: (draft: Partial<Draft>) => void;
  /** Muda quando o formulário aberto daqui salvou: o texto levado para lá sai do campo. */
  clearSignal: number;
}

export function QuickEntry({ onCreated, onOpenForm, clearSignal }: QuickEntryProps) {
  const { today, month, setMonth } = useMonth();
  const { categories, isLoading: categoriesLoading } = useCategories();
  const { cards } = useCards();
  const memory = useMemoryIndex();
  const { create } = useLedger();
  const toast = useToast();

  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Enter apertado antes das categorias chegarem: guarda a intenção e envia
  // sozinho quando elas carregarem, em vez de acusar "sem categoria".
  const [queued, setQueued] = useState(false);
  // Texto que foi levado para o formulário. Só é limpo do campo se o
  // formulário salvar; cancelar o formulário mantém o que foi digitado.
  const sentToForm = useRef<string | null>(null);

  // Foco automático só com mouse/trackpad: no celular, abrir o teclado
  // sozinho ao entrar na página é invasivo.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, []);

  const parsed = useMemo(() => parseEntry(text, today), [text, today]);
  const resolution = useMemo(() => resolveCategory(parsed, categories, memory), [parsed, categories, memory]);
  const cardRes = useMemo(() => resolveCard(parsed, cards), [parsed, cards]);
  const card = cardRes.card;

  const examples = useMemo(() => {
    const base = ['42,90 mercado ontem', '+7250 salário dia 5', 'uber 23'];
    const first = cards[0];
    return first ? [...base, `89,90 farmácia @${slug(first.name)}`, `1200 tv 6x @${slug(first.name)}`] : [...base, '35 #rest almoço'];
  }, [cards]);

  const current = tokenAt(text, caret);
  const suggestions: Suggestion[] = useMemo(() => {
    if (current.token.startsWith('#')) {
      return suggestCategories(categories, current.token.slice(1), parsed.explicitKind)
        .slice(0, 6)
        .map((item) => ({ type: 'category' as const, item }));
    }
    if (current.token.startsWith('@')) {
      return suggestCards(cards, current.token.slice(1))
        .slice(0, 6)
        .map((item) => ({ type: 'card' as const, item }));
    }
    return [];
  }, [current.token, categories, cards, parsed.explicitKind]);
  const showSuggestions = suggestions.length > 0;

  useEffect(() => setHighlight(0), [current.token]);

  const accept = (s: Suggestion) => {
    const token = s.type === 'category' ? `#${slug(s.item.name)}` : `@${slug(s.item.name)}`;
    const next = `${text.slice(0, current.start)}${token} ${text.slice(current.end).trimStart()}`;
    setText(next);
    const pos = current.start + token.length + 1;
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  };

  const toggleKind = () => {
    const trimmed = text.trimStart();
    const sign = resolution.kind === 'EXPENSE' ? '+' : '-';
    const next = /^[+\-−]/.test(trimmed) ? sign + trimmed.slice(1) : `${sign}${trimmed}`;
    setText(next);
    inputRef.current?.focus();
  };

  /** Mensagem de erro do que foi digitado, ou null se dá para anotar. */
  const problem = (): string | null => {
    if (!parsed.amountCents) return 'Falta o valor. Ex.: 42,90 mercado';
    if (!resolution.category) return parsed.tag ? `Não achei a categoria "#${parsed.tag}".` : 'Crie uma categoria antes de lançar.';
    if (cardRes.unknown) return `Não achei o cartão "@${parsed.cardTag}". Cadastre em Cartões.`;
    if (parsed.installments) {
      if (!card) return 'Parcelas só no cartão: adicione @cartão.';
      if (resolution.kind === 'INCOME') return 'Parcelas só para despesas.';
      if (parsed.installments > MAX_INSTALLMENTS) return `Máximo de ${MAX_INSTALLMENTS} parcelas.`;
      if (parsed.amountCents < parsed.installments) return 'Valor pequeno demais para tantas parcelas.';
    }
    return null;
  };

  const submit = async () => {
    if (busy || !text.trim()) return;
    if (categories.length === 0 && categoriesLoading) {
      setQueued(true);
      return;
    }
    const issue = problem();
    if (issue || !resolution.category || !parsed.amountCents) {
      setError(issue);
      return;
    }

    const snapshot = text;
    const entry = {
      description: parsed.description || resolution.category.name,
      amountCents: parsed.amountCents,
      date: parsed.date,
      categoryId: resolution.category.id,
      kind: resolution.category.kind,
      cardId: card?.id ?? null,
      installments: parsed.installments,
    };

    // Limpa na hora: a próxima anotação pode começar enquanto esta salva.
    setText('');
    setError(null);
    setBusy(true);
    try {
      const { transaction, created } = await create(entry);
      onCreated(transaction.id);
      const target = entry.date.slice(0, 7);
      if (created > 1 && card) {
        const last = addMonthsToDate(entry.date, created - 1);
        toast.show(`${created} parcelas no ${card.name}, até a fatura de ${monthShort(statementFor(last, card), true)}.`);
      } else if (target !== month) {
        toast.show(`Anotado em ${monthName(target)}.`, { action: { label: 'Ver', onClick: () => setMonth(target) } });
      }
    } catch (err) {
      setText(snapshot); // nada do que foi digitado se perde
      toast.show(err instanceof ApiError ? err.message : 'Não foi possível anotar.', { tone: 'error' });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  useEffect(() => {
    if (!clearSignal) return;
    // Captura antes de zerar: o atualizador do setText roda depois.
    const sent = sentToForm.current;
    sentToForm.current = null;
    if (sent !== null) setText((t) => (t === sent ? '' : t));
  }, [clearSignal]);

  /** Leva o que já foi entendido do texto para o formulário (nada é redigitado). */
  const openForm = () => {
    const draft: Partial<Draft> = {};
    if (text.trim()) {
      sentToForm.current = text;
      draft.kind = resolution.kind;
      draft.date = parsed.date;
      if (parsed.amountCents) draft.amount = formatPlain(parsed.amountCents);
      if (resolution.category) draft.categoryId = resolution.category.id;
      if (card) {
        draft.cardId = card.id;
        if (parsed.installments && parsed.installments <= MAX_INSTALLMENTS) draft.installments = parsed.installments;
      }
      if (parsed.description) draft.description = parsed.description;
    } else {
      sentToForm.current = null;
    }
    setError(null);
    onOpenForm(draft);
  };

  useEffect(() => {
    if (queued && categories.length > 0) {
      setQueued(false);
      void submit();
    }
    // submit é recriada a cada render; o gatilho real é a chegada das categorias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, categories.length]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setHighlight((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
      return;
    }
    if (showSuggestions && (e.key === 'Tab' || e.key === 'Enter')) {
      const pick = suggestions[highlight];
      if (pick) {
        e.preventDefault();
        accept(pick);
        return;
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    }
    if (e.key === 'Escape') {
      if (text) setText('');
      else inputRef.current?.blur();
      setError(null);
    }
  };

  const isExpense = resolution.kind === 'EXPENSE';
  const hasText = text.trim().length > 0;
  const parcels =
    parsed.installments && parsed.amountCents && parsed.amountCents >= parsed.installments
      ? splitInstallments(parsed.amountCents, parsed.installments)
      : null;

  return (
    <section
      aria-label="Novo lançamento"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-sheet/95 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:z-auto md:rounded-[14px] md:border md:bg-sheet md:p-0 md:shadow-[var(--shadow-card)] md:backdrop-blur-none"
    >
      <div className="flex flex-col-reverse md:flex-col">
        <div className="relative flex items-center gap-2 md:gap-3 md:px-4 md:py-3">
          <button
            type="button"
            onClick={toggleKind}
            title={isExpense ? 'Despesa — clique para virar receita' : 'Receita — clique para virar despesa'}
            aria-label={isExpense ? 'Tipo: despesa. Trocar para receita' : 'Tipo: receita. Trocar para despesa'}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl font-mono text-xl font-semibold transition-colors ${
              isExpense ? 'bg-out-soft text-out' : 'bg-in-soft text-in'
            }`}
          >
            {isExpense ? '−' : '+'}
          </button>

          <input
            id="quick-entry"
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
              setError(null);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={onKeyDown}
            placeholder="42,90 mercado ontem"
            role="combobox"
            aria-label="Escreva o lançamento: valor, descrição, data, #categoria, @cartão"
            aria-describedby="quick-entry-preview"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls="quick-entry-suggestions"
            aria-activedescendant={showSuggestions ? `quick-entry-option-${highlight}` : undefined}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[16px] text-ink outline-none placeholder:text-ink-3 md:text-lg"
          />

          <button
            type="button"
            onClick={() => void submit()}
            disabled={!hasText || busy}
            className="h-10 shrink-0 rounded-xl bg-ink px-3 text-sm font-semibold text-paper transition-opacity disabled:opacity-30 md:px-4"
          >
            Anotar <span className="hidden opacity-60 md:inline">↵</span>
          </button>

          <button
            type="button"
            onClick={openForm}
            aria-label="Novo lançamento"
            title={hasText ? 'Continuar no formulário (descrição, forma de pagamento, observação)' : 'Novo lançamento pelo formulário  n'}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-rule text-sm font-semibold text-ink-2 transition-colors hover:border-ink-3 hover:text-ink md:flex md:w-auto md:gap-2 md:px-3.5"
          >
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" aria-hidden="true">
              <rect x="3.5" y="2.5" width="13" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M6.5 7h7M6.5 10h7M6.5 13h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="hidden md:inline">Novo lançamento</span>
          </button>

          {showSuggestions ? (
            <ul
              id="quick-entry-suggestions"
              role="listbox"
              className="card animate-rise absolute bottom-full left-12 z-30 mb-2 w-64 p-1 md:top-full md:bottom-auto md:left-16 md:mt-1 md:mb-0"
            >
              {suggestions.map((s, i) => (
                <li
                  key={s.item.id}
                  id={`quick-entry-option-${i}`}
                  role="option"
                  aria-selected={i === highlight}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    accept(s);
                  }}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${i === highlight ? 'bg-rule-2' : ''}`}
                >
                  {s.type === 'card' ? (
                    <span className="h-2.5 w-3.5 rounded-[3px]" style={{ background: paint(s.item.color) }} />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: paint(s.item.color) }} />
                  )}
                  <span className="flex-1">{s.item.name}</span>
                  <span className="text-xs text-ink-3">
                    {s.type === 'card' ? `fecha dia ${s.item.closingDay}` : s.item.kind === 'EXPENSE' ? 'despesa' : 'receita'}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div
          id="quick-entry-preview"
          aria-live="polite"
          className={`${hasText || error ? 'flex' : 'hidden md:flex'} min-h-9 flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-2 text-[13px] md:border-t md:border-rule-2 md:px-4 md:py-2.5`}
        >
          {queued ? (
            <span className="text-ink-2">Carregando suas categorias… o lançamento será enviado em seguida.</span>
          ) : error ? (
            <span className="font-medium text-out">{error}</span>
          ) : hasText ? (
            <>
              <span className={`eyebrow ${isExpense ? 'text-out!' : 'text-in!'}`}>{isExpense ? 'Despesa' : 'Receita'}</span>
              <span className={`font-mono ${parsed.amountCents ? 'text-ink' : 'text-ink-3'}`}>
                {parcels ? `${parcels.length}× ${formatBRL(parcels[parcels.length - 1]!)}` : parsed.amountCents ? formatBRL(parsed.amountCents) : 'R$ —'}
              </span>
              {resolution.category ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: paint(resolution.category.color) }} />
                  <span className="font-medium">{resolution.category.name}</span>
                  <span className="text-ink-3">{SOURCE_LABEL[resolution.source]}</span>
                </span>
              ) : (
                <span className="text-out">categoria?</span>
              )}
              {card ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-3 rounded-[2px]" style={{ background: paint(card.color) }} />
                  <span className="font-medium">{card.name}</span>
                  <span className="text-ink-3">fatura de {monthShort(statementFor(parsed.date, card))}</span>
                </span>
              ) : cardRes.unknown ? (
                <span className="text-out">cartão “@{parsed.cardTag}”?</span>
              ) : parsed.installments ? (
                <span className="text-out">parcelas pedem @cartão</span>
              ) : (
                <span className="text-ink-3">da conta</span>
              )}
              <span className="text-ink-2">{relativeDay(parsed.date, today)}</span>
              {parsed.description ? <span className="truncate text-ink-3">“{parsed.description}”</span> : null}
            </>
          ) : (
            <span className="hidden text-ink-3 md:inline">
              Experimente:
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setText(ex);
                    inputRef.current?.focus();
                  }}
                  className="ml-3 font-mono text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink-3"
                >
                  {ex}
                </button>
              ))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
