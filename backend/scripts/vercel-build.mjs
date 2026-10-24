#!/usr/bin/env node
/**
 * Build da API na Vercel (vercel.json → buildCommand).
 *
 * 1. prisma generate      client do Prisma para o schema atual
 * 2. typecheck            tipo errado = deploy falha ANTES de mexer no banco
 * 3. prisma migrate deploy  SÓ em produção (VERCEL_ENV=production), com a
 *    conexão direta (DATABASE_URL_UNPOOLED). Deploys de preview nunca alteram
 *    o banco de produção.
 *
 * A Vercel então empacota src/app.ts (export default) como uma Function.
 */
import { execSync } from 'node:child_process';

const run = (cmd) => {
  console.log(`[vercel-build] $ ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
};

run('npx prisma generate');
run('npx tsc -p tsconfig.build.json --noEmit');

if (process.env.VERCEL_ENV === 'production') {
  if (!process.env.DATABASE_URL_UNPOOLED && !process.env.DIRECT_URL) {
    console.error('[vercel-build] Falta DATABASE_URL_UNPOOLED (conexão direta do Neon) para aplicar as migrações.');
    process.exit(1);
  }
  run('npx prisma migrate deploy');
} else {
  console.log(`[vercel-build] VERCEL_ENV=${process.env.VERCEL_ENV ?? '(local)'}: migrações puladas (só rodam em produção).`);
}
