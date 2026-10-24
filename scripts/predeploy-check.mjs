#!/usr/bin/env node
/**
 * Revisão antes da publicação — roda tudo o que dá para conferir por máquina.
 *
 *   node --env-file=deploy.env scripts/predeploy-check.mjs          # só configuração e repositório
 *   node --env-file=deploy.env scripts/predeploy-check.mjs --full   # + audit, typecheck, testes e build
 *
 * deploy.env = as variáveis de PRODUÇÃO dos dois lados (copie de deploy.env.example).
 * Não commite esse arquivo. Sai com código 1 se algo bloquear a publicação.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const full = process.argv.includes('--full');
const results = [];

const ok = (name, detail = '') => results.push({ level: 'ok', name, detail });
const fail = (name, detail = '') => results.push({ level: 'fail', name, detail });
const warn = (name, detail = '') => results.push({ level: 'warn', name, detail });
const check = (cond, name, detail) => (cond ? ok(name) : fail(name, detail));

const DEV_SECRET = 'dev-only-secret-change-me-before-deploying';
function isPrivate(host) {
  return isPrivateHost(host);
}
const isPrivateHost = (host) =>
  host === 'localhost' || !host.includes('.') || /^(10|127)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);

// ── 1. Segredos e sessão ─────────────────────────────────────────────────────
const jwt = env.JWT_SECRET ?? '';
check(jwt.length >= 32 && jwt !== DEV_SECRET, 'JWT_SECRET próprio com 32+ caracteres', 'gere um novo; nunca reutilize o de desenvolvimento');
const proxy = env.PROXY_SECRET ?? '';
check(proxy.length >= 32, 'PROXY_SECRET com 32+ caracteres (igual no site e na API)', 'sem ele a API aceita acesso direto');
check(!jwt || jwt !== proxy, 'JWT_SECRET e PROXY_SECRET são diferentes', 'vazar um não pode entregar o outro');
check(env.COOKIE_SECURE !== 'false', 'cookie de sessão Secure (COOKIE_SECURE não é false)', 'remova COOKIE_SECURE=false');
check(env.ENABLE_DEMO !== 'true', 'conta demo desligada (ENABLE_DEMO não é true)', 'a senha da demo é pública');
const days = Number(env.SESSION_DAYS ?? 7);
check(days >= 1 && days <= 30, 'SESSION_DAYS entre 1 e 30', `atual: ${env.SESSION_DAYS}`);

// ── 2. Cadastro ──────────────────────────────────────────────────────────────
const mode = env.REGISTRATION_MODE ?? 'invite';
if (mode === 'open') warn('cadastro ABERTO (REGISTRATION_MODE=open)', 'qualquer pessoa cria conta: você vira controlador de dados de desconhecidos');
else ok(`cadastro ${mode === 'invite' ? 'por convite' : 'fechado'}`);
if (mode === 'invite') {
  const code = env.INVITE_CODE ?? '';
  check(code.length >= 12, 'INVITE_CODE com 12+ caracteres', 'código curto é adivinhável');
  check(!/convite-dos-amigos|exemplo|changeme|troque/i.test(code), 'INVITE_CODE não é um valor de exemplo');
}

// ── 3. Destino da API e HTTPS ────────────────────────────────────────────────
try {
  const api = new URL(env.API_URL ?? '');
  check(api.protocol === 'https:' || isPrivate(api.hostname), 'API_URL usa HTTPS (ou rede privada)', `atual: ${env.API_URL}`);
} catch {
  fail('API_URL definida e válida', `atual: ${env.API_URL ?? '(vazia)'}`);
}
check(env.FORCE_HTTPS !== 'false', 'redirecionamento HTTP→HTTPS ligado (FORCE_HTTPS não é false)');

// ── 4. Banco (Postgres) ─────────────────────────────────────────────────────
const parseDb = (raw) => {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
};
const db = parseDb(env.DATABASE_URL ?? '');
if (!db) fail('DATABASE_URL definida (Postgres)', 'copie a URL COM pooler do painel do Neon');
else {
  check(/^postgres(ql)?:$/.test(db.protocol), 'DATABASE_URL é Postgres', `protocolo: ${db.protocol}`);
  const remote = !isPrivate(db.hostname);
  if (remote) check(/^(require|verify-full|verify-ca)$/.test(db.searchParams.get('sslmode') ?? ''), 'DATABASE_URL exige TLS (sslmode=require)', 'sem TLS a senha do banco e os dados trafegam abertos');
  if (db.hostname.endsWith('neon.tech')) {
    check(db.hostname.includes('-pooler'), 'DATABASE_URL usa o pooler do Neon (host com "-pooler")', 'em serverless, sem pooler as conexões estouram');
    const direct = parseDb(env.DATABASE_URL_UNPOOLED ?? env.DIRECT_URL ?? '');
    check(Boolean(direct) && !direct.hostname.includes('-pooler'), 'DATABASE_URL_UNPOOLED (conexão direta) definida para as migrações', 'o prisma migrate deploy não funciona pelo pooler');
    if (!db.hostname.includes('sa-east-1')) warn('banco fora de São Paulo', `host: ${db.hostname}. Funciona, mas cada consulta cruza o continente (e a Política diz São Paulo)`);
  }
}

// ── 5. LGPD: identificação do controlador ───────────────────────────────────
check(Boolean(env.LEGAL_OWNER_NAME?.trim()), 'LEGAL_OWNER_NAME definido (Política e Termos)');
check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.LEGAL_CONTACT_EMAIL ?? ''), 'LEGAL_CONTACT_EMAIL é um e-mail válido (canal do titular)');

// ── 6. Repositório: nada de segredo ou dado pessoal versionado ──────────────
const versionOf = (file) => /TERMS_VERSION = '([^']+)'/.exec(readFileSync(path.join(root, file), 'utf8'))?.[1];
const vb = versionOf('backend/src/lib/legal.ts');
const vf = versionOf('frontend/src/lib/legal.ts');
check(vb && vb === vf, 'TERMS_VERSION igual no backend e no frontend', `backend ${vb} × frontend ${vf}`);

if (existsSync(path.join(root, '.git'))) {
  const tracked = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n');
  const leaked = tracked.filter((f) => /(^|\/)\.env(\.local|\.production)?$|\.db(-wal|-shm|-journal)?$|deploy\.env$/.test(f));
  check(leaked.length === 0, 'nenhum .env, deploy.env ou banco .db versionado no git', leaked.join(', '));
} else {
  warn('pasta sem git', 'ao subir para o GitHub, confira que .env, .env.local, deploy.env e *.db ficaram de fora (.gitignore)');
}

// ── 7. Completo: dependências, tipos, testes e build ────────────────────────
if (full) {
  for (const app of ['backend', 'frontend']) {
    const run = (cmd, name) => {
      try {
        execSync(cmd, { cwd: path.join(root, app), stdio: 'pipe', encoding: 'utf8', env: { ...process.env, NODE_ENV: undefined } });
        ok(`${app}: ${name}`);
      } catch (err) {
        const out = `${err.stdout ?? ''}${err.stderr ?? ''}`.trim().split('\n').slice(-6).join(' | ');
        fail(`${app}: ${name}`, out);
      }
    };
    run('npm audit --omit=dev --audit-level=moderate', 'npm audit (produção) sem vulnerabilidades moderadas+');
    run('npm run typecheck', 'typecheck');
    run('npm test', 'testes');
    run('npm run build', 'build de produção');
  }
} else {
  warn('checagens de código puladas', 'rode com --full antes de publicar');
}

// ── Relatório ────────────────────────────────────────────────────────────────
const icon = { ok: '✔', warn: '!', fail: '✘' };
for (const r of results) console.log(`${icon[r.level]} ${r.name}${r.detail && r.level !== 'ok' ? `\n    → ${r.detail}` : ''}`);
const failures = results.filter((r) => r.level === 'fail').length;
const warnings = results.filter((r) => r.level === 'warn').length;
console.log(`\n${failures ? `✘ ${failures} bloqueio(s)` : '✔ nada bloqueia a publicação'}${warnings ? ` · ${warnings} aviso(s) para ler` : ''}`);
console.log('Itens que só um humano confere: docs/SEGURANCA.md → "Revisão manual antes de publicar".');
process.exit(failures ? 1 : 0);
