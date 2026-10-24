'use client';

import { useEffect, useState } from 'react';
import { useSWRConfig } from 'swr';
import { CardForm, type CardFormValues } from '@/components/cartoes/CardForm';
import { CardPanel } from '@/components/cartoes/CardPanel';
import { PayDialog, type PayTarget } from '@/components/cartoes/PayDialog';
import { useToast } from '@/components/shell/Toaster';
import { useCards } from '@/hooks/use-data';
import { api, ApiError } from '@/lib/api';

export default function CartoesPage() {
  const { cards, isLoading, error } = useCards();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    document.title = 'Cartões · Nodus';
  }, []);

  const create = async (values: CardFormValues) => {
    try {
      await api('/cards', { method: 'POST', json: values });
      await mutate((k) => typeof k === 'string' && k.startsWith('/cards'));
      toast.show(`Cartão "${values.name}" criado. Use @${values.name.toLowerCase().split(/\s+/)[0]} no lançamento rápido.`);
      setAdding(false);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : 'Não foi possível criar o cartão.';
    }
  };

  if (error && cards.length === 0) {
    return (
      <p role="alert" className="card p-10 text-center text-sm text-out">
        {error.message ?? 'Não foi possível carregar os cartões.'}
      </p>
    );
  }
  if (isLoading && cards.length === 0) return <div className="card h-80 animate-pulse opacity-60" aria-busy="true" />;

  const showForm = adding || cards.length === 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cartões</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Compra no cartão conta como despesa no dia em que foi feita. O dinheiro só sai da conta quando você registra o
            pagamento da fatura — e esse pagamento não é contado de novo como despesa.
          </p>
        </div>
        {cards.length > 0 && !adding ? (
          <button type="button" onClick={() => setAdding(true)} className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-paper">
            Novo cartão
          </button>
        ) : null}
      </header>

      {showForm ? (
        <section className="card p-5 md:p-6" aria-labelledby="new-card">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="new-card" className="text-[15px] font-semibold">
              {cards.length === 0 ? 'Cadastre seu primeiro cartão' : 'Novo cartão'}
            </h2>
            {cards.length > 0 ? (
              <button type="button" onClick={() => setAdding(false)} className="text-sm text-ink-3 hover:text-ink">
                Cancelar
              </button>
            ) : null}
          </div>
          <CardForm submitLabel="Criar cartão" onSubmit={create} />
          {cards.length === 0 ? (
            <div className="mt-6 grid gap-2 border-t border-rule-2 pt-5 font-mono text-[13px] sm:grid-cols-2">
              <p>
                <span className="text-ink">89,90 farmácia @nubank</span>
                <span className="block font-sans text-xs text-ink-3">compra no cartão, cai na fatura certa</span>
              </p>
              <p>
                <span className="text-ink">3000 notebook 10x @nubank</span>
                <span className="block font-sans text-xs text-ink-3">10 parcelas de R$ 300, uma por fatura</span>
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {cards.map((card) => (
        <CardPanel key={card.id} card={card} onPay={setPayTarget} />
      ))}

      <PayDialog target={payTarget} onClose={() => setPayTarget(null)} />
    </div>
  );
}
