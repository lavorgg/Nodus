/**
 * Lançamento rápido: transforma uma frase em um lançamento.
 *
 *   "42,90 mercado ontem"        → despesa · R$ 42,90 · Mercado · ontem
 *   "+7250 salário dia 5"        → receita · R$ 7.250 · Salário · dia 5
 *   "uber 23"                    → despesa · R$ 23 · Transporte (aprendido do histórico)
 *   "1,2k presente #compras 12/10" → despesa · R$ 1.200 · Compras · 12/10
 *   "89,90 farmácia @nubank"     → despesa no cartão Nubank (cai na fatura certa)
 *   "3000 notebook 10x @nubank"  → 10 parcelas de R$ 300, uma por fatura
 *
 * Regras (as mesmas mostradas no "?" do app):
 *  - Valor: o primeiro número "forte" (com vírgula, R$ ou sinal); senão o primeiro número.
 *  - Tipo: "+" é receita, "-" é despesa. Sem sinal, o tipo vem da categoria
 *    reconhecida (salário → receita); sem pista nenhuma, despesa.
 *  - Data: hoje | ontem | anteontem | seg…dom | dia 5 | 05/10 | 05/10/26. Padrão: hoje.
 *  - Categoria: #tag explícita > histórico da descrição > nome de categoria
 *    citado na frase > "Outros".
 *  - Cartão: @nome (basta o começo). Sem @, saiu da conta.
 *  - Parcelas: "10x" (2 a 48), só no cartão; o valor digitado é o TOTAL.
 *  - O que sobra vira a descrição.
 *
 * Funções puras: nada de React, nada de relógio implícito (o "hoje" é parâmetro).
 */
import { addDays, addMonths, daysInMonth, isValidDate, weekdayOf } from './dates';
import { parseAmount } from './money';
import { capitalize, normalize } from './text';
import type { Card, Category, Kind, MemoryEntry } from './types';

export const MAX_INSTALLMENTS = 48;

export interface ParsedEntry {
  amountCents: number | null;
  explicitKind: Kind | null;
  date: string;
  /** Data veio de uma palavra digitada (e não do padrão "hoje")? */
  dateExplicit: boolean;
  description: string;
  /** Texto depois de "#", normalizado. */
  tag: string | null;
  /** Texto depois de "@", normalizado (cartão). */
  cardTag: string | null;
  /** "10x" → 10. null = à vista. */
  installments: number | null;
}

const WEEKDAY_TOKENS: Record<string, number> = {
  dom: 0, domingo: 0,
  seg: 1, segunda: 1, 'segunda-feira': 1,
  ter: 2, terca: 2, 'terca-feira': 2,
  qua: 3, quarta: 3, 'quarta-feira': 3,
  qui: 4, quinta: 4, 'quinta-feira': 4,
  sex: 5, sexta: 5, 'sexta-feira': 5,
  sab: 6, sabado: 6,
};

const AMOUNT_RE = /^([+-]|−)?(r\$)?(\d[\d.,]*k?)$/i;

/** "seg" = a segunda-feira mais recente, incluindo hoje. */
function lastWeekday(target: number, today: string): string {
  const back = (weekdayOf(today) - target + 7) % 7;
  return addDays(today, -back);
}

/** "dia 28": deste mês se já passou; se ainda vai chegar, do mês anterior (lançamos o passado). */
function dayOfMonth(day: number, today: string): string | null {
  const month = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));
  const useMonth = day <= todayDay ? month : addMonths(month, -1);
  if (day < 1 || day > daysInMonth(useMonth)) return null;
  return `${useMonth}-${String(day).padStart(2, '0')}`;
}

/** "05/10", "5/10/26", "05/10/2026" */
function slashDate(token: string, today: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(token);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (y < 100) y += 2000;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidDate(iso) ? iso : null;
}

