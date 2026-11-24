'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useToast } from '@/components/shell/Toaster';
import { keys } from '@/hooks/use-data';
import { api, ApiError } from '@/lib/api';
import { TERMS_VERSION } from '@/lib/legal';

interface Account {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  termsAcceptedAt: string | null;
  termsVersion: string | null;
  currentTermsVersion: string;
  counts: { transactions: number; categories: number; cards: number; cardPayments: number };
}

const input =
  'h-11 w-full rounded-xl border border-rule bg-paper/40 px-3.5 text-[15px] text-ink outline-none transition-colors focus:border-accent focus:bg-sheet';
const primary = 'h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-paper transition-opacity disabled:opacity-50';
const secondary = 'h-11 rounded-xl border border-rule px-5 text-sm font-semibold text-ink hover:border-ink-3 disabled:opacity-50';

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';

function Section({ title, description, children, tone }: { title: string; description?: React.ReactNode; children: React.ReactNode; tone?: 'danger' }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`card p-5 md:p-7 ${tone === 'danger' ? 'border-out/40' : ''}`}>
      <h2 id={id} className={`text-lg font-semibold ${tone === 'danger' ? 'text-out' : ''}`}>
        {title}
      </h2>
      {description ? <p className="mt-1 text-sm leading-relaxed text-ink-2">{description}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ProfileForm({ account }: { account: Account }) {
  const [name, setName] = useState(account.name);
  const [busy, setBusy] = useState(false);
  const { mutate } = useSWRConfig();
  const toast = useToast();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/account', { method: 'PATCH', json: { name } });
      await Promise.all([mutate('/account'), mutate(keys.me)]);
      toast.show('Nome atualizado.');
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : 'Não foi possível salvar.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <label className="grid gap-1.5 text-sm font-medium text-ink-2">
        Nome
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required />
      </label>
      <button type="submit" className={primary} disabled={busy || name.trim() === account.name || name.trim().length < 2}>
        Salvar nome
      </button>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:col-span-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="text-ink-2">E-mail</dt>
        <dd className="break-all">{account.email}</dd>
        <dt className="text-ink-2">Conta criada em</dt>
        <dd>{date(account.createdAt)}</dd>
        <dt className="text-ink-2">Termos aceitos</dt>
        <dd>
          {account.termsAcceptedAt ? `versão ${account.termsVersion}, em ${date(account.termsAcceptedAt)}` : 'antes do registro de aceite'}
          {account.termsVersion !== TERMS_VERSION ? (
            <span className="ml-2 text-out">
              · há uma versão nova: leia os <Link className="underline underline-offset-4" href="/termos">Termos</Link> e a{' '}
              <Link className="underline underline-offset-4" href="/privacidade">Política</Link>
            </span>
          ) : null}
        </dd>
      </dl>
    </form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const ids = useId();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api('/auth/password', { method: 'POST', json: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setMessage({ tone: 'ok', text: 'Senha trocada. Os outros aparelhos foram desconectados.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Não foi possível trocar a senha.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      {/* Ajuda gerenciadores de senha a associarem a senha nova à conta certa. */}
      <input type="text" name="username" autoComplete="username" value="" readOnly hidden />
      <label className="grid gap-1.5 text-sm font-medium text-ink-2">
        Senha atual
        <input className={input} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" maxLength={200} required />
      </label>
      <div className="grid gap-1.5">
        <label htmlFor={`${ids}-nova`} className="text-sm font-medium text-ink-2">
          Nova senha
        </label>
        <input
          id={`${ids}-nova`}
          className={input}
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          maxLength={200}
          required
          aria-describedby={`${ids}-dica`}
        />
        <span id={`${ids}-dica`} className="text-xs font-normal text-ink-2">
          Mínimo de 8 caracteres.
        </span>
      </div>
      {message ? (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm sm:col-span-2 ${message.tone === 'error' ? 'bg-out-soft text-out' : 'bg-in-soft text-in'}`}>
          {message.text}
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" className={primary} disabled={busy || !current || next.length < 8}>
          Trocar senha
        </button>
      </div>
    </form>
  );
}

function DeleteAccount({ account }: { account: Account }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/account/delete', { method: 'POST', json: { password } });
      window.location.assign('/entrar?conta=excluida');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível excluir a conta.');
      setBusy(false);
    }
  };

  const { transactions, categories, cards } = account.counts;
  return (
    <form onSubmit={remove} className="grid gap-4">
      <p className="text-sm leading-relaxed text-ink-2">
        Apaga <strong className="text-ink">definitivamente</strong> a conta e tudo ligado a ela: {transactions} lançamento(s),{' '}
        {categories} categoria(s) e {cards} cartão(ões). Não há como desfazer. Baixe seus dados antes, se quiser guardar.
      </p>
      <label className="grid max-w-sm gap-1.5 text-sm font-medium text-ink-2">
        Confirme com a sua senha
        <input className={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={200} required />
      </label>
      <label className="flex items-start gap-3 text-sm text-ink-2">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5 h-4 w-4 accent-out" />
        Entendo que a exclusão é permanente.
      </label>
      {error ? (
        <p role="alert" className="rounded-xl bg-out-soft px-4 py-3 text-sm text-out">
          {error}
        </p>
      ) : null}
      <div>
        <button type="submit" disabled={busy || !confirm || !password} className="h-11 rounded-xl bg-out px-5 text-sm font-semibold text-on-out disabled:opacity-50">
          {busy ? 'Excluindo…' : 'Excluir minha conta'}
        </button>
      </div>
    </form>
  );
}

export default function ContaPage() {
  const { data, error } = useSWR<{ account: Account }>('/account');
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    document.title = 'Minha conta · Nodus';
  }, []);

  const logoutAll = async () => {
    setLeaving(true);
    try {
      await api('/account/logout-all', { method: 'POST' });
      window.location.assign('/entrar');
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : 'Não foi possível encerrar as sessões.', { tone: 'error' });
      setLeaving(false);
    }
  };

  const account = data?.account;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div>
        <p className="eyebrow">Configurações</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">Minha conta</h1>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-out-soft px-4 py-3 text-sm text-out">
          Não foi possível carregar a conta. Recarregue a página.
        </p>
      ) : null}

      {account ? (
        <>
          <Section title="Dados da conta">
            <ProfileForm account={account} />
          </Section>

          <Section title="Senha e sessões" description="Trocar a senha desconecta todos os outros aparelhos na hora.">
            <PasswordForm />
            <hr className="my-6 border-rule" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-ink-2">Perdeu um aparelho ou entrou num computador público?</p>
              <button type="button" className={secondary} onClick={logoutAll} disabled={leaving}>
                Sair de todos os dispositivos
              </button>
            </div>
          </Section>

          <Section
            title="Seus dados"
            description={
              <>
                Uma cópia completa de tudo o que o Nodus guarda sobre você, em JSON (formato aberto). É o seu direito de acesso e
                portabilidade pela LGPD. Veja a <Link className="text-accent underline underline-offset-4" href="/privacidade">Política de Privacidade</Link>.
              </>
            }
          >
            <a href="/api/account/export" className={`${secondary} inline-flex items-center`} download>
              Baixar meus dados (JSON)
            </a>
          </Section>

          <Section title="Excluir conta" tone="danger">
            <DeleteAccount account={account} />
          </Section>
        </>
      ) : !error ? (
        <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Carregando conta" />
      ) : null}
    </div>
  );
}
