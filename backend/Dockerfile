# syntax=docker/dockerfile:1
#
# Imagem da API em 4 estágios:
#   deps    → instala tudo (inclui CLI do Prisma) e gera o client
#   build   → compila TypeScript para dist/
#   migrate → reaproveita o build para rodar `prisma migrate deploy` (serviço
#             próprio no compose; roda e termina antes da API subir)
#   runtime → só dependências de produção + dist/, usuário sem privilégios
#
# node:22-slim (Debian/glibc): o driver `pg` é JS puro, mas o motor de
# migrações do Prisma (binário) é mais testado em glibc.

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# O postinstall (prisma generate) precisa do schema e do prisma.config.ts,
# que por sua vez importa as URLs padrão do banco.
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY src/config/database-url.ts ./src/config/database-url.ts
RUN npm ci

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

FROM build AS migrate
ENV NODE_ENV=production
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
# Só dependências de produção. Três detalhes:
#  - `prisma` e `typescript` são peers OPCIONAIS do @prisma/client; com eles no
#    lockfile como dev, o npm os instala mesmo com --omit=dev. Tirar as
#    devDependencies do package.json + --omit=peer corta a CLI (e ~250 MB).
#  - NÃO usar --omit=optional: dependências opcionais de plataforma podem ser
#    necessárias em runtime.
#  - --ignore-scripts: o postinstall chamaria a CLI do Prisma, que não existe
#    aqui (o client já veio compilado dentro de dist/).
RUN node -e "const p=require('./package.json');delete p.devDependencies;delete p.scripts.postinstall;require('fs').writeFileSync('package.json',JSON.stringify(p,null,2))" \
 && npm install --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3333
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3333/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
