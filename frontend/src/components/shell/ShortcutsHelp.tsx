'use client';

import { useEffect, useRef } from 'react';

const EXAMPLES: [string, string][] = [
  ['42,90 mercado ontem', 'despesa de R$ 42,90 em Mercado, ontem'],
  ['+7250 salário dia 5', 'receita no dia 5 deste mês'],
  ['uber 23', 'aprende com o histórico: vai para Transporte'],
  ['35 #rest almoço com o time', '#tag escolhe a categoria (basta o começo)'],
  ['1,2k notebook #compras 12/09', '"k" = mil; data com barra'],
  ['89,90 farmácia sexta', 'dia da semana = o mais recente'],
  ['120 tênis @nubank', '@ = pago no cartão (basta o começo do nome)'],
  ['3000 notebook 10x @nubank', 'parcelado: o valor é o total, uma parcela por fatura'],
];

const KEYS: [string, string][] = [
  ['/', 'escrever um lançamento'],
  ['n', 'novo lançamento pelo formulário (na Fita)'],
  ['[  ]', 'mês anterior / próximo'],
  ['t', 'voltar ao mês atual'],
  ['1  2  3  4', 'Fita · Painel · Cartões · Categorias'],
  ['Tab', 'completar a #categoria ou o @cartão sugerido'],
  ['Esc', 'limpar / fechar'],
  ['?', 'esta ajuda'],
];

export function ShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="card m-auto w-[min(640px,calc(100vw-2rem))] p-0 text-ink backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-6 md:p-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Como escrever</p>
            <h2 className="mt-1 text-xl font-semibold">Uma linha por lançamento</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-ink-3 hover:bg-rule-2" aria-label="Fechar">
            ✕
          </button>
        </div>

        <ul className="space-y-2.5">
          {EXAMPLES.map(([code, meaning]) => (
            <li key={code} className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] sm:gap-4">
              <code className="font-mono text-[13px] text-ink">{code}</code>
              <span className="text-sm text-ink-2">{meaning}</span>
            </li>
          ))}
        </ul>

        <p className="mt-5 text-sm leading-relaxed text-ink-2">
          Sem sinal, vale o tipo da categoria reconhecida (salário → receita); sem pista nenhuma, é despesa. Sem @, saiu da
          conta.
          Para escolher a forma de pagamento (Pix, boleto, cheque…) ou escrever uma observação, use o botão{' '}
          <strong className="font-semibold text-ink">Novo lançamento</strong> ou abra um lançamento da fita.
          Datas aceitas: <span className="font-mono text-[13px]">hoje, ontem, anteontem, seg…dom, dia 5, 05/10, 05/10/26</span>.
        </p>

        <hr className="my-6 border-rule" />

        <p className="eyebrow mb-3">Teclado</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {KEYS.map(([key, meaning]) => (
            <li key={key} className="flex items-center gap-3 text-sm">
              <span className="flex min-w-16 gap-1">
                {key.split(/\s+/).map((k) => (
                  <span key={k} className="kbd">
                    {k}
                  </span>
                ))}
              </span>
              <span className="text-ink-2">{meaning}</span>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
