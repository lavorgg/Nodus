import Link from 'next/link';
import { Wordmark } from '@/components/shell/TopBar';
import { CookieNotice } from './CookieNotice';
import { legalInfo, TERMS_UPDATED_LABEL, TERMS_VERSION } from '@/lib/legal';

/** Moldura comum das páginas públicas de texto (privacidade, termos). */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  const info = legalInfo();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-rule">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 md:px-6">
          <Link href="/entrar" className="text-ink" aria-label="Nodus — página de entrada">
            <Wordmark />
          </Link>
          <nav aria-label="Documentos" className="flex gap-4 text-sm">
            <Link href="/privacidade" className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              Privacidade
            </Link>
            <Link href="/termos" className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              Termos
            </Link>
          </nav>
        </div>
      </header>

      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-14">
        {!info.configured ? (
          <p role="alert" className="mb-8 rounded-xl bg-out-soft px-4 py-3 text-sm text-out">
            Configuração pendente: defina LEGAL_OWNER_NAME e LEGAL_CONTACT_EMAIL no servidor antes de publicar.
          </p>
        ) : null}
        <p className="eyebrow">Nodus · versão {TERMS_VERSION}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-ink-2">Última atualização: {TERMS_UPDATED_LABEL}</p>
        <div className="legal mt-10">{children}</div>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto max-w-3xl px-4 py-6 text-sm text-ink-2 md:px-6">
          Dúvidas ou pedidos sobre seus dados:{' '}
          <a className="font-medium text-accent underline underline-offset-4" href={`mailto:${info.contactEmail}`}>
            {info.contactEmail}
          </a>
        </div>
      </footer>
      <CookieNotice />
    </div>
  );
}
