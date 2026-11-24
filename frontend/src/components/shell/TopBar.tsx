'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useMe } from '@/hooks/use-data';
import { api } from '@/lib/api';
import { monthLabel } from '@/lib/dates';
import { useMonth } from './MonthContext';
import { ThemeChoiceGroup, ThemeToggle } from './ThemeToggle';

const NAV = [
  { href: '/fita', label: 'Fita', key: '1' },
  { href: '/painel', label: 'Painel', key: '2' },
  { href: '/cartoes', label: 'Cartões', key: '3' },
  { href: '/categorias', label: 'Categorias', key: '4' },
];

export function Wordmark({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeOpacity=".35" />
        <path
          d="M12 1.5c2.6 3 2.6 18 0 21M12 1.5c-2.6 3-2.6 18 0 21M1.5 12c3-2.6 18-2.6 21 0M1.5 12c3 2.6 18 2.6 21 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
        />
      </svg>
      <span
        className={`font-display text-[1.35rem] leading-none font-extrabold tracking-[0.06em] uppercase ${compact ? 'hidden sm:inline' : ''}`}
      >
        Nodus
      </span>
    </span>
  );
}

export function MonthSwitcher() {
  const { month, isCurrent, shift, goToday } = useMonth();
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => shift(-1)}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-rule-2 hover:text-ink"
        aria-label="Mês anterior"
        title="Mês anterior  ["
      >
        ‹
      </button>
      <span className="min-w-[8.5rem] text-center text-sm font-semibold capitalize tabular-nums" aria-live="polite">
        {monthLabel(month)}
      </span>
      <button
        type="button"
        onClick={() => shift(1)}
        className="grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-rule-2 hover:text-ink"
        aria-label="Próximo mês"
        title="Próximo mês  ]"
      >
        ›
      </button>
      {!isCurrent ? (
        <button
          type="button"
          onClick={goToday}
          className="ml-1 rounded-full border border-rule px-2.5 py-0.5 text-xs font-medium text-ink-2 hover:border-ink-3 hover:text-ink"
          title="Voltar ao mês atual  t"
        >
          hoje
        </button>
      ) : null}
    </div>
  );
}

function UserMenu({ onHelp }: { onHelp: () => void }) {
  const { user } = useMe();
  const { month } = useMonth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    // Esc fecha e devolve o foco ao botão (senão o foco cairia no <body>).
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/entrar');
  };

  // Disclosure (botão + lista), não role="menu": o padrão ARIA de menu exige
  // navegação por setas que este painel não precisa — leitores de tela
  // anunciariam um comportamento que não existe.
  const item = 'block w-full rounded-lg px-3 py-2 text-left hover:bg-rule-2';
  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="menu-usuario"
        aria-label={`Menu da conta${user?.name ? ` (${user.name})` : ''}`}
        className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-semibold text-paper"
        title={user?.email}
      >
        <span aria-hidden="true">{user?.name?.[0]?.toUpperCase() ?? '·'}</span>
      </button>
      {open ? (
        <div id="menu-usuario" className="card animate-rise absolute right-0 z-40 mt-2 w-64 p-1.5 text-sm">
          <div className="border-b border-rule px-3 pt-2 pb-3">
            <p className="font-semibold">{user?.name}</p>
            <p className="truncate text-ink-2">{user?.email}</p>
          </div>
          <ul className="pt-1">
            <li>
              <Link href="/conta" className={item} onClick={() => setOpen(false)}>
                Minha conta
              </Link>
            </li>
            <li>
              <a href={`/api/transactions/export?month=${month}`} className={item} onClick={() => setOpen(false)}>
                Exportar {monthLabel(month)} (CSV)
              </a>
            </li>
            <li>
              <button
                type="button"
                className={`${item} flex items-center justify-between`}
                onClick={() => {
                  setOpen(false);
                  onHelp();
                }}
              >
                Atalhos e exemplos <span className="kbd" aria-hidden="true">?</span>
              </button>
            </li>
            <li className="mt-1 border-t border-rule pt-1">
              <ThemeChoiceGroup />
            </li>
            <li className="mt-1 border-t border-rule pt-1">
              <Link href="/privacidade" className={`${item} text-ink-2`} onClick={() => setOpen(false)}>
                Política de Privacidade
              </Link>
            </li>
            <li>
              <Link href="/termos" className={`${item} text-ink-2`} onClick={() => setOpen(false)}>
                Termos de Uso
              </Link>
            </li>
            <li>
              <button type="button" className={`${item} text-out hover:bg-out-soft`} onClick={logout}>
                Sair
              </button>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function TopBar({ onHelp }: { onHelp: () => void }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 md:gap-6 md:px-6">
        <Link href="/fita" className="text-ink" aria-label="Nodus — início">
          <Wordmark compact />
        </Link>

        <nav className="flex min-w-0 items-center gap-0.5 sm:gap-1" aria-label="Seções">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={`${item.label}  ${item.key}`}
                className={`relative rounded-lg px-1.5 py-1.5 text-sm font-medium transition-colors sm:px-2.5 md:px-3 ${
                  active ? 'text-ink' : 'text-ink-3 hover:text-ink'
                }`}
              >
                {item.label}
                {active ? <span className="absolute inset-x-1.5 -bottom-[11px] h-[2px] rounded-full bg-ink sm:inset-x-2.5 md:inset-x-3" /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:gap-4">
          <div className="hidden sm:block">
            <MonthSwitcher />
          </div>
          {/* No celular não cabe na barra: o tema fica no menu da conta. */}
          <ThemeToggle className="hidden sm:grid" />
          <button
            type="button"
            onClick={onHelp}
            className="hidden h-9 items-center gap-2 rounded-lg px-2 text-xs text-ink-3 hover:text-ink md:flex"
          >
            <span className="kbd">?</span> atalhos
          </button>
          <UserMenu onHelp={onHelp} />
        </div>
      </div>
      <div className="flex justify-center border-t border-rule py-1 sm:hidden">
        <MonthSwitcher />
      </div>
    </header>
  );
}
