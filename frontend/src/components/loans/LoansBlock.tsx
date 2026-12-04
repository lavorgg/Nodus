'use client';

import { useLoans } from '@/hooks/use-data';
import { formatDateBR } from '@/lib/dates';
import { openLoans, totalOutstanding } from '@/lib/loans';
import { formatPlain } from '@/lib/money';

/**
 * "A receber" no resumo da Fita: quem deve, quanto falta, desde quando.
 * O total NÃO soma no Disponível (decisão de 04/12): aparece à parte.
 */
export function LoansBlock({ onOpen, onNew }: { onOpen: (loanId: string) => void; onNew: () => void }) {
  const { loans, error, ready } = useLoans();
  // API antiga (sem /loans) ou ainda carregando: não mostra nada em vez de um erro.
  if (error || !ready) return null;
  const open = openLoans(loans);

  if (open.length === 0) {
    return (
      <button type="button" onClick={onNew} className="w-full rounded-xl border border-dashed border-rule px-4 py-2.5 text-left text-[13px] text-ink-2 hover:border-ink-3">
        + Emprestei dinheiro <span className="text-ink-3">· fica a receber, não vira gasto</span>
      </button>
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <p className="eyebrow">A receber</p>
        <span className="font-mono text-sm font-semibold">{formatPlain(totalOutstanding(loans))}</span>
      </div>
      <p className="mb-2.5 text-[11px] text-ink-3">Fora do Disponível até voltar para a conta.</p>
      <ul className="space-y-1.5">
        {open.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              onClick={() => onOpen(l.id)}
              className="flex w-full items-baseline gap-2 rounded-lg border border-rule px-3 py-2 text-left text-sm hover:border-ink-3"
            >
              <span className="truncate font-medium">{l.person}</span>
              <span className="shrink-0 text-[11px] text-ink-3">desde {formatDateBR(l.date).slice(0, 5)}</span>
              <span className="ml-auto shrink-0 font-mono text-[13px]">
                {formatPlain(l.outstandingCents)}
                {l.repaidCents > 0 ? <span className="text-ink-3"> / {formatPlain(l.amountCents)}</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onNew} className="mt-2 text-[12px] text-ink-3 underline underline-offset-4 hover:text-ink">
        + Emprestei dinheiro
      </button>
    </div>
  );
}
