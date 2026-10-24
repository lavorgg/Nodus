'use client';

import { useEffect, useState } from 'react';

/**
 * Aviso para quando o JavaScript da página não chega a rodar.
 *
 * O HTML vem do servidor já com este aviso, mas invisível: a animação
 * `late-reveal` só o mostra depois de alguns segundos. Se o React hidratar
 * (o caso normal), o efeito abaixo remove o aviso antes disso — então ninguém
 * o vê. Se o JS não carregar (script bloqueado, build quebrado, host não
 * liberado no `next dev`), o aviso aparece em vez de a tela ficar muda com
 * botões que não respondem.
 */
export function HydrationGuard() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  if (hydrated) return null;
  return (
    <div
      role="alert"
      data-hydration-guard
      className="animate-late-reveal fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-xl border border-out/30 bg-sheet px-4 py-3 text-sm text-ink shadow-lg"
    >
      <p className="font-semibold text-out">A página não terminou de carregar — os botões não vão responder.</p>
      <p className="mt-1 text-ink-2">
        Recarregue a página. Rodando com <code className="font-mono">npm run dev</code>? Abra por{' '}
        <code className="font-mono">http://localhost:3000</code> e confira se há erro no terminal do frontend.
      </p>
    </div>
  );
}
