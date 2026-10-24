import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { configureDatabase, prisma } from '../src/config/database';
import { signSession } from '../src/lib/jwt';
import { csvField } from '../src/modules/transactions/transactions.service';
import { TERMS } from './helpers/fixtures';

/**
 * Proteções de segurança, contra Express + Postgres real (mesmas migrations).
 * O relógio é controlado só no Date (vi.useFakeTimers({ toFake: ['Date'] })),
 * para atravessar 15 min / 1 h / 24 h de bloqueio sem esperar.
 */
const app = createApp();
const PASSWORD = 'senha-forte-123';

beforeAll(async () => {
  await configureDatabase();
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function signUp(email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ name: 'Ana', email, password: PASSWORD, ...TERMS }).expect(201);
  return agent;
}

const login = (email: string, password: string) => request(app).post('/api/auth/login').send({ email, password });

function clockAt(ms: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ms);
}

describe('bloqueio de login (3 tentativas)', () => {
  it('3ª senha errada bloqueia por 15 min; nem a senha certa entra; depois libera', async () => {
    const email = 'lock1@x.com';
    await signUp(email);
    const t0 = Date.UTC(2026, 9, 24, 12, 0, 0);
    clockAt(t0);

    const r1 = await login(email, 'errada-1');
    expect(r1.status).toBe(401);
    expect(r1.body.code).toBe('BAD_CREDENTIALS');
    expect(r1.body.error).toMatch(/Restam 2 tentativas/);

    const r2 = await login(email, 'errada-2');
    expect(r2.body.error).toMatch(/Resta 1 tentativa/);

    const r3 = await login(email, 'errada-3');
    expect(r3.status).toBe(429);
    expect(r3.body.code).toBe('ACCOUNT_LOCKED');
    expect(r3.body.retryAfter).toBe(15 * 60);
    expect(r3.headers['retry-after']).toBe(String(15 * 60));
    expect(r3.body.error).toMatch(/15 minutos/);

    // Bloqueado: a senha CERTA também é recusada (sem nem conferir).
    const r4 = await login(email, PASSWORD);
    expect(r4.status).toBe(429);
    expect(r4.body.code).toBe('ACCOUNT_LOCKED');

    clockAt(t0 + 14 * 60_000);
    expect((await login(email, PASSWORD)).status).toBe(429);

    clockAt(t0 + 15 * 60_000 + 1000);
    expect((await login(email, PASSWORD)).status).toBe(200);
  });

  it('reincidência: 15 min → 1 h → 24 h; 24 h sem bloqueio volta ao início', async () => {
    const email = 'lock2@x.com';
    await signUp(email);
    let t = Date.UTC(2026, 9, 24, 12, 0, 0);
    const fail3 = async () => {
      clockAt(t);
      await login(email, 'x1');
      await login(email, 'x2');
      return login(email, 'x3');
    };

    expect((await fail3()).body.retryAfter).toBe(15 * 60);
    t += 15 * 60_000 + 1000;
    expect((await fail3()).body.retryAfter).toBe(60 * 60);
    t += 60 * 60_000 + 1000;
    expect((await fail3()).body.retryAfter).toBe(24 * 60 * 60);
    t += 24 * 60 * 60_000 + 1000;
    // Ainda dentro de 24 h do fim do último bloqueio → continua no teto.
    expect((await fail3()).body.retryAfter).toBe(24 * 60 * 60);

    // Mais de 24 h depois do fim do último bloqueio: recomeça em 15 min.
    t += 24 * 60 * 60_000 + 24 * 60 * 60_000 + 1000;
    expect((await fail3()).body.retryAfter).toBe(15 * 60);
  });

  it('login certo zera o contador', async () => {
    const email = 'lock3@x.com';
    await signUp(email);
    await login(email, 'e1');
    await login(email, 'e2');
    expect((await login(email, PASSWORD)).status).toBe(200);
    const again = await login(email, 'e3');
    expect(again.status).toBe(401);
    expect(again.body.error).toMatch(/Restam 2 tentativas/);
  });

  it('e-mail inexistente bloqueia igual (não revela quais contas existem)', async () => {
    const r1 = await login('ninguem@x.com', 'a');
    const r2 = await login('ninguem@x.com', 'b');
    const r3 = await login('ninguem@x.com', 'c');
    expect([r1.status, r2.status, r3.status]).toEqual([401, 401, 429]);
    expect(r1.body.error).toMatch(/Restam 2 tentativas/);
    expect(r3.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('20 tentativas em paralelo não testam mais de 3 senhas', async () => {
    const email = 'lock4@x.com';
    await signUp(email);
    const compare = vi.spyOn(bcrypt, 'compare');
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => login(email, `paralela-${i}`)));
    // O que importa: quantas senhas foram de fato CONFERIDAS, não só as respostas.
    expect(compare).toHaveBeenCalledTimes(3);
    compare.mockRestore();
    const checked = results.filter((r) => r.body.code === 'BAD_CREDENTIALS').length;
    const locked = results.filter((r) => r.body.code === 'ACCOUNT_LOCKED').length;
    expect(checked).toBeLessThanOrEqual(2);
    expect(checked + locked).toBe(20);
    expect((await login(email, PASSWORD)).status).toBe(429);
  });

  it('chutar a senha atual na troca de senha conta para o mesmo bloqueio', async () => {
    const email = 'lock5@x.com';
    const agent = await signUp(email);
    const change = (current: string) => agent.post('/api/auth/password').send({ currentPassword: current, newPassword: 'outra-senha-boa' });
    expect((await change('c1')).status).toBe(422);
    expect((await change('c2')).status).toBe(422);
    expect((await change('c3')).status).toBe(429);
    expect((await login(email, PASSWORD)).status).toBe(429);
  });
});

describe('sessões revogáveis', () => {
  it('trocar a senha derruba as outras sessões e mantém a atual', async () => {
    const email = 'sess1@x.com';
    const phone = await signUp(email);
    const laptop = request.agent(app);
    await laptop.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);

    await phone.post('/api/auth/password').send({ currentPassword: PASSWORD, newPassword: 'nova-senha-forte' }).expect(204);
    expect((await phone.get('/api/auth/me')).status).toBe(200);
    expect((await laptop.get('/api/auth/me')).status).toBe(401);
    expect((await login(email, PASSWORD)).status).toBe(401);
    expect((await login(email, 'nova-senha-forte')).status).toBe(200);
  });

  it('"sair de todos os dispositivos" invalida o cookie atual também', async () => {
    const agent = await signUp('sess2@x.com');
    const cookie = (await agent.get('/api/auth/me')).request.cookies;
    expect(cookie).toBeDefined();
    await agent.post('/api/account/logout-all').expect(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('token sem versão, de outro emissor ou adulterado → 401', async () => {
    await signUp('sess3@x.com');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'sess3@x.com' } });
    const good = signSession(user.id, user.sessionVersion);
    expect((await request(app).get('/api/auth/me').set('Cookie', `nodus_session=${good}`)).status).toBe(200);

    const stale = signSession(user.id, user.sessionVersion + 1);
    expect((await request(app).get('/api/auth/me').set('Cookie', `nodus_session=${stale}`)).status).toBe(401);

    const tampered = good.slice(0, -2) + (good.endsWith('A') ? 'B' : 'A') + good.slice(-1);
    expect((await request(app).get('/api/auth/me').set('Cookie', `nodus_session=${tampered}`)).status).toBe(401);
  });
});