export function parseEntry(input: string, today: string): ParsedEntry {
  let tokens = input.trim().split(/\s+/).filter(Boolean);

  // Junta "R$ 42" e "+ 42" num token só.
  const merged: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i]!;
    const next = tokens[i + 1];
    if (next && /^(r\$|[+\-−])$/i.test(t) && /^\d/.test(next)) {
      merged.push(t + next);
      i += 1;
    } else {
      merged.push(t);
    }
  }
  tokens = merged;

  // 1) Data — antes do valor, para "dia 5" não virar R$ 5.
  let date = today;
  let dateExplicit = false;
  for (let i = 0; i < tokens.length && !dateExplicit; i += 1) {
    const raw = tokens[i]!;
    const t = normalize(raw).replace(/[.,;]$/, '');
    let found: string | null = null;
    let consumed = 1;

    if (t === 'hoje') found = today;
    else if (t === 'ontem') found = addDays(today, -1);
    else if (t === 'anteontem') found = addDays(today, -2);
    else if (t in WEEKDAY_TOKENS) found = lastWeekday(WEEKDAY_TOKENS[t]!, today);
    else if (t === 'dia' && tokens[i + 1] && /^\d{1,2}$/.test(tokens[i + 1]!)) {
      found = dayOfMonth(Number(tokens[i + 1]), today);
      consumed = 2;
    } else found = slashDate(t, today);

    if (found) {
      date = found;
      dateExplicit = true;
      tokens.splice(i, consumed);
    }
  }

  // 2) Tags (#mercado, @nubank). A primeira de cada vale; todas saem da descrição.
  let tag: string | null = null;
  let cardTag: string | null = null;
  tokens = tokens.filter((t) => {
    if (t.startsWith('#') && t.length > 1) {
      tag ??= normalize(t.slice(1).replace(/[-_]/g, ' '));
      return false;
    }
    if (t.startsWith('@') && t.length > 1) {
      cardTag ??= normalize(t.slice(1).replace(/[-_]/g, ' '));
      return false;
    }
    return true;
  });

  // 3) Parcelas: "10x" (e um "em" logo antes, de "em 10x", sai junto).
  let installments: number | null = null;
  for (let i = 0; i < tokens.length; i += 1) {
    const m = /^(\d{1,2})x$/i.exec(tokens[i]!);
    if (m && Number(m[1]) >= 1) {
      const n = Number(m[1]);
      installments = n >= 2 ? n : null; // "1x" = à vista
      const start = i > 0 && normalize(tokens[i - 1]!) === 'em' ? i - 1 : i;
      tokens.splice(start, i - start + 1);
      break;
    }
  }

  // 4) Valor. Prefere token "forte" (sinal, R$ ou vírgula decimal).
  let amountCents: number | null = null;
  let explicitKind: Kind | null = null;
  const candidates = tokens
    .map((t, index) => ({ t, index, m: AMOUNT_RE.exec(t) }))
    .filter((c) => c.m && parseAmount(c.m[3]!) !== null);
  const strong = candidates.find((c) => c.m![1] || c.m![2] || c.t.includes(','));
  const chosen = strong ?? candidates[0];
  if (chosen) {
    const sign = chosen.m![1];
    amountCents = parseAmount(chosen.m![3]!);
    if (sign === '+') explicitKind = 'INCOME';
    else if (sign === '-' || sign === '−') explicitKind = 'EXPENSE';
    tokens.splice(chosen.index, 1);
  }

  return {
    amountCents,
    explicitKind,
    date,
    dateExplicit,
    description: capitalize(tokens.join(' ').trim()),
    tag,
    cardTag,
    installments,
  };
}

