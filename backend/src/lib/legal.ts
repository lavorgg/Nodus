/**
 * Versão vigente dos Termos de Uso + Política de Privacidade.
 *
 * O cadastro grava a versão aceita (User.termsVersion) e a data. Ao mudar o
 * texto das páginas de forma relevante, troque esta string E a do frontend
 * (frontend/src/lib/legal.ts) — a API recusa cadastro com versão diferente,
 * então os dois lados não ficam dessincronizados sem ninguém perceber.
 */
export const TERMS_VERSION = '2026-12-05.1';
