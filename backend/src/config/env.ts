import dotenv from 'dotenv';
import { z } from 'zod';
import { LOCAL_DATABASE_URL } from './database-url';

dotenv.config({ quiet: true });

const DEV_SECRET = 'dev-only-secret-change-me-before-deploying';

const bool = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v ?? fallback) === 'true');

const schema = z
  .object({
    // Na Vercel (VERCEL=1) o padrão é produção: lá NÃO se define NODE_ENV como
    // variável do projeto, porque com NODE_ENV=production o `npm install` do
    // build pula as devDependencies (CLI do Prisma, TypeScript) e o build quebra.
    NODE_ENV: z.enum(['development', 'production', 'test']).default(process.env.VERCEL ? 'production' : 'development'),
    PORT: z.coerce.number().int().positive().default(3333),
    // Postgres. Vazio fora de produção = Postgres embutido (`npm run db:local`).
    DATABASE_URL: z
      .string()
      .optional()
      .refine((v) => !v?.startsWith('file:'), {
        message:
          'O Nodus agora usa Postgres. Apague a linha DATABASE_URL do backend/.env (em desenvolvimento o banco de `npm run db:local` é usado sozinho) e traga seus dados com: npm run db:import-sqlite -- prisma/dev.db',
      })
      .refine((v) => !v || v.startsWith('file:') || /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL precisa começar com postgresql://'),
    // Conexões por instância. Baixo em serverless (cada instância tem o seu pool).
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
    JWT_SECRET: z.string().min(16, 'JWT_SECRET precisa ter ao menos 16 caracteres.').default(DEV_SECRET),
    SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    // Vazio = decide pelo ambiente: produção → true (só HTTPS), dev/test → false.
    COOKIE_SECURE: z.enum(['true', 'false']).optional(),
    APP_TIMEZONE: z.string().default('America/Sao_Paulo'),
    // Logins por IP a cada 15 min (além do bloqueio por e-mail: 3 erros).
    AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
    // Cadastros por IP por hora.
    REGISTER_RATE_LIMIT: z.coerce.number().int().positive().default(5),
    // Requisições por IP a cada 15 min em toda a API (freio contra abuso).
    API_RATE_LIMIT: z.coerce.number().int().positive().default(1500),
    // open = qualquer um cria conta · invite = só com INVITE_CODE · closed = ninguém.
    REGISTRATION_MODE: z.enum(['open', 'invite', 'closed']).optional(),
    INVITE_CODE: z.string().optional(),
    MAX_USERS: z.coerce.number().int().min(1).max(10_000).default(25),
    // Segredo compartilhado entre o proxy /api do Next e esta API. Com ele
    // definido, a API recusa qualquer requisição que não venha do proxy.
    PROXY_SECRET: z.string().optional(),
    // Conta de demonstração (botão na tela de login + seed).
    ENABLE_DEMO: z.enum(['true', 'false']).optional(),
  })
  .superRefine((value, ctx) => {
    const prod = value.NODE_ENV === 'production';
    const mode = value.REGISTRATION_MODE ?? (prod ? 'invite' : 'open');

    if (prod) {
      if (!value.DATABASE_URL) {
        ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'Em produção, defina DATABASE_URL (Postgres).' });
      }
      // Falha rápida: com o segredo de desenvolvimento qualquer pessoa forja sessões.
      if (value.JWT_SECRET === DEV_SECRET || value.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message: 'Em produção, defina JWT_SECRET próprio com 32+ caracteres.',
        });
      }
      if (!value.PROXY_SECRET || value.PROXY_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['PROXY_SECRET'],
          message: 'Em produção, defina PROXY_SECRET (32+ caracteres), igual no frontend e na API.',
        });
      }
      if (value.COOKIE_SECURE === 'false') {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SECURE'],
          message: 'Em produção o cookie de sessão precisa ser Secure (HTTPS). Remova COOKIE_SECURE=false.',
        });
      }
    }
    if (value.PROXY_SECRET !== undefined && value.PROXY_SECRET !== '' && value.PROXY_SECRET.length < 32) {
      ctx.addIssue({ code: 'custom', path: ['PROXY_SECRET'], message: 'PROXY_SECRET precisa ter 32+ caracteres.' });
    }
    if (mode === 'invite' && (!value.INVITE_CODE || value.INVITE_CODE.length < 12)) {
      ctx.addIssue({
        code: 'custom',
        path: ['INVITE_CODE'],
        message: 'Com cadastro por convite, defina INVITE_CODE com 12+ caracteres (ou REGISTRATION_MODE=closed).',
      });
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Configuração inválida:\n${issues}`);
}

const d = parsed.data;
const isProduction = d.NODE_ENV === 'production';

export const env = {
  nodeEnv: d.NODE_ENV,
  isProduction,
  isTest: d.NODE_ENV === 'test',
  port: d.PORT,
  databaseUrl: d.DATABASE_URL || LOCAL_DATABASE_URL,
  dbPoolMax: d.DB_POOL_MAX,
  jwtSecret: d.JWT_SECRET,
  sessionDays: d.SESSION_DAYS,
  cookieSecure: d.COOKIE_SECURE ? d.COOKIE_SECURE === 'true' : isProduction,
  timezone: d.APP_TIMEZONE,
  authRateLimit: d.AUTH_RATE_LIMIT,
  registerRateLimit: d.REGISTER_RATE_LIMIT,
  apiRateLimit: d.API_RATE_LIMIT,
  registrationMode: d.REGISTRATION_MODE ?? (isProduction ? 'invite' : 'open'),
  inviteCode: d.INVITE_CODE || undefined,
  maxUsers: d.MAX_USERS,
  proxySecret: d.PROXY_SECRET || undefined,
  demoEnabled: bool(isProduction ? 'false' : 'true').parse(d.ENABLE_DEMO),
} as const;