describe('cadastro', () => {
  it('exige aceite dos termos na versão vigente', async () => {
    const base = { name: 'Ana', email: 'terms@x.com', password: PASSWORD };
    const none = await request(app).post('/api/auth/register').send({ ...base, termsVersion: TERMS.termsVersion });
    expect(none.status).toBe(422);
    expect(none.body.fields.acceptTerms).toBeDefined();

    const old = await request(app).post('/api/auth/register').send({ ...base, acceptTerms: true, termsVersion: '2000-01-01' });
    expect(old.status).toBe(409);
    expect(old.body.code).toBe('TERMS_OUTDATED');

    await request(app).post('/api/auth/register').send({ ...base, ...TERMS }).expect(201);
    const saved = await prisma.user.findUniqueOrThrow({ where: { email: 'terms@x.com' } });
    expect(saved.termsVersion).toBe(TERMS.termsVersion);
    expect(saved.termsAcceptedAt).toBeInstanceOf(Date);
  });

  it('recusa senha comum, senha com o e-mail e senha acima de 72 bytes', async () => {
    const send = (email: string, password: string) =>
      request(app).post('/api/auth/register').send({ name: 'Ana', email, password, ...TERMS });
    expect((await send('pw1@x.com', '12345678')).body.fields.password).toBeDefined();
    expect((await send('joaosilva@x.com', 'joaosilva2026')).body.fields.password).toBeDefined();
    // 40 caracteres, 80 bytes: passaria num limite de "72 caracteres".
    expect((await send('pw3@x.com', 'é'.repeat(40))).body.fields.password).toBeDefined();
  });

  it('campo-isca preenchido (robô) é recusado', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bot', email: 'bot@x.com', password: PASSWORD, website: 'http://spam', ...TERMS });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('REJECTED');
  });

  it('/api/auth/config informa o modo de cadastro e a versão dos termos', async () => {
    const res = await request(app).get('/api/auth/config').expect(200);
    expect(res.body).toEqual({ registration: 'open', demo: true, termsVersion: TERMS.termsVersion });
  });
});

