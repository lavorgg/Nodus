/**
 * Dinheiro sempre em CENTAVOS inteiros dentro do app. Reais só existem na
 * hora de mostrar (format*) ou de ler o que a pessoa digitou (parseAmount).
 */

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const plain = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** 123456 → "R$ 1.234,56" (espaço normal no lugar do NBSP, para copiar/colar limpo). */
export function formatBRL(cents: number): string {
  return brl.format(cents / 100).replace(/ /g, ' ');
}

/** 123456 → "1.234,56" */
export function formatPlain(cents: number): string {
  return plain.format(cents / 100);
}

/** Valor com sinal para a fita: "− 42,90" / "+ 7.250,00" (sinal de menos tipográfico). */
export function formatSigned(cents: number, kind: 'INCOME' | 'EXPENSE'): string {
  return `${kind === 'EXPENSE' ? '−' : '+'} ${formatPlain(cents)}`;
}

const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** Rótulo direto em gráfico: 69612 → "R$ 696"; 1234567 → "R$ 12,3 mil". */
export function formatShortBRL(cents: number): string {
  return Math.abs(cents) >= 1_000_000 ? `R$ ${compact.format(cents / 100)}` : `R$ ${whole.format(cents / 100)}`;
}

/** Eixos de gráfico: 250000 → "2,5 mil". */
export function formatCompact(cents: number): string {
  return compact.format(cents / 100);
}

export const MAX_CENTS = 10_000_000_000;

/**
 * Lê um valor digitado em pt-BR e devolve centavos, ou null.
 *   "42"        → 4200       "42,9"      → 4290
 *   "1.234,56"  → 123456     "1.234"     → 123400  (ponto + 3 dígitos = milhar)
 *   "12.5"      → 1250       (ponto + 1-2 dígitos = decimal, teclado numérico)
 *   "R$42,90"   → 4290       "1,5k"      → 150000
 */
export function parseAmount(token: string): number | null {
  let s = token.trim().toLowerCase().replace(/^r\$\s*/, '');
  let multiplier = 1;
  if (s.endsWith('k')) {
    multiplier = 1000;
    s = s.slice(0, -1);
  }
  if (!/^\d[\d.,]*$/.test(s)) return null;

  if (s.includes(',')) {
    // vírgula é o decimal; pontos são milhar
    if ((s.match(/,/g) ?? []).length > 1) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes('.')) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (!/^\d+\.\d{1,2}$/.test(s)) return null;
  }

  const value = Number(s) * multiplier;
  if (!Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}
