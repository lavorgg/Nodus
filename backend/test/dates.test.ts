import { describe, expect, it } from 'vitest';
import { LOCAL_DATABASE_URL, migrationUrl } from '../src/config/database-url';
import { addDays, addMonths, daysInMonth, isValidDate, monthBounds, todayIn, weekdayOf } from '../src/lib/dates';

describe('datas de calendário', () => {
  it('valida datas reais e rejeita impossíveis', () => {
    expect(isValidDate('2024-02-29')).toBe(true); // bissexto
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-04-31')).toBe(false);
    expect(isValidDate('2026-4-01')).toBe(false);
  });

  it('calcula limites do mês, inclusive fevereiro', () => {
    expect(monthBounds('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28', days: 28 });
    expect(daysInMonth('2024-02')).toBe(29);
  });

  it('soma meses atravessando o ano', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2025-11', 11)).toBe('2026-10');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('dia da semana não depende do fuso do processo', () => {
    expect(weekdayOf('2026-10-06')).toBe(2); // terça
  });

  it('"hoje" respeita o fuso informado', () => {
    // 01:30 UTC de 7/out ainda é 6/out em São Paulo (UTC-3)
    const instant = new Date('2026-10-07T01:30:00Z');
    expect(todayIn('America/Sao_Paulo', instant)).toBe('2026-10-06');
    expect(todayIn('UTC', instant)).toBe('2026-10-07');
  });
});

describe('migrationUrl (CLI do Prisma)', () => {
  it('prefere a conexão direta do Neon, depois DIRECT_URL, depois DATABASE_URL, depois o banco local', () => {
    const pooled = 'postgresql://u:p@ep-x-pooler.sa-east-1.aws.neon.tech/db';
    const direct = 'postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/db';
    expect(migrationUrl({ DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct })).toBe(direct);
    expect(migrationUrl({ DATABASE_URL: pooled, DIRECT_URL: direct })).toBe(direct);
    expect(migrationUrl({ DATABASE_URL: pooled })).toBe(pooled);
    expect(migrationUrl({})).toBe(LOCAL_DATABASE_URL);
  });
});
