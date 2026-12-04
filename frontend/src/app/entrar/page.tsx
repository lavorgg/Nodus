'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CookieNotice } from '@/components/legal/CookieNotice';
import { Seal } from '@/components/seal/Seal';
import { Wordmark } from '@/components/shell/TopBar';
import { api, ApiError } from '@/lib/api';
import { TERMS_VERSION } from '@/lib/legal';
import { sealParams } from '@/lib/seal';

type Mode = 'login' | 'register';
type Registration = 'open' | 'invite' | 'closed';
interface AuthConfig {
  registration: Registration;
  demo: boolean;
  termsVersion: string;
}
type FieldErrors = Partial<Record<'name' | 'email' | 'password' | 'inviteCode' | 'acceptTerms', string>>;

const field =
  'h-12 w-full rounded-xl border border-rule bg-paper/40 px-4 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-accent focus:bg-sheet aria-[invalid=true]:border-out';

const MODES: { id: Mode; label: string }[] = [
  { id: 'login', label: 'Entrar' },
  { id: 'register', label: 'Criar conta' },
];

function untilLabel(seconds: number): string {
  const at = new Date(Date.now() + seconds * 1000);
  return at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function EntrarPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [website, setWebsite] = useState(''); // campo-isca (robôs)
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({ login: null, register: null });
  const ids = useId();

  useEffect(() => {
    document.title = 'Entrar · Nodus';
    const query = new URLSearchParams(window.location.search);
    if (query.get('sessao') === 'expirada') setNotice('Sua sessão expirou. Entre de novo para continuar.');
    if (query.get('conta') === 'excluida') setNotice('Sua conta e todos os dados dela foram excluídos.');
    api<AuthConfig>('/auth/config')
      .then(setConfig)
      .catch(() => setConfig({ registration: 'open', demo: false, termsVersion: TERMS_VERSION }));
  }, []);

  const canRegister = config?.registration !== 'closed';
  const visibleModes = canRegister ? MODES : MODES.filter((m) => m.id === 'login');
  const params = useMemo(() => sealParams({ month: '2026-10', transactionCount: 40, savingsRate: 0.22, netCents: 1 }), []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setFieldErrors({});
  };

  // Abas acessíveis: setas esquerda/direita trocam e levam o foco (padrão WAI-ARIA).
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const index = visibleModes.findIndex((m) => m.id === mode);
    const next = visibleModes[(index + (e.key === 'ArrowRight' ? 1 : -1) + visibleModes.length) % visibleModes.length]!;
    switchMode(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (mode === 'register' && !acceptTerms) {
      setFieldErrors({ acceptTerms: 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.' });
      return;
    }

    setBusy(true);
    try {
      await api(mode === 'login' ? '/auth/login' : '/auth/register', {
        method: 'POST',
        json:
          mode === 'login'
            ? { email, password }
            : {
                name,
                email,
                password,
                acceptTerms,
                termsVersion: TERMS_VERSION,
                ...(config?.registration === 'invite' ? { inviteCode } : {}),
                ...(website ? { website } : {}),
              },
      });
      window.location.assign('/fita');
    } catch (err) {
      if (err instanceof ApiError) {
        const fields: FieldErrors = {};
        for (const [key, messages] of Object.entries(err.fields ?? {})) {
          if (messages?.[0]) fields[key as keyof FieldErrors] = messages[0];
        }
        if (err.code === 'BAD_INVITE') fields.inviteCode = err.message;
        setFieldErrors(fields);
        const locked = err.code === 'ACCOUNT_LOCKED' && err.retryAfter;
        setError(locked ? `${err.message} (liberado às ${untilLabel(err.retryAfter!)})` : err.message);
      } else {
        setError('Algo deu errado. Tente de novo.');
      }
      setBusy(false);
    }
  };

  const useDemo = () => {
    switchMode('login');
    setEmail('demo@nodus.app');
    setPassword('nodus1234');
  };

  const describedBy = (key: keyof FieldErrors, hint?: string) =>
    [fieldErrors[key] ? `${ids}-${key}-erro` : null, hint ?? null].filter(Boolean).join(' ') || undefined;
  const fieldError = (key: keyof FieldErrors) =>
    fieldErrors[key] ? (
      <span id={`${ids}-${key}-erro`} className="text-xs font-normal text-out">
        {fieldErrors[key]}
      </span>
    ) : null;

  return (
    <main id="conteudo" className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-rule px-12 py-12 lg:flex lg:flex-col" aria-label="Sobre o Nodus">
        <Wordmark className="text-ink" />
        <div className="my-auto">
          <p className="eyebrow">Finanças pessoais, uma linha por vez</p>
          <h2 className="mt-4 max-w-2xl text-[3.4rem] leading-[1.02] font-semibold tracking-tight xl:text-[4rem]">
            Anote um gasto em três segundos.
          </h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
            Escreva como você falaria. O Nodus entende o valor, a categoria e a data — e transforma o mês num painel.
          </p>
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-10">
            <dl className="space-y-2 font-mono text-[15px]">
              {[
                ['42,90 mercado ontem', '− 42,90', 'Mercado · ontem'],
                ['+7250 salário dia 5', '+ 7.250,00', 'Salário · dia 5'],
                ['uber 23', '− 23,00', 'Transporte · pelo histórico'],
              ].map(([typed, value, meaning]) => (
                <div key={typed} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-dotted border-rule pb-2">
                  <dt className="text-ink">{typed}</dt>
                  <dd className={value?.startsWith('+') ? 'text-in' : 'text-ink'}>{value}</dd>
                  <dd className="col-span-2 font-sans text-xs text-ink-2">{meaning}</dd>
                </div>
              ))}
            </dl>
            <Seal
              params={params}
              size={300}
              center="NDS"
              centerSub="2026"
              microtext="Nodus · cada mês gera um selo único a partir dos seus números"
              tone="in"
              animate
              className="h-auto w-[min(24vw,300px)]"
            />
          </div>
        </div>
        <p className="text-xs text-ink-2">
          O selo de cada mês é desenhado a partir dos seus números: quantidade de lançamentos, taxa de poupança e saldo.
        </p>
      </section>

      <section className="flex flex-col justify-center px-5 py-10 sm:px-10" aria-label="Acesso à conta">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="sr-only">Entrar no Nodus</h1>
          {/* Celular: sem o selo. Com 180 px ele empurrava o formulário para baixo da
              dobra (375×812); a marca e a frase bastam. Tablet ainda mostra. */}
          <div className="mb-6 flex flex-col items-center gap-3 sm:mb-8 sm:gap-5 lg:hidden">
            <Wordmark className="text-ink" />
            <div className="hidden sm:block">
              <Seal
                params={params}
                size={180}
                center="NDS"
                centerSub="2026"
                microtext="Nodus · anote um gasto em três segundos"
                tone="in"
                animate
                detail={0.7}
              />
            </div>
            <p className="text-center text-sm text-ink-2">Anote um gasto em três segundos, numa linha só.</p>
          </div>

          {visibleModes.length > 1 ? (
            <div role="tablist" aria-label="Acesso" className="mb-8 grid grid-cols-2 rounded-xl bg-rule-2 p-1 text-sm font-medium">
              {visibleModes.map((m) => (
                <button
                  key={m.id}
                  ref={(el) => {
                    tabRefs.current[m.id] = el;
                  }}
                  id={`${ids}-tab-${m.id}`}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  aria-controls={`${ids}-painel`}
                  tabIndex={mode === m.id ? 0 : -1}
                  onClick={() => switchMode(m.id)}
                  onKeyDown={onTabKey}
                  className={`h-9 rounded-lg transition-colors ${mode === m.id ? 'bg-sheet text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : (
            <h2 className="mb-8 text-xl font-semibold">Entrar</h2>
          )}

          {notice ? (
            <p role="status" className="mb-5 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">
              {notice}
            </p>
          ) : null}

          <div
            id={`${ids}-painel`}
            role={visibleModes.length > 1 ? 'tabpanel' : undefined}
            aria-labelledby={visibleModes.length > 1 ? `${ids}-tab-${mode}` : undefined}
          >
          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === 'register' ? (
              <div className="grid gap-1.5">
                <label htmlFor={`${ids}-nome`} className="text-sm font-medium text-ink-2">
                  Nome
                </label>
                <input
                  id={`${ids}-nome`}
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  maxLength={80}
                  required
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={describedBy('name')}
                />
                {fieldError('name')}
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <label htmlFor={`${ids}-email`} className="text-sm font-medium text-ink-2">
                E-mail
              </label>
              <input
                id={`${ids}-email`}
                className={field}
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete={mode === 'login' ? 'username' : 'email'}
                maxLength={254}
                required
                aria-invalid={!!fieldErrors.email}
                aria-describedby={describedBy('email')}
              />
              {fieldError('email')}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={`${ids}-senha`} className="text-sm font-medium text-ink-2">
                Senha
              </label>
              <input
                id={`${ids}-senha`}
                className={field}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'register' ? 8 : undefined}
                maxLength={200}
                required
                aria-invalid={!!fieldErrors.password}
                aria-describedby={describedBy('password', mode === 'register' ? `${ids}-senha-dica` : undefined)}
              />
              {mode === 'register' ? (
                <span id={`${ids}-senha-dica`} className="text-xs font-normal text-ink-2">
                  Mínimo de 8 caracteres. Senhas muito comuns são recusadas.
                </span>
              ) : null}
              {fieldError('password')}
            </div>

            {mode === 'register' && config?.registration === 'invite' ? (
              <div className="grid gap-1.5">
                <label htmlFor={`${ids}-convite`} className="text-sm font-medium text-ink-2">
                  Código de convite
                </label>
                <input
                  id={`${ids}-convite`}
                  className={field}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  required
                  aria-invalid={!!fieldErrors.inviteCode}
                  aria-describedby={describedBy('inviteCode', `${ids}-convite-dica`)}
                />
                <span id={`${ids}-convite-dica`} className="text-xs font-normal text-ink-2">
                  O Nodus é fechado: peça o código para quem te convidou.
                </span>
                {fieldError('inviteCode')}
              </div>
            ) : null}

            {mode === 'register' ? (
              <>
                {/* Campo-isca: invisível e fora da ordem de tabulação; só robôs preenchem. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>
                    Site
                    <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
                  </label>
                </div>
                <div className="grid gap-1.5">
                  <label className="flex items-start gap-3 text-sm leading-relaxed text-ink-2">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-ink"
                      aria-invalid={!!fieldErrors.acceptTerms}
                      aria-describedby={describedBy('acceptTerms')}
                    />
                    <span>
                      Tenho 18 anos ou mais e li e aceito os{' '}
                      <Link href="/termos" target="_blank" rel="noopener" className="font-medium text-accent underline underline-offset-4">
                        Termos de Uso
                      </Link>{' '}
                      e a{' '}
                      <Link href="/privacidade" target="_blank" rel="noopener" className="font-medium text-accent underline underline-offset-4">
                        Política de Privacidade
                      </Link>
                      <span className="sr-only"> (abrem em nova aba)</span>.
                    </span>
                  </label>
                  {fieldError('acceptTerms')}
                </div>
              </>
            ) : null}

            {error ? (
              <p role="alert" className="rounded-xl bg-out-soft px-4 py-3 text-sm text-out">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy || (mode === 'register' && !config)}
              className="h-12 w-full rounded-xl bg-ink text-[15px] font-semibold text-paper transition-opacity disabled:opacity-50"
            >
              {busy ? 'Um instante…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
          </form>
          </div>

          {mode === 'login' ? (
            <p className="mt-4 text-xs leading-relaxed text-ink-2">
              Por segurança, 3 senhas erradas seguidas bloqueiam o acesso por 15 minutos. Esqueceu a senha? Fale com quem
              administra o seu Nodus.
            </p>
          ) : null}

          {config?.demo ? (
            <button
              type="button"
              onClick={useDemo}
              className="mt-6 w-full rounded-xl border border-dashed border-rule px-4 py-3 text-left text-sm text-ink-2 hover:border-ink-3"
            >
              <span className="font-medium text-ink">Usar a conta de demonstração</span>
              <span className="mt-0.5 block font-mono text-xs text-ink-2">demo@nodus.app · 13 meses de dados</span>
            </button>
          ) : null}

          <nav aria-label="Documentos" className="mt-8 flex justify-center gap-4 text-xs text-ink-2">
            <Link href="/privacidade" className="underline-offset-4 hover:text-ink hover:underline">
              Política de Privacidade
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/termos" className="underline-offset-4 hover:text-ink hover:underline">
              Termos de Uso
            </Link>
          </nav>
        </div>
      </section>
      <CookieNotice />
    </main>
  );
}
