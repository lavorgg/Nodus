'use client';

import { useState } from 'react';
import { paint } from '@/lib/palette';

export interface TableView {
  columns: string[];
  rows: (string | number)[][];
  /** Índices de colunas numéricas (alinhadas à direita, algarismos tabulares). */
  numeric?: number[];
}

interface ChartCardProps {
  title: string;
  subtitle?: string;
  legend?: React.ReactNode;
  table?: TableView;
  className?: string;
  children: React.ReactNode;
}

/**
 * Moldura de todo gráfico do painel. Todo gráfico tem um gêmeo em tabela:
 * valor nunca fica acessível só via hover/tooltip (acessibilidade e leitores
 * de tela), e dá para conferir os números exatos.
 */
export function ChartCard({ title, subtitle, legend, table, className = '', children }: ChartCardProps) {
  const [asTable, setAsTable] = useState(false);

  return (
    <section className={`card flex min-w-0 flex-col p-5 md:p-6 ${className}`} aria-label={title}>
      <header className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p> : null}
        </div>
        {table ? (
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            aria-pressed={asTable}
            className="rounded-lg border border-rule px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-ink-3 hover:text-ink"
          >
            {asTable ? 'Ver gráfico' : 'Ver tabela'}
          </button>
        ) : null}
      </header>
      {legend && !asTable ? <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-2">{legend}</div> : null}

      {asTable && table ? (
        <div className="max-h-[360px] overflow-auto rounded-lg border border-rule-2" tabIndex={0} role="region" aria-label={`Tabela: ${title}`}>
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 bg-sheet">
              <tr>
                {table.columns.map((c, i) => (
                  <th
                    key={c}
                    scope="col"
                    className={`border-b border-rule px-3 py-2 font-semibold text-ink-2 ${table.numeric?.includes(i) ? 'text-right' : ''}`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r} className="border-b border-rule-2 last:border-0">
                  {row.map((cell, i) => (
                    <td key={i} className={`px-3 py-1.5 ${table.numeric?.includes(i) ? 'text-right font-mono tabular-nums' : ''}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="min-w-0 flex-1">{children}</div>
      )}
    </section>
  );
}

export function LegendKey({ color, label, variant = 'line' }: { color: string; label: string; variant?: 'line' | 'dash' | 'dot' | 'bar' }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {variant === 'line' ? <span className="h-[2px] w-4 rounded-full" style={{ background: paint(color) }} /> : null}
      {variant === 'dash' ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: color }} /> : null}
      {variant === 'dot' ? <span className="h-2 w-2 rounded-full" style={{ background: paint(color) }} /> : null}
      {variant === 'bar' ? <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: paint(color) }} /> : null}
      {label}
    </span>
  );
}

/** Caixa de tooltip compartilhada pelos gráficos Recharts. */
export function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-xl border border-rule bg-sheet px-3 py-2.5 text-[12px] shadow-lg">
      <p className="mb-1.5 font-semibold text-ink">{title}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3">
            {r.color ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: paint(r.color) }} /> : null}
            <span className="text-ink-2">{r.label}</span>
            <span className="ml-auto pl-3 font-mono text-ink tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
