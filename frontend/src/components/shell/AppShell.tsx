'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SWRConfig } from 'swr';
import { useHotkeys } from '@/hooks/use-hotkeys';
import { fetcher } from '@/lib/api';
import { FilterProvider } from './FilterContext';
import { MonthProvider, useMonth } from './MonthContext';
import { ShortcutsHelp } from './ShortcutsHelp';
import { Toaster } from './Toaster';
import { TopBar } from './TopBar';

function Frame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { shift, goToday } = useMonth();
  const [help, setHelp] = useState(false);

  useHotkeys({
    '[': () => shift(-1),
    ']': () => shift(1),
    t: () => goToday(),
    '1': () => router.push('/fita'),
    '2': () => router.push('/painel'),
    '3': () => router.push('/cartoes'),
    '4': () => router.push('/categorias'),
    '?': () => setHelp(true),
    '/': () => {
      const input = document.getElementById('quick-entry');
      if (input) input.focus();
      else router.push('/fita');
    },
  });

  return (
    <>
      <TopBar onHelp={() => setHelp(true)} />
      <main id="conteudo" className="mx-auto w-full max-w-[1240px] px-4 pt-5 pb-32 md:px-6 md:pt-8 md:pb-16">{children}</main>
      <ShortcutsHelp open={help} onClose={() => setHelp(false)} />
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher,
        keepPreviousData: true,
        revalidateOnFocus: true,
        dedupingInterval: 2000,
        errorRetryCount: 2,
      }}
    >
      <MonthProvider>
        <FilterProvider>
          <Toaster>
            <Frame>{children}</Frame>
          </Toaster>
        </FilterProvider>
      </MonthProvider>
    </SWRConfig>
  );
}
