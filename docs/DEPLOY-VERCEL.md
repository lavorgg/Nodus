# Publicando o Nodus na Vercel (passo a passo)

**Como fica no ar:**

```
navegador ──HTTPS──▶ nodus (projeto Vercel: site Next.js, região São Paulo)
                         │  /api/* com PROXY_SECRET
                         ▼
                     nodus-api (projeto Vercel: API Express como Function, região São Paulo)
                         │  TLS
                         ▼
                     Neon Postgres (criado pelo Marketplace da Vercel, região São Paulo)
```

São **dois projetos na Vercel** apontando para **o mesmo repositório do GitHub**, cada um com a sua pasta (`frontend` e `backend`), e um banco Neon ligado ao projeto da API.

**Custos e limites (planos gratuitos, out/2026):**
- Vercel Hobby: grátis, só para **uso pessoal e não comercial** (é o seu caso). Uma região de Functions por projeto.
- Neon Free: 1 GB por projeto e 100 CU-horas/mês, sobra para você e alguns amigos. O banco **dorme após 5 min sem uso**: a primeira requisição depois disso leva ~1 s a mais. O histórico de restauração é de **6 horas**, então faça backups (passo 12).

Tempo estimado: 40 minutos na primeira vez.

---

## 1. Antes de começar (na sua máquina)

1. Rode o Nodus localmente uma vez com o `iniciar-nodus.cmd`. Isso confirma que tudo funciona e copia os seus dados do `dev.db` para o Postgres local (que fica em `%LOCALAPPDATA%\Nodus\pgdata`, **fora** do OneDrive).
2. Rode os testes: `cd backend && npm test` e `cd ../frontend && npm test`.
3. Com a janela **"Nodus Banco"** aberta (ou `npm run db:local` em outro terminal), na pasta `backend`:
   ```bash
   npm run db:check
   ```
   Deve terminar **sem listar nenhuma alteração** (nenhum `CREATE`, `ALTER` ou `DROP`). Ele confere se a migração escrita à mão produz exatamente o `schema.prisma`, usando o banco descartável `nodus_shadow` do Postgres local. Se listar alguma diferença, **não publique**: me mande a saída.

## 2. Código no GitHub (repositório PRIVADO)

1. Crie um repositório **privado** no GitHub (ex.: `nodus`), sem README.
2. Na pasta `nodus` (a que tem `backend` e `frontend`):
   ```bash
   git init
   git add .
   git status        # confira: NÃO pode aparecer .env, .env.local, deploy.env, dev.db, .pgdata
   git commit -m "Nodus v4"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/nodus.git
   git push -u origin main
   ```
   Se algum desses arquivos aparecer no `git status`, pare e verifique o `.gitignore` antes do commit.

## 3. Gerar os segredos

Rode três vezes e anote cada resultado num gerenciador de senhas:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Nome | Para quê |
|---|---|
| `JWT_SECRET` | assina as sessões (só na API) |
| `PROXY_SECRET` | o site prova para a API que é ele (igual nos dois projetos) |
| `INVITE_CODE` | o código que você passa para os amigos (pode usar só os 16 primeiros caracteres) |

## 4. Projeto da API na Vercel

1. Vercel → **Add New… → Project** → importe o repositório `nodus`.
2. **Project Name:** `nodus-api`.
3. **Root Directory:** clique em *Edit* e escolha **`backend`**.
4. **Framework Preset:** deve aparecer **Express** sozinho. O `backend/vercel.json` já define o build e a região São Paulo (`gru1`).
5. **Environment Variables** (ainda nesta tela):

   | Nome | Valor |
   |---|---|
   | `JWT_SECRET` | o gerado no passo 3 |
   | `PROXY_SECRET` | o gerado no passo 3 |
   | `INVITE_CODE` | o gerado no passo 3 |
   | `REGISTRATION_MODE` | `invite` |
   | `APP_TIMEZONE` | `America/Sao_Paulo` |

   **Não crie `NODE_ENV`.** Na Vercel a API já se considera em produção sozinha. Com `NODE_ENV=production` definido, o `npm install` do build pula as ferramentas de build (Prisma CLI, TypeScript) e o deploy quebra.

6. Clique em **Deploy**. **Esse primeiro deploy vai falhar** ("Falta DATABASE_URL_UNPOOLED"): ainda não existe banco. É esperado.

## 5. Criar o banco (Neon, pelo Marketplace)

1. No projeto `nodus-api` → aba **Storage** → **Create Database** → **Neon** (Serverless Postgres).
2. **Região: São Paulo (`aws-sa-east-1`).** Isso importa: a Política de Privacidade diz São Paulo, e cada consulta fica perto da API.
3. Plano **Free**. Nome: `nodus`.
4. Ao conectar ao projeto, marque o ambiente **Production** e **desmarque Preview**: deploys de teste não podem mexer no banco de produção. Deixe o prefixo das variáveis **vazio**.
5. Confira em **Settings → Environment Variables** que existem:
   - `DATABASE_URL`: o host tem **`-pooler`** (usada pela API)
   - `DATABASE_URL_UNPOOLED`: o host é **sem** `-pooler` (usada só pelas migrações)

   Se os nomes vierem diferentes, crie essas duas manualmente, copiando as URLs do painel do Neon (**Connect**, com e sem *Connection pooling*). As duas precisam terminar com `?sslmode=require`.

## 6. Publicar a API

1. **Deployments** → no último deploy, **⋯ → Redeploy**.
2. No log de build, procure:
   ```
   [vercel-build] $ npx prisma migrate deploy
   Applying migration `20261024200000_init_postgres`
   ```
