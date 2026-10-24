/**
 * Datas de calendário como string "YYYY-MM-DD" — mesmo contrato da API.
 * Aritmética em UTC para que o fuso do navegador nunca desloque um dia.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function fromIso(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

const toIso = (dt: Date) => dt.toISOString().slice(0, 10);

/** "Hoje" no fuso do NAVEGADOR (o do usuário), não em UTC. */
export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(date: string, delta: number): string {
  const dt = fromIso(date);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIso(dt);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return toIso(new Date(Date.UTC(y, m - 1 + delta, 1))).slice(0, 7);
}

export function weekdayOf(date: string): number {
  return fromIso(date).getUTCDay();
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toIso(fromIso(value)) === value;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const WEEKDAYS_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "2026-10" → "outubro 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}

/** "2026-10" → "out" ou "out 26" */
export function monthShort(month: string, withYear = false): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return withYear ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : (MONTHS_SHORT[m - 1] ?? '');
}

export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "2026-10-06" → "ter 06 out" (cabeçalho da fita) */
export function dayHeader(date: string): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${WEEKDAYS_SHORT[weekdayOf(date)]} ${pad(d)} ${MONTHS_SHORT[m - 1]}`;
}

/** Rótulo relativo curto: "hoje", "ontem", "seg, 05/10", "05/10/2025" */
export function relativeDay(date: string, today: string): string {
  if (date === today) return 'hoje';
  if (date === addDays(today, -1)) return 'ontem';
  if (date === addDays(today, -2)) return 'anteontem';
  const [y, m, d] = date.split('-');
  const sameYear = y === today.slice(0, 4);
  const diff = (fromIso(today).getTime() - fromIso(date).getTime()) / 86_400_000;
  if (diff > 0 && diff < 7) return `${WEEKDAYS_SHORT[weekdayOf(date)]}, ${d}/${m}`;
  return sameYear ? `${d}/${m}` : `${d}/${m}/${y}`;
}

/** "2026-10-06" → "06/10/2026" */
export function formatDateBR(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}
