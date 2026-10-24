'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { PainelSkeleton } from '@/components/painel/PainelSkeleton';

/**
 * Os gráficos (Recharts) ficam num chunk separado, carregado só aqui: a Fita —
 * a tela usada todo dia — não paga o peso da biblioteca de gráficos.
 */
const PainelView = dynamic(() => import('@/components/painel/PainelView'), {
  ssr: false,
  loading: () => <PainelSkeleton />,
});

export default function PainelPage() {
  useEffect(() => {
    document.title = 'Painel · Nodus';
  }, []);
  return (
    <>
      <h1 className="sr-only">Painel do mês</h1>
      <PainelView />
    </>
  );
}
