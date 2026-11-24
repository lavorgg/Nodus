'use client';

import { useCallback, useEffect, useState } from 'react';
import { applyTheme, currentChoice, type Theme, type ThemeChoice } from '@/lib/theme';

const EVENT = 'nodus:theme';

/** Escolha de tema + tema efetivo, sincronizados entre o botão e o menu (e com o sistema). */
export function useTheme() {
  const [choice, setChoiceState] = useState<ThemeChoice>('system');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    setChoiceState(currentChoice());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const onSystem = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onChoice = () => setChoiceState(currentChoice());
    mq.addEventListener('change', onSystem);
    window.addEventListener(EVENT, onChoice);
    return () => {
      mq.removeEventListener('change', onSystem);
      window.removeEventListener(EVENT, onChoice);
    };
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    applyTheme(next);
    setChoiceState(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  const theme: Theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
  return { choice, theme, setChoice };
}

/** Botão da barra do topo: liga/desliga o tema escuro (guarda a escolha). */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, setChoice } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setChoice(dark ? 'light' : 'dark')}
      aria-label="Tema escuro"
      aria-pressed={dark}
      title={dark ? 'Tema escuro ligado · clique para o claro' : 'Tema claro · clique para o escuro'}
      className={`h-9 w-9 place-items-center rounded-lg text-ink-2 transition-colors hover:bg-rule-2 hover:text-ink ${className}`}
    >
      {dark ? (
        // Sol: está escuro, o clique leva ao claro.
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" aria-hidden="true">
          <circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10 1.8v2.1M10 16.1v2.1M1.8 10h2.1M16.1 10h2.1M4.2 4.2l1.5 1.5M14.3 14.3l1.5 1.5M4.2 15.8l1.5-1.5M14.3 5.7l1.5-1.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        // Lua: está claro, o clique leva ao escuro.
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" aria-hidden="true">
          <path d="M16.2 12.6A6.8 6.8 0 0 1 7.4 3.8a6.8 6.8 0 1 0 8.8 8.8Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

/** No menu da conta (e no celular, onde o botão não cabe): as três opções, inclusive voltar ao sistema. */
export function ThemeChoiceGroup() {
  const { choice, setChoice } = useTheme();
  return (
    <div className="px-3 py-2">
      <p id="tema-rotulo" className="mb-1.5 text-[12px] text-ink-3">
        Tema
      </p>
      <div role="group" aria-labelledby="tema-rotulo" className="grid grid-cols-3 gap-1 rounded-lg border border-rule bg-paper/40 p-0.5">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={choice === o.value}
            onClick={() => setChoice(o.value)}
            className={`h-8 rounded-md text-[13px] font-medium transition-colors ${
              choice === o.value ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-rule-2 hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
