import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { configureDatabase, prisma } from '../src/config/database';
import { TERMS } from './helpers/fixtures';

/**
 * Configuração de produção simulada: PROXY_SECRET, cadastro por convite e
 * limite de login por IP baixo. O vi.mock é içado para antes dos imports,
 * então o app já nasce com este env (cada arquivo de teste roda isolado,
 * isto não vaza para os outros).
 */
const SECRET = 's'.repeat(40);
vi.mock('../src/config/env', async (importOriginal) => {
  const { env } = await importOriginal<typeof import('../src/config/env')>();
  return {
    env: {
      ...env,
      proxySecret: 's'.repeat(40),
      registrationMode: 'invite',
      inviteCode: 'convite-dos-amigos',
      authRateLimit: 4,
      demoEnabled: false,
    },
  };
});

const app = createApp();

const viaProxy = (ip = '203.0.113.10') => ({ 'x-nodus-proxy-secret': SECRET, 'x-nodus-client-ip': ip });

beforeAll(async () => {
  await configureDatabase();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('API só aceita o proxy do Next', () => {
  it('sem o segredo → 403; com segredo errado → 403; /health continua aberto', async () => {
    const none = await request(app).get('/api/auth/config');
    expect(none.status).toBe(403);
    expect(none.body.code).toBe('PROXY_REQUIRED');

    const wrong = await request(app).get('/api/auth/config').set('x-nodus-proxy-secret', 'x'.repeat(40));
    expect(wrong.status).toBe(403);

    expect((await request(app).get('/api/auth/config').set(viaProxy())).status).toBe(200);
    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('o limite por IP usa o IP enviado pelo proxy — X-Forwarded-For forjado não ajuda', async () => {
    const attempt = (headers: Record<string, string>, i: number) =>
      request(app).post('/api/auth/login').set(headers).send({ email: `ip${i}@x.com`, password: 'qualquer' });

    // 4 permitidos por IP (e-mails diferentes, para não cair no bloqueio por e-mail).
    for (let i = 0; i < 4; i += 1) {
      expect((await attempt({ ...viaProxy('198.51.100.7'), 'x-forwarded-for': `10.0.0.${i}` }, i)).status).toBe(401);
    }
    // Trocar X-Forwarded-For a cada tentativa não zera o contador.
    const blocked = await attempt({ ...viaProxy('198.51.100.7'), 'x-forwarded-for': '10.9.9.9' }, 99);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');

    // Outro cliente real (outro IP vindo do proxy) tem o próprio limite.
    expect((await attempt(viaProxy('198.51.100.8'), 100)).status).toBe(401);
  });
});

describe('cadastro por convite', () => {
  const body = (extra: object) => ({ name: 'Amigo', email: 'amigo@x.com', password: 'senha-forte-123', ...TERMS, ...extra });

  it('sem código ou com código errado → 403; com o código certo → 201', async () => {
    const none = await request(app).post('/api/auth/register').set(viaProxy('192.0.2.1')).send(body({}));
    expect(none.status).toBe(403);
    expect(none.body.code).toBe('BAD_INVITE');

    const wrong = await request(app).post('/api/auth/register').set(viaProxy('192.0.2.1')).send(body({ inviteCode: 'chute' }));
    expect(wrong.body.code).toBe('BAD_INVITE');

    const ok = await request(app).post('/api/auth/register').set(viaProxy('192.0.2.1')).send(body({ inviteCode: 'convite-dos-amigos' }));
    expect(ok.status).toBe(201);
    // Em produção o cookie é __Host- + Secure (o env mockado mantém cookieSecure do teste = false,
    // então aqui só conferimos HttpOnly; o prefixo é coberto pela checagem de config).
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly/);
  });

  it('config pública informa convite e esconde a demo', async () => {
    const res = await request(app).get('/api/auth/config').set(viaProxy());
    expect(res.body.registration).toBe('invite');
    expect(res.body.demo).toBe(false);
  });
});