describe('direitos do titular (LGPD)', () => {
  it('exporta tudo em JSON, sem hash de senha', async () => {
    const agent = await signUp('lgpd1@x.com');
    const { categories } = (await agent.get('/api/categories')).body;
    await agent.post('/api/transactions').send({ description: 'pão', amountCents: 900, date: '2026-10-01', categoryId: categories[0].id }).expect(201);

    const res = await agent.get('/api/account/export').expect(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="nodus-meus-dados-/);
    const data = JSON.parse(res.text);
    expect(data.user.email).toBe('lgpd1@x.com');
    expect(data.transactions).toHaveLength(1);
    expect(data.categories.length).toBeGreaterThan(5);
    expect(res.text).not.toMatch(/passwordHash|\$2[aby]\$/);
    expect(res.text).not.toMatch(/"userId"/);
  });

  it('excluir a conta pede a senha e apaga tudo (inclusive cartão e pagamentos)', async () => {
    const email = 'lgpd2@x.com';
    const agent = await signUp(email);
    const { categories } = (await agent.get('/api/categories')).body;
    const expense = categories.find((c: { kind: string }) => c.kind === 'EXPENSE');
    const { card } = (await agent.post('/api/cards').send({ name: 'Nu', color: '#6D50C2', closingDay: 3, dueDay: 10 }).expect(201)).body;
    await agent.post('/api/transactions').send({ amountCents: 30000, date: '2026-10-01', categoryId: expense.id, cardId: card.id, installments: 3 }).expect(201);
    const { cards } = (await agent.get('/api/cards?today=2026-10-20')).body;
    const statement = cards[0].statements.find((s: { remainingCents: number }) => s.remainingCents > 0);
    await agent.post(`/api/cards/${card.id}/payments`).send({ statement: statement.statement, amountCents: 100, date: '2026-10-20' }).expect(201);

    expect((await agent.post('/api/account/delete').send({ password: 'errada' })).status).toBe(422);
    await agent.post('/api/account/delete').send({ password: PASSWORD }).expect(204);

    const user = await prisma.user.findUnique({ where: { email } });
    expect(user).toBeNull();
    const orphans = await Promise.all([
      prisma.transaction.count({ where: { description: { contains: '' }, card: { name: 'Nu', userId: card.userId } } }),
      prisma.card.count({ where: { id: card.id } }),
      prisma.cardPayment.count({ where: { cardId: card.id } }),
    ]);
    expect(orphans).toEqual([0, 0, 0]);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await login(email, PASSWORD)).status).toBe(401);
  });

  it('corrige o nome', async () => {
    const agent = await signUp('lgpd3@x.com');
    await agent.patch('/api/account').send({ name: 'Ana Souza' }).expect(200);
    const { account } = (await agent.get('/api/account').expect(200)).body;
    expect(account.name).toBe('Ana Souza');
    expect(account.termsVersion).toBe(TERMS.termsVersion);
  });
});

describe('cabeçalhos e saída', () => {
  it('respostas da API: no-store, CSP fechada, nosniff, sem x-powered-by', async () => {
    const res = await request(app).get('/api/auth/config');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['content-security-policy']).toMatch(/default-src 'none'/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('corpo acima do limite → 413, não 500', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@x.com', password: 'x'.repeat(40_000) });
    expect(res.status).toBe(413);
  });

  it('CSV neutraliza fórmulas (=, +, -, @) no início do texto', () => {
    expect(csvField('=HYPERLINK("http://mal")')).toBe(`"'=HYPERLINK(""http://mal"")"`);
    expect(csvField('+cmd')).toBe("'+cmd");
    expect(csvField('-2+3')).toBe("'-2+3");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField('mercado')).toBe('mercado');
  });
});
