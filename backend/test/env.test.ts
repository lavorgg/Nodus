import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A API se recusa a subir em produção com configuração insegura. Cada caso
 * reimporta src/config/env com um process.env diferente.
 */
// Sem isto, o dotenv completaria as variáveis com o backend/.env de desenvolvimento.
vi.mock('dotenv', () => ({ default: { config: () => ({}) } }));

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
  vi.resetModules();
});

const STRONG = 'a'.repeat(48);
const PROXY = 'p'.repeat(48);

async function loadWith(vars: Record<string, string | undefined>) {
  vi.resetModules();
  process.env = { ...saved, NODE_ENV: 'production', JWT_SECRET: STRONG, PROXY_SECRET: PROXY, INVITE_CODE: 'convite-longo-1', COOKIE_SECURE: undefined, REGISTRATION_MODE: undefined, ENABLE_DEMO: undefined, ...vars };
  for (const [k, v] of Object.entries(process.env)) if (v === undefined) delete process.env[k];
  // Import dinâmico (com .js, exigido pelo NodeNext) depois do vi.resetModules: env fresco a cada caso.
  return (await import('../src/config/env.js')).env;
}

describe('configuração de produção', () => {
  it('padrões seguros: cookie Secure, cadastro por convite, demo desligada, sessão de 7 dias', async () => {
    const env = await loadWith({});
    expect(env.cookieSecure).toBe(true);
    expect(env.registrationMode).toBe('invite');
    expect(env.demoEnabled).toBe(false);
    expect(env.sessionDays).toBe(7);
  });

  it.each([
    ['JWT_SECRET de desenvolvimento', { JWT_SECRET: 'dev-only-secret-change-me-before-deploying' }, /JWT_SECRET/],
    ['JWT_SECRET curto', { JWT_SECRET: 'curto-demais-1234567' }, /JWT_SECRET/],
    ['sem PROXY_SECRET', { PROXY_SECRET: undefined }, /PROXY_SECRET/],
    ['COOKIE_SECURE=false', { COOKIE_SECURE: 'false' }, /COOKIE_SECURE/],
    ['convite sem INVITE_CODE', { INVITE_CODE: undefined }, /INVITE_CODE/],
  ])('recusa: %s', async (_name, vars, message) => {
    await expect(loadWith(vars)).rejects.toThrow(message);
  });

  it('na Vercel, sem NODE_ENV, vale produção (e as mesmas exigências)', async () => {
    const env = await loadWith({ NODE_ENV: undefined, VERCEL: '1', DATABASE_URL: 'postgresql://u:p@db.exemplo.com/nodus' });
    expect(env.isProduction).toBe(true);
    expect(env.cookieSecure).toBe(true);
    await expect(loadWith({ NODE_ENV: undefined, VERCEL: '1', DATABASE_URL: undefined })).rejects.toThrow(/DATABASE_URL/);
  });

  it('cadastro fechado dispensa INVITE_CODE', async () => {
    const env = await loadWith({ INVITE_CODE: undefined, REGISTRATION_MODE: 'closed' });
    expect(env.registrationMode).toBe('closed');
  });
});