/** Cartões que combinam com um @prefixo, melhor primeiro. */
export function suggestCards(cards: Card[], query: string): Card[] {
  const q = normalize(query);
  return cards
    .map((c) => {
      const name = normalize(c.name);
      const score = !q ? 1 : name === q ? 3 : name.startsWith(q) ? 2 : name.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : 0;
      return { c, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
}

export interface CardResolution {
  card: Card | null;
  /** Escreveu @algo que não é nenhum cartão. */
  unknown: boolean;
}

export function resolveCard(parsed: ParsedEntry, cards: Card[]): CardResolution {
  if (!parsed.cardTag) return { card: null, unknown: false };
  const card = suggestCards(cards, parsed.cardTag)[0] ?? null;
  return { card, unknown: !card };
}

// ---------------------------------------------------------------------------

export type ResolutionSource = 'tag' | 'memory' | 'name' | 'fallback' | 'none';

export interface Resolution {
  category: Category | null;
  kind: Kind;
  source: ResolutionSource;
}

export interface MemoryIndex {
  exact: Map<string, string>;
  firstWord: Map<string, string>;
}

/** Indexa o histórico (já vem do mais recente para o mais antigo). */
export function buildMemoryIndex(memory: MemoryEntry[]): MemoryIndex {
  const exact = new Map<string, string>();
  const firstWord = new Map<string, string>();
  for (const m of memory) {
    const key = normalize(m.description);
    if (!key) continue;
    if (!exact.has(key)) exact.set(key, m.categoryId);
    const first = key.split(/\s+/)[0]!;
    if (first.length >= 3 && !firstWord.has(first)) firstWord.set(first, m.categoryId);
  }
  return { exact, firstWord };
}

function matchesTag(category: Category, tag: string): number {
  const name = normalize(category.name);
  if (name === tag) return 3;
  if (name.startsWith(tag)) return 2;
  if (name.split(/\s+/).some((w) => w.startsWith(tag))) return 1;
  return 0;
}

/** Categorias que combinam com uma tag, melhor primeiro. Usado no autocompletar. */
export function suggestCategories(categories: Category[], tag: string, kind: Kind | null = null): Category[] {
  const q = normalize(tag);
  return categories
    .filter((c) => (kind ? c.kind === kind : true))
    .map((c) => ({ c, score: q ? matchesTag(c, q) : 1 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.c.kind === b.c.kind ? 0 : a.c.kind === 'EXPENSE' ? -1 : 1))
    .map((x) => x.c);
}

export function resolveCategory(parsed: ParsedEntry, categories: Category[], memory: MemoryIndex): Resolution {
  const wanted = parsed.explicitKind;
  const compatible = (c: Category | undefined | null): c is Category => !!c && (!wanted || c.kind === wanted);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const done = (category: Category, source: ResolutionSource): Resolution => ({
    category,
    kind: wanted ?? category.kind,
    source,
  });

  // 1. #tag explícita
  if (parsed.tag) {
    const hit = suggestCategories(categories, parsed.tag, wanted)[0];
    return hit ? done(hit, 'tag') : { category: null, kind: wanted ?? 'EXPENSE', source: 'none' };
  }

  const desc = normalize(parsed.description);

  // 2. histórico: descrição idêntica, depois primeira palavra
  if (desc) {
    const exact = byId.get(memory.exact.get(desc) ?? '');
    if (compatible(exact)) return done(exact, 'memory');
    const first = desc.split(/\s+/)[0]!;
    const byFirst = byId.get(memory.firstWord.get(first) ?? '');
    if (compatible(byFirst)) return done(byFirst, 'memory');
  }

  // 3. nome de categoria citado na frase ("mercado", "salário")
  if (desc) {
    const words = desc.split(/\s+/).filter((w) => w.length >= 3);
    for (const c of categories) {
      if (!compatible(c)) continue;
      const name = normalize(c.name);
      if (name === 'outros') continue;
      if (words.some((w) => w === name || (w.length >= 4 && name.startsWith(w)) || name.split(/\s+/).includes(w))) {
        return done(c, 'name');
      }
    }
  }

  // 4. "Outros" do tipo
  const kind = wanted ?? 'EXPENSE';
  const ofKind = categories.filter((c) => c.kind === kind);
  const fallback = ofKind.find((c) => normalize(c.name) === 'outros') ?? ofKind[0];
  return fallback ? done(fallback, 'fallback') : { category: null, kind, source: 'none' };
}

/** Texto de por que a categoria foi escolhida — mostrado na prévia. */
export const SOURCE_LABEL: Record<ResolutionSource, string> = {
  tag: 'pela #tag',
  memory: 'pelo histórico',
  name: 'pelo nome',
  fallback: 'padrão',
  none: '',
};
