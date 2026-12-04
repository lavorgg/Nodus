import cookieParser from 'cookie-parser';
import express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { AppError } from './lib/errors';
import { errorHandler } from './middlewares/error';
import { proxyTrust } from './middlewares/proxy-trust';
import { accountRoutes } from './modules/account/account.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { cardsRoutes } from './modules/cards/cards.routes';
import { categoriesRoutes } from './modules/categories/categories.routes';
import { loansRoutes } from './modules/loans/loans.routes';
import { overviewRoutes } from './modules/overview/overview.routes';
import { transactionsRoutes } from './modules/transactions/transactions.routes';

export function createApp() {
  const app = express();

  // Não confiamos em X-Forwarded-For de ninguém: o IP real do cliente chega
  // pelo proxy do Next num cabeçalho autenticado pelo PROXY_SECRET (proxyTrust).
  app.set('trust proxy', false);
  app.disable('x-powered-by');

  // A API só devolve JSON/CSV: a política mais restrita possível.
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  // Limite real do maior corpo legítimo (um lançamento ≈ 300 bytes).
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  if (!env.isTest) {
    // Sem query string nem corpo no log: só método, rota, status e tempo.
    morgan.token('path', (req) => (req as express.Request).path);
    app.use(morgan(env.isProduction ? ':method :path :status :res[content-length] - :response-time ms' : 'dev'));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', proxyTrust);

  // Dados financeiros nunca vão para cache (navegador, CDN ou proxy).
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // Freio geral contra abuso (scripts em loop). Em memória de propósito:
  // é barato e serve de para-choque; os limites que precisam valer entre
  // instâncias (login/cadastro) ficam no banco.
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: env.apiRateLimit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: (req) => ipKeyGenerator(req.clientIp ?? req.ip ?? 'unknown', 56),
      message: { error: 'Muitas requisições. Aguarde alguns minutos.', code: 'RATE_LIMITED' },
    }),
  );

  // Express 5 encaminha rejeições de handlers async para o errorHandler
  // sozinho — não há mais try/catch nem wrapper asyncHandler nos controllers.
  app.use('/api/auth', authRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/categories', categoriesRoutes);
  app.use('/api/cards', cardsRoutes);
  app.use('/api/transactions', transactionsRoutes);
  app.use('/api/loans', loansRoutes);
  app.use('/api/overview', overviewRoutes);

  app.use((_req, _res, next) => next(new AppError(404, 'Rota não encontrada.', 'ROUTE_NOT_FOUND')));
  app.use(errorHandler);

  return app;
}

/**
 * Entrada da Vercel: o Express "zero config" procura src/app.ts e usa o export
 * default como uma Vercel Function. Local e Docker continuam usando
 * src/server.ts (listen + desligamento limpo); os testes usam createApp().
 */
const app = createApp();
export default app;
