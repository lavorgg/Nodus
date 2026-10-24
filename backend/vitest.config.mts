import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
    // O Postgres embutido leva alguns segundos para subir na primeira vez.
    hookTimeout: 60_000,
    // Os testes de integração compartilham um banco: rodar em série.
    fileParallelism: false,
    // Tudo explícito: os testes não podem herdar segredos/modos do shell
    // (ex.: rodar a checagem pré-publicação com o deploy.env carregado).
    env: {
      NODE_ENV: 'test',
      PROXY_SECRET: '',
      REGISTRATION_MODE: 'open',
      INVITE_CODE: '',
      ENABLE_DEMO: 'true',
      COOKIE_SECURE: 'false',
      SESSION_DAYS: '7',
      DATABASE_URL: 'postgresql://nodus:nodus@localhost:54329/nodus_test',
      JWT_SECRET: 'test-secret-with-enough-length',
      AUTH_RATE_LIMIT: '1000',
      REGISTER_RATE_LIMIT: '1000',
      API_RATE_LIMIT: '100000',
      MAX_USERS: '1000',
    },
  },
});
