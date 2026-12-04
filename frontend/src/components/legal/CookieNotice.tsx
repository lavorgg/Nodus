'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const KEY = 'nodus:cookie-notice';

/**
 * Aviso INFORMATIVO, não pedido de consentimento: o Nodus só usa o cookie de
 * sessão, que é estritamente necessário. Um banner com "Aceitar / Recusar"
 * seria teatro — não há nada para recusar — e ensinaria a pessoa a clicar
 * "aceitar" sem ler. Se um dia entrar analytics ou qualquer coisa de
 * terceiros, aí sim isto precisa virar consentimento prévio com opção real
 * de recusa (e o script só carrega depois do "sim").
 *
 * No celular fica NO FLUXO da página, depois do conteúdo: fixo no rodapé ele
 * cobria o botão "Entrar" numa tela de 375×812. Em telas maiores há espaço e
 * ele volta a flutuar no canto.
 *
 * Começa escondido e só aparece depois de ler o localStorage, para não piscar
 * para quem já dispensou (e não divergir do HTML do servidor).
 */
export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(localStorage.getItem(KEY) !== '1');
    } catch {
      setVisible(true); // armazenamento bloqueado: mostra, e o "Entendi" só esconde nesta visita
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* navegação privada ou armazenamento bloqueado: tudo bem */
    }
  };

  return (
    <section
      aria-label="Aviso sobre cookies"
      className="mx-3 mt-6 mb-3 flex flex-col gap-3 rounded-xl border border-rule bg-sheet px-4 py-3 text-sm text-ink sm:fixed sm:inset-x-3 sm:bottom-3 sm:z-40 sm:mx-auto sm:mt-0 sm:max-w-xl sm:flex-row sm:items-center sm:shadow-lg"
    >
      <p className="flex-1 leading-relaxed text-ink-2">
        Usamos <strong className="text-ink">apenas um cookie essencial</strong>, para manter você conectado (e um de
        preferência, só se você escolher um tema). Nada de rastreamento, analytics ou publicidade.{' '}
        <Link href="/privacidade#cookies" className="font-medium text-accent underline underline-offset-4">
          Saiba mais
        </Link>
      </p>
      <button
        type="button"
        onClick={dismiss}
        className="h-10 shrink-0 rounded-lg bg-ink px-4 text-sm font-semibold text-paper hover:bg-ink/90"
      >
        Entendi
      </button>
    </section>
  );
}
