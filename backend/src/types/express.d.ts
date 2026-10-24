export {};

declare global {
  namespace Express {
    interface Request {
      /** Preenchido pelo requireAuth. Use `userIdOf(req)` para ler com segurança. */
      userId?: string;
      /** IP real do cliente, definido pelo proxyTrust (nunca lido de X-Forwarded-For). */
      clientIp?: string;
    }
  }
}
