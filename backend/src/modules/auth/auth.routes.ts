import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../../config/env';
import { PrismaRateLimitStore } from '../../lib/rate-limit-store';
import { requireAuth } from '../../middlewares/auth';
import { authController } from './auth.controller';

/**
 * Duas camadas contra força bruta:
 *  1. por E-MAIL (login-throttle): 3 erros → bloqueio de 15 min / 1 h / 24 h;
 *  2. por IP (aqui): limita quem testa MUITOS e-mails diferentes (credential
 *     stuffing), que a camada 1 sozinha não pega.
 * Contadores no banco para valer entre instâncias (serverless).
 * IPv6 é agrupado por /56: um único cliente costuma ter um bloco inteiro.
 */
const byClientIp = (req: { clientIp?: string; ip?: string }) => ipKeyGenerator(req.clientIp ?? req.ip ?? 'unknown', 56);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.authRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: byClientIp,
  store: new PrismaRateLimitStore('login'),
  message: { error: 'Muitas tentativas a partir desta rede. Aguarde alguns minutos.', code: 'RATE_LIMITED' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.registerRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: byClientIp,
  store: new PrismaRateLimitStore('register'),
  message: { error: 'Muitos cadastros a partir desta rede. Tente mais tarde.', code: 'RATE_LIMITED' },
});

export const authRoutes = Router();

authRoutes.get('/config', authController.config);
authRoutes.post('/register', registerLimiter, authController.register);
authRoutes.post('/login', loginLimiter, authController.login);
authRoutes.post('/logout', authController.logout);
authRoutes.get('/me', requireAuth, authController.me);
authRoutes.post('/password', requireAuth, loginLimiter, authController.changePassword);
