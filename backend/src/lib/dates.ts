/**
 * Utilitários de data de CALENDÁRIO ("YYYY-MM-DD" e "YYYY-MM").
 *
 * Toda aritmética usa Date.UTC: datas de calendário não têm fuso, e misturar
 * o fuso do servidor (UTC num container) com o do usuário (UTC-3) é exatamente
 * o bug de "lançou dia 6, apareceu dia 5". Nada aqui depende de TZ do processo.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(value: string): boolean {
  return MONTH_RE.test(value);
}

function parseMonth(month: string): { y: number; m: number } {
  const match = MONTH_RE.exec(month);
  if (!match) throw new Error(`Mês inválido: ${month}`);
  return { y: Number(match[1]), m: Number(match[2]) };
}

function toIsoDate(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function daysInMonth(month: string): number {
  const { y, m } = parseMonth(month);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthBounds(month: string): { start: string; end: string; days: number } {
  const days = daysInMonth(month);
  return { start: `${month}-01`, end: `${month}-${String(days).padStart(2, '0')}`, days };
}

export function addMonths(month: string, delta: number): string {
  const { y, m } = parseMonth(month);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return toIsoDate(dt).slice(0, 7);
}

export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return toIsoDate(new Date(Date.UTC(y, m - 1, d + delta)));
}

/** 0 = domingo ... 6 = sábado */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Lista inclusiva de datas entre start e end. */
export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  for (let cur = start; cur <= end; cur = addDays(cur, 1)) out.push(cur);
  return out;
}

/** "Hoje" no fuso configurado (APP_TIMEZONE), formatado como YYYY-MM-DD. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  // en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
