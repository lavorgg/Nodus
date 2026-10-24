import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { migrationUrl, shadowUrl } from './src/config/database-url';

// O Prisma 7 não lê a URL do banco de dentro do schema.prisma: ela vem daqui.
// A CLI (migrate deploy, studio) usa a conexão DIRETA, não a do pooler.
// O banco sombra (descartável) só é usado por `db:check` e `migrate dev`, e
// por padrão é o `nodus_shadow` do `npm run db:local`.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: migrationUrl(),
    shadowDatabaseUrl: shadowUrl(),
  },
});