3. Anote o domínio de produção em **Settings → Domains** (ex.: `https://nodus-api.vercel.app`). Use **esse**, não a URL comprida de um deploy específico: as URLs de deploy ficam protegidas por login da Vercel.
4. Teste no terminal. **403 é o resultado certo**, porque a API só aceita o site:
   ```bash
   curl https://nodus-api.vercel.app/api/auth/config
   # {"error":"Acesso direto à API não é permitido.","code":"PROXY_REQUIRED"}
   ```

## 7. Levar os seus dados para o Neon (opcional, ANTES de criar qualquer conta lá)

A importação só roda em banco vazio. Na sua máquina, com o `db:local` ligado:

```powershell
cd backend
npm run db:export -- meu-backup.json

# aponte para o Neon só nesta janela (URL SEM -pooler, a DATABASE_URL_UNPOOLED):
$env:DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require"
npm run db:import -- meu-backup.json
Remove-Item Env:DATABASE_URL
```

O script mostra as quantidades e as somas dos dois lados e só termina "conferida" se baterem. **Apague o `meu-backup.json` depois**: ele tem os dados financeiros e os hashes de senha.

## 8. Projeto do site na Vercel

1. **Add New… → Project** → o **mesmo** repositório.
2. **Project Name:** `nodus`. **Root Directory:** **`frontend`**. **Framework:** Next.js (automático).
3. **Environment Variables:**

   | Nome | Valor |
   |---|---|
   | `API_URL` | o domínio da API do passo 6 (ex.: `https://nodus-api.vercel.app`) |
   | `PROXY_SECRET` | **o mesmo** do projeto da API |
   | `LEGAL_OWNER_NAME` | seu nome (aparece na Política e nos Termos) |
   | `LEGAL_CONTACT_EMAIL` | um e-mail que você leia (canal LGPD) |
   | `LEGAL_PROVIDERS` | `Vercel Inc. (hospedagem do site e da API, Estados Unidos);Neon Inc. (banco de dados, servidores em São Paulo)` |

4. **Deploy.** Confira em **Settings → Functions** que a região é **São Paulo (gru1)** (o `frontend/vercel.json` já pede isso).

## 9. Conferência (10 minutos, não pule)

Antes, rode a checagem automática com os valores de produção:

```bash
cp deploy.env.example deploy.env      # preencha; NÃO commite
node --env-file=deploy.env scripts/predeploy-check.mjs --full
```

Depois, no site publicado:

- [ ] `https://nodus.vercel.app` abre a tela de entrada, o aviso de cookies aparece e Privacidade e Termos mostram **o seu nome e e-mail**.
- [ ] Entre com a sua conta importada **ou** crie uma com o código de convite.
- [ ] Lance algo na Fita, abra o Painel e os Cartões.
- [ ] Erre a senha 3 vezes numa conta de teste → aparece o bloqueio de 15 min.
- [ ] Cabeçalhos: `curl -I https://nodus.vercel.app/entrar` mostra `content-security-policy`, `strict-transport-security`, `x-frame-options: DENY`.
- [ ] [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory) no seu domínio: nota A ou A+.
- [ ] O restante da lista em `docs/SEGURANCA.md` → "Revisão manual antes de publicar".

## 10. Convidar os amigos e fechar o cadastro

1. Mande o link e o `INVITE_CODE` por mensagem privada.
2. Quando todos tiverem entrado: projeto `nodus-api` → Settings → Environment Variables → `REGISTRATION_MODE` = `closed` → **Redeploy**.

## 11. Dia a dia

- **Atualizar o app:** `git push` na `main` publica os dois projetos sozinho. Mudanças no `schema.prisma` precisam de uma migração nova (`npm run db:migrate:dev -- --name descricao` localmente, com o `db:local` ligado), que é aplicada no deploy de produção.
- **Alguém bloqueado ou esqueceu a senha:** na sua máquina, com `$env:DATABASE_URL` apontando para o Neon (URL sem `-pooler`):
  `npm run user:unlock -- email@x.com` ou `npm run user:reset-password -- email@x.com`.
- **Logs:** projeto `nodus-api` → **Logs**.

## 12. Backups (o plano gratuito só guarda 6 horas)

Uma vez por semana, com `$env:DATABASE_URL` apontando para o Neon:

```powershell
npm run db:export -- backup-AAAA-MM-DD.json
```

Guarde num lugar protegido (disco criptografado ou cofre de senhas) e apague backups com mais de 30 dias: é o prazo que a Política de Privacidade promete.

## Se algo der errado

| Sintoma | Causa e solução |
|---|---|
| Build da API: `Falta DATABASE_URL_UNPOOLED` | Banco não conectado ao ambiente Production (passo 5). |
| Build da API: erro de TypeScript | O deploy parou antes de mexer no banco. Rode `npm run typecheck` localmente. |
| Site: "Servidor mal configurado" (500 `MISCONFIGURED`) | `API_URL` sem `https://` ou `PROXY_SECRET` ausente no projeto do site. |
| Site: toda ação dá "Acesso direto à API não é permitido" | `PROXY_SECRET` diferente entre os dois projetos. Corrija e faça Redeploy dos dois. |
| API: `Configuração inválida` nos logs | A mensagem diz qual variável falta. Corrija e faça Redeploy. |
| Primeira tela lenta depois de um tempo parado | O Neon gratuito dorme após 5 min. Normal; as seguintes ficam rápidas. |
| `db:import` diz que o banco já tem contas | Alguém criou conta antes da importação. Importe num banco novo (Neon → Branches) ou apague as contas. |
