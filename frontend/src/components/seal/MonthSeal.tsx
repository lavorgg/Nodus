'use client';

import { useMemo } from 'react';
import { monthName, monthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { sealParams } from '@/lib/seal';
import type { Overview } from '@/lib/types';
import { Seal } from './Seal';

/** O selo alimentado pelos números reais do mês. */
export function MonthSeal({ overview, size, animate = false }: { overview: Overview; size: number; animate?: boolean }) {
  const { month, totals } = overview;
  const params = useMemo(
    () =>
      sealParams({
        month,
        transactionCount: totals.transactionCount,
        savingsRate: totals.savingsRate,
        netCents: totals.netCents,
      }),
    [month, totals.transactionCount, totals.savingsRate, totals.netCents],
  );

  const result = totals.netCents >= 0 ? `sobra ${formatBRL(totals.netCents)}` : `déficit ${formatBRL(-totals.netCents)}`;
  const microtext = `Nodus · ${monthName(month)} de ${month.slice(0, 4)} · ${result} · ${totals.transactionCount} lançamento${totals.transactionCount === 1 ? '' : 's'}`;

  return (
    <Seal
      params={params}
      size={size}
      center={monthShort(month)}
      centerSub={month.slice(0, 4)}
      microtext={microtext}
      tone={totals.netCents >= 0 ? 'in' : 'out'}
      animate={animate}
      detail={size < 200 ? 0.7 : 1}
      title={`Selo de ${monthName(month)}: ${result}. Lóbulos, amplitude e cor do selo vêm dos números do mês.`}
      className="h-auto max-w-full"
    />
  );
}
