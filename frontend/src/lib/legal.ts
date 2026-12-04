/**
 * Versão vigente dos Termos de Uso + Política de Privacidade.
 *
 * Mesma string de backend/src/lib/legal.ts. O cadastro envia esta versão e a
 * API recusa se for diferente da dela — mudou o texto aqui, mude lá também.
 */
export const TERMS_VERSION = '2026-12-05.1';
export const TERMS_UPDATED_LABEL = '5 de dezembro de 2026 (empréstimos a receber)';

export interface LegalInfo {
  ownerName: string;
  contactEmail: string;
  /** Provedores que armazenam ou processam dados (operadores, LGPD art. 5º VII). */
  providers: string[];
  configured: boolean;
}

/**
 * Lido em RUNTIME no servidor (as páginas legais são dinâmicas): a mesma
 * build serve para qualquer responsável/ambiente, sem variável de build.
 */
export function legalInfo(): LegalInfo {
  const ownerName = process.env.LEGAL_OWNER_NAME?.trim() ?? '';
  const contactEmail = process.env.LEGAL_CONTACT_EMAIL?.trim() ?? '';
  const providers = (
    process.env.LEGAL_PROVIDERS ??
    'Vercel Inc. (hospedagem do site e da API, Estados Unidos);Neon Inc. (banco de dados, servidores em São Paulo)'
  )
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    ownerName: ownerName || '[defina LEGAL_OWNER_NAME]',
    contactEmail: contactEmail || '[defina LEGAL_CONTACT_EMAIL]',
    providers,
    configured: Boolean(ownerName && contactEmail),
  };
}
