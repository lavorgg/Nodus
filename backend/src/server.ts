import { createApp } from './app';
import { configureDatabase, prisma } from './config/database';
import { env } from './config/env';

async function main() {
  await configureDatabase();

  const server = createApp().listen(env.port, () => {
    console.log(`[nodus] API em http://localhost:${env.port} (${env.nodeEnv})`);
  });

  // Desligamento limpo: o container recebe SIGTERM no `docker stop`; terminar
  // as requisições em andamento e fechar o banco evita escrita pela metade.
  const shutdown = (signal: string) => {
    console.log(`[nodus] ${signal} recebido, encerrando...`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch(async (err) => {
  console.error('[nodus] falha ao iniciar:', err);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
