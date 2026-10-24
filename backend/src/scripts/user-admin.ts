/**
 * Administração de contas pela linha de comando (não há painel de admin nem
 * recuperação por e-mail — de propósito: menos superfície de ataque).
 *
 *   npm run user:unlock -- email@x.com          desfaz o bloqueio de login
 *   npm run user:reset-password -- email@x.com  gera senha nova e derruba as sessões
 *   npm run user:list                           lista as contas (sem dados financeiros)
 *
 * Em produção (imagem Docker, sem tsx): node dist/scripts/user-admin.js <comando> [email]
 * Com banco remoto (Turso), rode na sua máquina com DATABASE_URL/DATABASE_AUTH_TOKEN
 * apontando para ele.
 */
import { randomBytes } from 'node:crypto';
import { configureDatabase, prisma } from '../config/database';
import { unlock } from '../lib/login-throttle';
import { hashPassword } from '../lib/password';

async function main() {
  const [command, rawEmail] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  await configureDatabase();

  switch (command) {
    case 'unlock': {
      if (!email) throw new Error('Informe o e-mail: npm run user:unlock -- email@x.com');
      const removed = await unlock(email);
      console.log(removed ? `Bloqueio removido para ${email}.` : `Nenhum bloqueio ativo para ${email}.`);
      return;
    }
    case 'reset-password': {
      if (!email) throw new Error('Informe o e-mail: npm run user:reset-password -- email@x.com');
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (!user) throw new Error(`Conta não encontrada: ${email}`);
      // 18 bytes → 24 caracteres base64url: forte e fácil de copiar.
      const password = randomBytes(18).toString('base64url');
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(password), sessionVersion: { increment: 1 } },
      });
      await unlock(email);
      console.log(`Senha nova de ${email}: ${password}`);
      console.log('Todas as sessões dessa conta foram encerradas. Peça para trocar a senha em "Minha conta".');
      return;
    }
    case 'list': {
      const users = await prisma.user.findMany({
        select: { email: true, name: true, createdAt: true, _count: { select: { transactions: true } } },
        orderBy: { createdAt: 'asc' },
      });
      for (const u of users) {
        console.log(`${u.email}\t${u.name}\tdesde ${u.createdAt.toISOString().slice(0, 10)}\t${u._count.transactions} lançamentos`);
      }
      console.log(`${users.length} conta(s).`);
      return;
    }
    default:
      throw new Error('Comandos: unlock <email> | reset-password <email> | list');
  }
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
