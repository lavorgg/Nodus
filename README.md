# Nodus

**Finanças pessoais anotadas em uma linha.** Em vez de formulário, você escreve como falaria:

```
42,90 mercado ontem          → despesa · R$ 42,90 · Mercado · ontem
+7250 salário dia 5          → receita · R$ 7.250,00 · Salário · dia 5
uber 23                      → despesa · R$ 23,00 · Transporte (aprendido do seu histórico)
35 #rest almoço com o time   → #tag escolhe a categoria (basta o começo do nome)
89,90 farmácia @nubank       → compra no cartão: despesa hoje, sai da conta quando pagar a fatura
3000 notebook 10x @nubank    → 10 parcelas de R$ 300, uma em cada fatura
```

O Nodus entende valor, tipo, categoria e data, mostra uma prévia do que entendeu **antes** de salvar, e transforma o mês num painel com oito visualizações e leituras em linguagem natural.

Prefere campos? O botão **Novo lançamento** (ou a tecla `n`) abre um formulário com tipo, valor, data, categoria, cartão e parcelas, **forma de pagamento** (Pix, débito, dinheiro, boleto, cheque, transferência) e **observação**. Os dois caminhos gravam o mesmo lançamento, e qualquer lançamento pode ganhar observação depois, abrindo-o na fita.

---

## Sumário

0. [Atualizando de uma versão anterior](#0-atualizando-de-uma-versão-anterior-sem-perder-dados)
1. [O que tem aqui](#1-o-que-tem-aqui)
2. [Rodando na sua máquina (passo a passo)](#2-rodando-na-sua-máquina-passo-a-passo)
3. [Rodando com Docker](#3-rodando-com-docker)
4. [Como usar](#4-como-usar)
5. [Arquitetura](#5-arquitetura)
6. [Decisões e trade-offs](#6-decisões-e-trade-offs)
7. [O que foi validado (e como)](#7-o-que-foi-validado-e-como)
8. [Limitações conhecidas e próximos passos](#8-limitações-conhecidas-e-próximos-passos)
9. [Problemas comuns](#9-problemas-comuns)
10. Segurança e LGPD → [docs/SEGURANCA.md](docs/SEGURANCA.md)

---

## 0. Atualizando de uma versão anterior (sem perder dados)

### Para a v4.4 (empréstimos a receber)

Uma migração nova (`20261205000000_emprestimos_a_receber`) que **só cria duas tabelas** (`loans` e `loan_repayments`). Nenhum lançamento existente muda: um empréstimo lançado antes como despesa continua despesa até você abrir o lançamento e clicar em **"Converter em a receber"**.

- **Na Vercel:** o deploy de produção aplica a migração sozinho. No log, procure `Applying migration 20261205000000_emprestimos_a_receber`.
- **Na sua máquina:** `iniciar-nodus.cmd` aplica sozinho (ou `npm run db:migrate` com o `db:local` ligado).
- **Conferência (recomendada, uma vez):** `npm run db:check` no backend. A migração foi escrita à mão no formato do Prisma 7.10.1; deve terminar sem listar nenhuma alteração.
- **Backup:** `db:export` passa a incluir `loans` e `loanRepayments`. Backups antigos continuam importando (contam como zero empréstimos).
- A Política de Privacidade ganhou a revisão **2026-12-05.1** (lista os dados de empréstimos). Sem novo aceite obrigatório.

### Para a v4.3 (tema escuro)

**Sem migração.** A Política de Privacidade ganhou a revisão **2026-11-24.2**: a tabela de cookies passa a listar o cookie de preferência `nodus_tema` e o filtro guardado na aba (`nodus:filtro`, que faltava desde a v4.2). Quem já tem conta vê o aviso de versão nova em Minha conta; não há novo aceite obrigatório.

### Para a v4.2 (filtros no Painel e na Fita)

**Sem migração** e sem dependência nova: é só publicar (merge na `main`) ou, na sua máquina, `git pull` e reiniciar a API e o site.

### Para a v4.1 (formulário, forma de pagamento e observação)

Uma migração nova (`20261124120000_forma_pagamento_observacao`) que **só adiciona duas colunas vazias** em `transactions`. Nenhum lançamento existente muda: os antigos ficam com forma "não informada" e sem observação.

- **Na Vercel:** o deploy de produção aplica a migração sozinho (`npx prisma migrate deploy` no build). No log, procure `Applying migration 20261124120000_forma_pagamento_observacao`.
- **Na sua máquina:** `iniciar-nodus.cmd` aplica sozinho. Manual: com o `npm run db:local` ligado, `cd backend` → `npm install` → `npm run db:migrate`.
- **Conferência (recomendada, uma vez):** `npm run db:check` no backend, com o `db:local` ligado. Deve terminar sem listar nenhuma alteração.

### Para a v4 (Postgres)

O banco saiu do SQLite (arquivo `prisma\dev.db`) para o **Postgres**: é o que a Vercel suporta (via Neon). Na sua máquina continua sem instalar nada: o Postgres vem embutido pelo npm (`npm run db:local`).

**Jeito fácil (Windows):** extraia o zip por cima da pasta e dê dois cliques no `iniciar-nodus.cmd`. Ele instala o que falta, liga o banco numa janela "Nodus Banco", cria as tabelas e, **se encontrar o seu `backend\prisma\dev.db` antigo, copia todos os dados para o Postgres** (conferindo quantidades e somas). O `dev.db` fica intacto como cópia de segurança.

**Jeito manual:**

1. No `backend\.env`, **apague a linha `DATABASE_URL="file:./prisma/dev.db"`** (sem ela, a API usa o Postgres local). Se esquecer, a API avisa exatamente isso.
2. `cd backend` → `npm install`
3. Terminal 1: `npm run db:local` (deixe aberto)
4. Terminal 2: `npm run db:bootstrap` (migra e copia o `prisma/dev.db`)
5. `npm run dev` no backend e no frontend, como sempre.

Inclui tudo da v3.2 abaixo; se você ainda está na v3.1 ou antes, o `db:import-sqlite` entende os bancos antigos também.

### Para a v3.2 (segurança, LGPD e acessibilidade)

Tudo sobre o que mudou e por quê está em **[docs/SEGURANCA.md](docs/SEGURANCA.md)**. Para atualizar:

1. **Pare** a API e o site e **faça uma cópia** de `backend\prisma\dev.db`.
2. Extraia o zip por cima da pasta (ele não contém `.env`, `.env.local`, `dev.db` nem `node_modules`).
3. No **backend**: `npm install` e `npm run db:migrate` (migração `seguranca`: só **adiciona** colunas e tabelas, não mexe nos seus lançamentos).
4. No **frontend**: `npm install` (Next 16.4.3: a 16.4.0 tinha uma falha crítica de execução remota de código).
5. Seu `backend/.env` antigo continua funcionando em desenvolvimento. As variáveis novas (convite, segredo do proxy, dados legais) só são obrigatórias em **produção**: veja `backend/.env.example`, `frontend/.env.example` e `deploy.env.example`.

O que muda no uso: 3 senhas erradas seguidas bloqueiam o login por 15 min (reincidência: 1 h, depois 24 h); a sessão dura 7 dias; existe a tela **Minha conta** (menu do usuário), com troca de senha, "sair de todos os dispositivos", baixar seus dados e excluir a conta.

### Para a v3.1

**Já está na versão com cartões (v3) e só quer a correção v3.1?** Pare a API e o site (`Ctrl+C` nos dois terminais), extraia o zip por cima da pasta e rode `npm run dev` de novo no backend e no frontend. Não há migração nem dependência nova, e seus dados ficam onde estão. A v3.1 corrige o cadastro/login que "não fazia nada" quando o site era aberto por `127.0.0.1` ou pelo endereço *Network* do `npm run dev` (veja a seção 9).

Se você vem de uma versão sem cartões:

1. **Pare** a API e o site (`Ctrl+C` nos dois terminais).
2. **Faça uma cópia de segurança** de `backend\prisma\dev.db` (copie o arquivo para outro lugar).
3. **Extraia o zip por cima da pasta atual**, aceitando substituir os arquivos. O zip não contém `.env`, `.env.local`, `dev.db` nem `node_modules`, então seus dados e configurações ficam onde estão. Nenhum arquivo da versão anterior foi removido, só alterados e adicionados.
4. No **backend**:
   ```bash
   cd backend
   npm install          # regera o client do Prisma para o schema novo
   npm run db:migrate   # aplica a migração "cartoes" no seu banco
   npm run dev
   ```
   A migração cria as tabelas de cartões e pagamentos e adiciona colunas aos lançamentos, **copiando todos os existentes**. Eles continuam exatamente iguais, tratados como "saiu da conta".
   (Opcional: `npm run db:seed` recria **só** a conta demo, agora com cartões. Suas outras contas não são tocadas.)
5. No **frontend**: `npm run dev` (não há dependência nova).
6. Abra **Cartões**, cadastre seus cartões e passe a lançar com `@nome`.

> **Atalho mudou:** a tecla `3` agora abre **Cartões**; **Categorias** passou para `4`.

---

## 1. O que tem aqui

**Três telas, um modelo de uso centrado no teclado:**

| Tela | Para quê |
|---|---|
| **Fita** | O dia a dia. Campo de lançamento rápido + a "fita" do mês agrupada por dia (como recibo de máquina de somar) + resumo lateral com o **Selo do mês**, projeção e orçamentos. |
| **Painel** | Leituras do mês em frases, ritmo de gasto (acumulado vs mês passado vs projeção), para onde foi o dinheiro (com orçamentos), fluxo receitas → despesas (Sankey), calendário de 12 meses, doze meses, dias da semana, maiores despesas. Todo gráfico tem **"Ver tabela"**. |
| **Cartões** | Cada cartão com fechamento, vencimento e limite. Faturas montadas sozinhas (aberta, fechada, vencida, paga, futuras), itens de cada fatura, **Pagar** (total ou parcial), **Adiantar** e desfazer pagamento. |
| **Categorias** | Edição inline de nome, cor e orçamento mensal. Categoria com lançamentos não é excluída: é **mesclada** em outra (nada se perde). |

**O Selo do mês** é o elemento de identidade: um guilloché (o padrão de linhas entrelaçadas das cédulas) **gerado a partir dos números do mês**. Quantidade de lançamentos → número de lóbulos; taxa de poupança → amplitude; mês no vermelho → selo vermelho e traço mais nervoso. Cada mês tem um selo único, com microtexto circular como nas cédulas.

**Stack**

| Camada | Tecnologia |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Recharts 3, SWR |
| Backend | Node.js 22, Express 5, TypeScript, Zod 4 |
| Dados | Prisma 7 + **Postgres** (driver `pg`; Neon na Vercel; Postgres embutido no desenvolvimento) |
| Testes | Vitest (unitário + integração com Postgres real), supertest |
| Hospedagem | Vercel: dois projetos (site Next + API Express como Function), região São Paulo |
| Infra | Docker multi-stage, docker compose com migração como serviço |

---

## 2. Rodando na sua máquina (passo a passo)

### 2.1 Pré-requisitos

- **Node.js 22.12 ou mais novo** (LTS 22 ou 24). Confira: `node -v`
  - Baixe em <https://nodejs.org> se precisar. O Prisma 7 e o Vitest 5 exigem essa versão.
- **npm** (vem com o Node). Confira: `npm -v`
- Internet na primeira instalação (o `npm install` baixa o Postgres embutido do npm e, uma única vez, o motor de migrações do Prisma de `binaries.prisma.sh`).
- **Não precisa instalar Postgres nem Docker.**

Você vai usar **três terminais**: banco, API e site. (No Windows, o `iniciar-nodus.cmd` abre os três sozinho.)

### 2.2 Backend (terminal 1)

```bash
cd nodus/backend
```

Crie o arquivo de ambiente a partir do exemplo:

```bash
# macOS / Linux / Git Bash
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Instale as dependências. O `postinstall` já roda `prisma generate`:

```bash
npm install
```

Ligue o Postgres local (porta 5433) e **deixe este terminal aberto**. Os dados ficam **fora da pasta do projeto** (Windows: `%LOCALAPPDATA%\Nodus\pgdata`; macOS/Linux: `~/.local/share/nodus/pgdata`), porque pastas sincronizadas como OneDrive podem corromper um banco ligado e mandariam seus dados para a nuvem:

```bash
npm run db:local
```

Em **outro terminal**, ainda em `backend`:

```bash
npm run db:bootstrap
```

Ele aplica as migrações e, se o banco estiver vazio, **copia seus dados do `prisma/dev.db` antigo** (se existir) ou cria a conta de demonstração (13 meses de lançamentos realistas). Pode rodar quantas vezes quiser: com contas no banco, ele só aplica migrações novas.

> `db:bootstrap` usa `prisma migrate deploy` (aplica as migrations versionadas em `prisma/migrations`). Também existe `npm run db:setup` = migrações + demo, sem olhar o `dev.db`.
> Ao final aparece: `Entre com demo@nodus.app / nodus1234`.
> Pode rodar `npm run db:seed` de novo a qualquer momento: ele recria a conta demo do zero sem tocar nas outras. Com `NODE_ENV=production` o seed se recusa a rodar: a senha da demo é pública.

Suba a API:

```bash
npm run dev
```

Deve aparecer `[nodus] API em http://localhost:3333 (development)`. Teste em outro terminal ou no navegador: <http://localhost:3333/health>.

### 2.3 Frontend (terminal 2)

```bash
cd nodus/frontend

# macOS / Linux / Git Bash
cp .env.example .env.local
# Windows (PowerShell)
Copy-Item .env.example .env.local

npm install
npm run dev
```

Abra **<http://localhost:3000>** e clique em **"Usar a conta de demonstração"**, ou crie a sua conta (ela já nasce com categorias padrão).

> **Abra por `localhost`.** Ao subir, o `npm run dev` também imprime um endereço *Network* (ex.: `http://192.168.0.12:3000`) para abrir de outro aparelho da rede. Endereços de rede privada (`192.168.*`, `10.*`, `172.16–31.*`) e `127.0.0.1` já estão liberados em `next.config.ts`. Para outro host (VPN tipo Tailscale `100.*`, nome da máquina), adicione em `frontend/.env.local`: `DEV_ORIGINS=100.*.*.*,meu-pc` e reinicie o `npm run dev`. Isso só vale para o modo de desenvolvimento.
>
> O navegador só conversa com `localhost:3000`. O Next repassa `/api/*` para a API em `localhost:3333` (configurável em `API_URL`). Por isso não existe CORS e o cookie de sessão é first-party.

### 2.4 Testes e verificações

```bash
# backend: 113 testes (datas, faturas, painel, filtros, API ponta a ponta com Postgres real, segurança, LGPD, forma e observação)
# (os testes sobem um Postgres próprio na porta 54329; não precisa do db:local ligado)
cd backend
npm test
npm run typecheck
npm run build

# frontend: 104 testes (parser com @cartão e 10x, faturas, valores, leituras do mês, regras do proxy /api, formulário, filtros, cores dos temas)
cd ../frontend
npm test
npm run typecheck
npm run build
```

### 2.5 Scripts úteis

| Onde | Comando | O que faz |
|---|---|---|
| backend | `npm run dev` | API com recarga automática |
| backend | `npm run db:setup` | Aplica migrations + seed |
| backend | `npm run db:seed` | Recria só a conta demo |
| backend | `npm run db:studio` | Abre o Prisma Studio (ver/editar o banco no navegador) |
| backend | `npm run db:migrate:dev -- --name minha_mudanca` | Gera uma nova migration após editar `schema.prisma` |
| backend | `npm run build && npm start` | Versão compilada (produção) |
| frontend | `npm run build && npm start` | Site em modo produção |
| backend | `npm run db:local` | Liga o Postgres local (deixe aberto) |
| backend | `npm run db:bootstrap` | Migra e, se o banco estiver vazio, importa o `dev.db` antigo ou cria a demo |
| backend | `npm run db:check` | Confere se as migrações produzem exatamente o `schema.prisma` (precisa do `db:local` ligado) |
| backend | `npm run db:import-sqlite -- prisma/dev.db` | Copia um banco SQLite antigo do Nodus para o Postgres (só em banco vazio) |
| backend | `npm run db:export -- backup.json` | Backup completo em JSON (inclui hashes de senha: guarde como segredo) |
| backend | `npm run db:import -- backup.json` | Restaura um backup num banco vazio |
| backend | `npm run user:unlock -- email` | Desfaz o bloqueio de login de uma conta |
| backend | `npm run user:reset-password -- email` | Gera senha nova e encerra as sessões da conta |
| backend | `npm run user:list` | Lista as contas (sem dados financeiros) |
| raiz | `node --env-file=deploy.env scripts/predeploy-check.mjs --full` | Revisão automática antes de publicar |

---

## 3. Rodando com Docker

Pré-requisito: Docker Desktop (ou Docker Engine + Compose v2).

```bash
cd nodus
cp .env.example .env          # Windows: Copy-Item .env.example .env
```

Edite `.env` e preencha `POSTGRES_PASSWORD`, `JWT_SECRET`, `PROXY_SECRET` (diferentes entre si), `INVITE_CODE`, `LEGAL_OWNER_NAME` e `LEGAL_CONTACT_EMAIL`. Gere cada segredo com:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Suba tudo:

```bash
docker compose up --build
```

Abra **<http://localhost:3000>**.

**O que acontece, em ordem:**

1. `migrate`: aplica as migrations no volume `nodus-data` e **termina**.
2. `api`: só sobe depois que o migrate terminou com sucesso. Tem healthcheck.
3. `web`: só sobe quando a API está saudável. É o **único** serviço exposto (porta 3000). A API fica na rede interna.

O compose roda em modo produção: cadastro por convite, cookie `Secure` e conta demo desligada. Para carregar a demo mesmo assim (só para testar na sua máquina):

```bash
ENABLE_DEMO=true docker compose run --rm migrate npx tsx prisma/seed.ts
```

Abra por `http://localhost:3000` no Chrome, Edge ou Firefox (eles aceitam cookie `Secure` em `localhost`). Para servir na rede ou na internet, ponha HTTPS na frente.

Os dados ficam no volume `nodus-data`: sobrevivem a `docker compose down`, mas **não** a `docker compose down -v`.

> Sem os segredos no `.env`, o compose se recusa a subir, e a API também se recusa a iniciar em produção com configuração insegura (segredo de desenvolvimento ou curto, sem `PROXY_SECRET`, `COOKIE_SECURE=false`, convite sem código). É de propósito, e a mensagem diz qual variável corrigir.

---

## 4. Como usar

### Lançamento rápido

| Parte | Regras |
|---|---|
| **Valor** | `42`, `42,9`, `1.234,56`, `12.5`, `R$42`, `1,5k` (= 1.500). Se houver vários números, vale o "forte" (com vírgula, `R$` ou sinal). |
| **Tipo** | `+` = receita, `-` = despesa. Sem sinal, vale o tipo da categoria reconhecida (`salário` → receita). Sem pista nenhuma: despesa. O botão −/+ ao lado do campo também troca. |
| **Data** | `hoje` (padrão), `ontem`, `anteontem`, `seg`…`dom` (o mais recente, incluindo hoje), `dia 5`, `05/10`, `05/10/26`. `dia 28` no começo do mês vira o dia 28 do **mês passado**. |
| **Categoria** | `#tag` explícita (basta o começo: `#rest`) → histórico (a última categoria usada com essa descrição) → nome de categoria citado na frase → "Outros". A prévia diz **por que** escolheu (`pela #tag`, `pelo histórico`, `pelo nome`). |
| **Cartão** | `@nome` (basta o começo: `@nub`). Sem `@`, saiu da conta. A prévia mostra em qual fatura a compra vai cair. `@` de um cartão que não existe dá erro; o app nunca chuta outro cartão. |
| **Parcelas** | `10x` ou `em 10x` (2 a 48), **só no cartão**. O valor digitado é o **total**; a diferença de centavos vai na 1ª parcela (R$ 100 em 3x = 33,34 + 33,33 + 33,33). |
| **Descrição** | O que sobra. Vazia? Usa o nome da categoria. |

Ao digitar `#` ou `@`, aparece o autocompletar. Use **Tab** ou **Enter** para aceitar, **↑ ↓** para navegar.

O lançamento rápido **não** tem forma de pagamento nem observação, de propósito: continua sendo uma linha só. Para isso existe o formulário.

### Formulário (botão "Novo lançamento" ou tecla `n`)

| Campo | Regras |
|---|---|
| **Despesa / Receita** | Só filtra a lista de categorias. O tipo continua morando na categoria (ver seção 6). |
| **Valor, Data** | Mesmos formatos do lançamento rápido (`42,90`, `1.234,56`, `1,5k`). Data padrão: hoje. |
| **Categoria** | Obrigatória, escolhida de propósito (não vem pré-selecionada). |
| **Pago com** | Conta ou um cartão. A dica abaixo mostra a fatura em que a compra cai. |
| **Forma de pagamento** | Só quando é **Conta**: Pix, débito, dinheiro, boleto, cheque, transferência ou "não informada". É só descritiva: não muda saldo, fatura nem painel, porque tudo isso sai da conta do mesmo jeito. No cartão o campo some: o cartão já é a forma. |
| **Parcelas** | Só com cartão e despesa, 2x a 48x. O valor é o **total**; a dica mostra as parcelas e da primeira à última fatura. |
| **Descrição** | Opcional. Vazia, usa o nome da categoria (como no lançamento rápido). |
| **Observação** | Opcional, até 500 caracteres. Aparece na fita como uma segunda linha (`↳ …`). Numa compra parcelada, **vale para todas as parcelas**, ao criar e ao editar. |

- **Começou no campo rápido?** Com texto digitado, o botão leva o que já foi entendido (valor, data, categoria, cartão, parcelas, descrição) para o formulário. Salvou: o campo rápido é limpo. Cancelou: o texto continua lá.
- **Depois de lançado:** abra o lançamento na fita (clique ou `Enter`) para adicionar ou mudar a observação e a forma.
- **Filtrar a fita** também procura pela forma e pela observação (ex.: `pix`, `boleto`, `nota fiscal`). A busca da API (`?q=`) olha descrição e observação.

### Filtros de despesas (Painel e Fita)

A barra **Filtrar despesas**, no topo do Painel e da Fita, responde "com o que eu gastei?":

| Filtro | Regras |
|---|---|
| **Categorias** | Até 6 de uma vez. Ficam **lado a lado**: cada uma com seus números, sua linha e sua barra, **nunca somadas**. Só categorias de despesa. |
| **Pago com** | Uma escolha: um cartão, todos os cartões, toda a conta, uma forma (Pix, débito, dinheiro, boleto, cheque, transferência) ou "forma não informada". Cartão filtra pela **data da compra** (como todo o Painel), não pela fatura: para a fatura, use Cartões. |

**No Painel filtrado:**
- **Resumo por categoria:** total até hoje, comparação com o mesmo dia do mês passado, projeção, orçamento e programado.
- **Gráficos:**
  - Ritmo de gasto: uma linha por categoria. Com uma só, também mês passado e projeção.
  - Com o que você pagou: cada categoria separada, por cartão e forma. Sem categoria escolhida, mostra por categoria.
  - Doze meses e dias da semana: uma barra por categoria.
  - Maiores despesas.
- **Calendário:** aparece só com **uma** categoria. Ele pinta cada dia com uma cor só, então não mostra duas sem misturar.
- **O que some:** o fluxo receitas → despesas, as leituras de sobra e o Selo. Sem receitas, não fazem sentido.
- **O que continua sem filtro:** saldo e faturas (não se dividem por categoria). O resumo mostra o disponível do mês inteiro.
- **Orçamento:** só com filtro **só por categoria**. O orçamento do Mercado é do Mercado inteiro, não só do que foi no Nubank.
- **Forma de pagamento só existe desde a v4.1.** Filtrando por uma forma, o período anterior ao primeiro lançamento com forma aparece como **"sem histórico"**, não como R$ 0 (que daria um "+400%" falso).

**Na Fita filtrada:**
- Só as despesas que passam no filtro. Receitas e pagamentos de fatura saem da lista.
- O topo mostra um total por categoria, nunca a soma.
- A busca de texto continua valendo junto.

O filtro fica guardado como o mês: na aba. Sobrevive ao F5 e à troca entre Painel e Fita, e some ao fechar a aba. Sem filtro, o Painel ganhou o quadro **Com o que você pagou** (despesas do mês por cartão e forma).

### Tema claro e escuro

- **Padrão: segue o sistema** (claro ou escuro, conforme o celular ou computador).
- **Botão sol/lua** na barra do topo: troca na hora e guarda a escolha.
- **No menu da conta (inclusive no celular):** Sistema, Claro ou Escuro. "Sistema" apaga a escolha.
- **A escolha fica num cookie** (`nodus_tema`, 1 ano) que o servidor lê. A página já chega no tema certo, sem piscar claro antes.

### Empréstimo a receber

Emprestou R$ 50 a um amigo? Não é gasto: o dinheiro deve voltar.

- **Registrar:** no resumo da Fita, **"+ Emprestei dinheiro"** (para quem, valor, data, como saiu da conta). Ou, se já lançou como despesa, abra o lançamento e clique em **"Converter em a receber"**: mesma data, valor, forma e observação; o saldo não muda.
- **O que acontece:** sai da conta e **fica fora do Disponível até voltar**. Não entra em categorias, orçamentos, ritmo, filtros nem no "Saiu" do mês. Aparece em **A receber** (total e por pessoa) e na Fita como "Emprestei a …" (sem ser despesa).
- **Devolveu?** Abra o empréstimo → **Recebi**. Pode ser parcial; o que voltou volta para a conta (não é receita).
- **Não vai voltar?** **Não vai voltar → Virou gasto**: o que faltava vira uma despesa normal, na data e categoria escolhidas. A conta não perde de novo (o dinheiro já tinha saído). Dá para desfazer; apagar essa despesa também reabre o empréstimo.
- **Só sai da conta:** compra no cartão e parcelamento não viram empréstimo.

### Cartão de crédito: como o dinheiro é contado

São duas datas diferentes, e o Nodus guarda as duas:

| | Quando | O que muda |
|---|---|---|
| **Compra** | dia em que você comprou | conta como **despesa** no mês: categorias, orçamentos, gráficos, "Saiu" |
| **Pagamento da fatura** | dia em que você pagou | tira da **conta** e zera a fatura. **Não** é despesa (é transferência), então nada é contado duas vezes |

Na Fita e no Painel:

- **Em conta:** o dinheiro que está no banco.
- **Faturas a pagar:** compras no cartão ainda não pagas.
- **Disponível = em conta − faturas a pagar.** É a resposta para "quanto posso gastar?".
- **Parcelas futuras:** o que ainda vai cair nas próximas faturas.

**Regras da fatura:**
- Uma compra cai na primeira fatura cujo fechamento é **depois** da compra. Comprou **no dia** do fechamento, vai para a próxima (o "melhor dia de compra" dos bancos).
- Fechamento depois do vencimento no calendário (fecha 28, vence 5) significa que fecha no mês anterior.
- Dia 31 em mês curto vale o último dia do mês.
- Mudar o fechamento ou o vencimento de um cartão recalcula só as faturas **sem pagamento**; faturas pagas ficam como foram cobradas.

**Programado:** um lançamento com data depois de hoje (por exemplo a parcela do dia 21) aparece esmaecido na fita com o rótulo "programado".
- Fica **fora** dos totais "até hoje", para não distorcer a sobra, o ritmo e as comparações.
- Entra nos orçamentos como faixa hachurada. Se for passar do limite, aparece **"vai estourar"**.

**Estorno no cartão:** lance numa categoria de **receita** com `@cartão`, e o valor abate a fatura.

### Teclado

| Tecla | Ação |
|---|---|
| `/` | Ir para o campo de lançamento |
| `n` | Novo lançamento pelo formulário (na Fita) |
| `[` / `]` | Mês anterior / próximo |
| `t` | Voltar ao mês atual |
| `1` `2` `3` `4` | Fita · Painel · Cartões · Categorias |
| `Enter` numa linha da fita | Editar |
| `Delete` numa linha da fita | Apagar (com 5 s para **Desfazer**) |
| `?` | Ajuda com exemplos |
| `Esc` | Limpar campo / fechar |

### Comportamentos pensados para "não falhar"

- **Lançamento instantâneo:** a linha aparece na fita antes da resposta da API. Se a API falhar, a linha some **e o texto digitado volta ao campo**. Basta apertar Enter de novo.
- **Formulário não perde nada:** se a API falhar ao lançar ou salvar, a folha continua aberta com tudo preenchido e o erro aparece nela. Erro de validação leva o cursor ao campo com problema.
- **Enter antes de carregar:** se você digitar e apertar Enter antes das categorias chegarem, o lançamento entra na fila e é enviado sozinho.
- **Apagar com desfazer:** o item some na hora e só é apagado no servidor após 5 s. Se você fechar a aba nesse intervalo, a exclusão é enviada mesmo assim (`keepalive`).
- **Sessão expirada:** você volta ao login com um aviso, o cookie velho é limpo e não há loop de redirecionamento.
- **Troca de mês:** o mês anterior continua na tela, esmaecido, até o novo chegar. Nada de tela piscando.
- **Exportar:** menu do usuário → CSV do mês (separador `;` e vírgula decimal, abre direto no Excel em pt-BR).

---

## 5. Arquitetura

```
nodus/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # modelo (ver decisões abaixo)
│   │   ├── migrations/            # SQL versionado, aplicado por `migrate deploy`
│   │   └── seed.ts                # 13 meses determinísticos (PRNG com semente)
│   ├── prisma.config.ts           # URL do banco para a CLI (Prisma 7)
│   ├── src/
│   │   ├── config/                # env validado com Zod, client Prisma + pool do Postgres
│   │   ├── lib/                   # datas de calendário, erros, JWT, senha, validações
│   │   ├── middlewares/           # requireAuth (cookie), errorHandler único
│   │   ├── modules/
│   │   │   ├── auth/              # routes · controller · service · schema
│   │   │   ├── categories/        # + mesclar, + paleta e categorias padrão
│   │   │   ├── transactions/      # + memória do lançamento rápido, + export CSV
│   │   │   └── overview/          # painel: service (3 queries) + compute (função PURA)
│   │   ├── app.ts / server.ts     # app testável separado do listen; shutdown limpo
│   ├── scripts/                   # Postgres embutido (db:local, testes) e build da Vercel
│   ├── vercel.json                # região gru1 + build que migra só em produção
│   └── test/                      # unitários + integração (Postgres real, migrations reais)
└── frontend/
    └── src/
        ├── app/
        │   ├── api/[...path]/     # BFF: proxy /api → Express (API_URL lida em runtime)
        │   ├── (app)/fita|painel|categorias
        │   └── entrar/
        ├── proxy.ts               # guarda de rota no servidor (Next 16: ex-middleware)
        ├── components/
        │   ├── fita/              # QuickEntry, Tape, TransactionSheet, FitaAside
        │   ├── painel/            # gráficos (carregados sob demanda)
        │   ├── seal/              # o Selo do mês
        │   └── shell/             # TopBar, mês, toasts, atalhos
        ├── hooks/                 # SWR (dados) e useLedger (escritas otimistas + desfazer)
        └── lib/                   # parser do lançamento rápido, dinheiro, datas, leituras
```

**API:**

| Método | Rota | |
|---|---|---|
| POST | `/api/auth/register` · `/login` · `/logout` | sessão em cookie httpOnly |
| GET | `/api/auth/me` | |
| GET POST | `/api/categories` | |
| PATCH DELETE | `/api/categories/:id` | DELETE recusa (409) se houver lançamentos |
| POST | `/api/categories/:id/merge` | move lançamentos e remove, atômico |
| GET POST | `/api/transactions?month=AAAA-MM` ou `?q=texto` | |
| PATCH DELETE | `/api/transactions/:id` | |
| GET | `/api/transactions/memory` | descrição → categoria, para o lançamento rápido |
| | | POST aceita `cardId`, `installments`, `paymentMethod` e `note`; PATCH aceita `paymentMethod` e `note` (numa parcela, a observação vale para a compra inteira); DELETE aceita `?scope=group` (todas as parcelas); `?q=` busca na descrição e na observação |
| GET POST | `/api/cards` | cartões com faturas resumidas (situação, total, pago, falta) |
| PATCH DELETE | `/api/cards/:id` | DELETE recusa (409) se houver lançamentos |
| GET | `/api/cards/:id/statements/:AAAA-MM` | itens e pagamentos de uma fatura |
| POST | `/api/cards/:id/payments` | paga (total ou parcial); recusa valor acima do restante |
| DELETE | `/api/cards/payments/:id` | desfaz um pagamento |
| GET | `/api/transactions/export?month=AAAA-MM` | CSV |
| GET | `/api/overview?month=AAAA-MM&today=AAAA-MM-DD` | **tudo** do painel numa requisição; `paidWith` traz a quebra por cartão e forma |
| | `&categories=id1,id2` · `&paidWith=card:<id>\|cards\|account\|method:PIX\|method:none…` | filtros (v4.2): devolve `filtered` com um grupo por categoria (lado a lado); categoria de receita ou de outra conta e cartão de outra conta são ignorados |

Erros têm sempre o formato `{ error, code, fields? }`. A interface decide pelo `code`, nunca pelo texto.

---

## 6. Decisões e trade-offs

**Tema escuro escolhido, não invertido (v4.3).** Cada cor tem um passo próprio para o fundo escuro.
- **Paleta de categorias:** os mesmos 8 matizes, na mesma ordem, recalculados em OKLCH com luminosidade 0,66. Passa nas 5 checagens do validador de paletas do método de dataviz: faixa de luminosidade, croma, separação para daltonismo (pior par ΔE 12,6), visão normal (19,1) e contraste ≥ 3:1 no fundo escuro.
- **Calendário:** a escala inverte (dia mais caro = mais claro), com degraus de contraste parecidos com os do claro.
- **Cores que vêm dos dados** (categorias, cartões, nós do fluxo) passam por `paint(hex)`, que vira `var(--c-<hex>, <hex>)`. No claro vale o próprio hex; no escuro, o passo escuro. Nada muda no banco, e uma cor fora da paleta continua com o próprio hex.
- **Cores da interface:** viraram variáveis CSS (`palette.ts`). Gráficos e Selo trocam de tema sem JavaScript.
- **Teste de guarda:** `lib/theme-tokens.test.ts` lê o `globals.css` e falha se alguma cor quebrar os contrastes WCAG nos dois temas, se faltar o passo escuro de uma cor da paleta, se a escala do calendário perder a ordem, ou se os dois blocos escuros (escolhido e do sistema) deixarem de ser idênticos.

**Cookie, não localStorage, para o tema (v4.3).** Com localStorage, só um script antes da pintura evitaria o tema claro piscando, e a CSP com nonce barra esse tipo de script. O servidor lê o cookie e já manda `data-theme` no `<html>` e a cor da barra (`theme-color`) certa.

**Filtros lado a lado, calculados na API (v4.2).** O `/api/overview` devolve números já agregados, então o navegador não tem como filtrar. O filtro vira parâmetro e roda antes da matemática, numa função pura separada (`overview.filter.ts`), com os mesmos lançamentos já buscados (sem consulta extra, exceto a data da primeira forma registrada quando o filtro é por forma). Várias categorias viram **grupos independentes**: nenhum número do resultado é a soma delas (há teste que confere isso). Quando duas categorias escolhidas têm a mesma cor (a paleta tem 8), o gráfico dá à segunda a próxima cor livre; a legenda sempre mostra nome e cor. A Fita filtra no navegador com as mesmas regras (`lib/filters.ts`), sobre os lançamentos do mês que já estão na tela.

**Forma de pagamento é descritiva, e só fora do cartão (v4.1).** Pix, débito, dinheiro, boleto, cheque e transferência tiram da conta do mesmo jeito, então a forma não entra em nenhuma conta do saldo, da fatura ou do painel. Com cartão ela é sempre `null`: o cartão já é a forma, e guardar as duas abriria espaço para contradição ("cartão Nubank, forma Pix"). Mover um lançamento para um cartão limpa a forma; pedir forma para um lançamento do cartão é recusado (`PAYMENT_METHOD_WITH_CARD`). É `String` validada pelo Zod, como o `kind`. "Recorrente" não entra na lista: é frequência, não forma (aluguel recorrente no boleto, assinatura recorrente no cartão), e vai ser um recurso próprio.

**Observação separada da descrição (v4.1).** A descrição alimenta a memória do lançamento rápido (`uber` → Transporte). Um texto longo ali ("uber pro aeroporto com a Ana") quebraria o reconhecimento. Por isso a observação é outro campo, com outro limite (500). Numa compra parcelada ela é da **compra**: criar e editar gravam em todas as parcelas na mesma transação do banco. A descrição continua por parcela, como antes.

**Dinheiro em centavos (`Int`), nunca `Float`.** `0.1 + 0.2 !== 0.3`; num app financeiro isso vira o saldo fantasma de R$ 0,01. A conversão para reais existe só na tela.

**Data como texto `"AAAA-MM-DD"`, não `DateTime`.** Um lançamento é uma data de calendário, não um instante. Com `DateTime`, "06/10" é gravado como meia-noite UTC e aparece como **05/10** em São Paulo. Esse era um bug real da versão anterior. Como texto ISO, a ordem alfabética é a cronológica e o filtro do mês é uma comparação indexada.

**O tipo (receita/despesa) mora só na categoria.** A transação herda o tipo. Não existe como guardar "receita numa categoria de despesa". Trocar o tipo de uma categoria com lançamentos é bloqueado (inverteria o histórico sem ninguém perceber).

**O navegador manda o "hoje" dele.** Às 22h em UTC−3 o servidor (UTC) já está no dia seguinte. O painel usa a data do usuário; o servidor só usa `APP_TIMEZONE` como reserva.

**Projeção pelo seu calendário, não linear.** A primeira versão extrapolava os dias decorridos e errava pela metade no começo do mês (o aluguel do dia 10 ainda não tinha caído). Agora: *gasto até hoje + o que você costuma gastar do dia de hoje até o fim do mês*, na média dos últimos 3 meses. Mesma coisa para receitas: no dia 3, o salário do dia 5 entra na projeção.

**Comparações "até o mesmo dia".** "Você gastou 39% menos" compara com o mês passado **até o mesmo dia**, não com o mês passado inteiro. Isso diria "90% menos" todo começo de mês.

**Sessão em cookie httpOnly + BFF.** O token não é acessível a JavaScript (um XSS não o rouba). `SameSite=Lax` barra o envio em POSTs de outros sites, e o proxy `/api` ainda recusa escrita de outra origem. Como o navegador só fala com a própria origem, não há CORS. Com HTTPS o cookie vira `__Host-nodus_session` (nenhum subdomínio consegue sobrescrevê-lo).

**Sessão revogável, com uma consulta a mais por requisição.** JWT sozinho não pode ser cancelado: um cookie roubado valeria até expirar. A sessão carrega `sessionVersion`, conferida no banco (por chave primária) a cada requisição. Trocar a senha, "sair de todos os dispositivos" ou excluir a conta incrementa o número e derruba tudo na hora.

**Bloqueio de login temporário, não permanente.** 3 erros → 15 min → 1 h → 24 h. Permanente, sem recuperação por e-mail, deixaria qualquer pessoa que saiba o seu e-mail te trancar para sempre. A contagem é por e-mail, exista a conta ou não, para não revelar quais contas existem. Detalhes em [docs/SEGURANCA.md](docs/SEGURANCA.md).

**API só aceita o proxy.** O IP do cliente vai do Next para a API num cabeçalho próprio, junto de um segredo compartilhado (`PROXY_SECRET`). `X-Forwarded-For` não é confiável: o Next repassa o valor que o cliente mandar.

**Proxy `/api` como route handler, não `rewrites`.** `rewrites` congela o destino no build: é a mesma armadilha de variável de build da v1. O route handler lê `API_URL` em runtime, então a mesma imagem Docker serve qualquer ambiente.

**Postgres em vez de SQLite (v4).** A Vercel roda a API como Function, sem disco permanente: um arquivo SQLite sumiria. Entre Postgres (Neon) e SQLite remoto (Turso), o Postgres venceu porque o `prisma migrate deploy` funciona nele de forma nativa. Com o Turso, as migrações teriam que ser aplicadas por fora do Prisma.

**Driver `pg` + pool pequeno.** O driver é JS puro: nada compila na instalação, igual no Windows, no Docker e na Vercel. Em serverless cada instância tem o seu pool, então o padrão é 5 conexões, apontando para o **pooler** do Neon. O `attachDatabasePool` da Vercel fecha as conexões ociosas antes de a instância dormir. Migrações usam a conexão **direta** (`DATABASE_URL_UNPOOLED`), porque o pooler não suporta o que o migrate precisa.

**Postgres embutido no desenvolvimento e nos testes.** O pacote `embedded-postgres` traz os binários oficiais pelo npm (Windows, macOS, Linux). `npm run db:local` substitui o antigo `dev.db` sem instalar nada, e os testes sobem um Postgres próprio, então o teste de "20 logins em paralelo" roda com concorrência de verdade.

**`NO ACTION` em vez de `RESTRICT` nas chaves de lançamento → categoria/cartão.** No Postgres, `RESTRICT` é checado na hora e quebraria o `DELETE` em cascata de um usuário. `NO ACTION` confere no fim do comando: apagar categoria ou cartão com lançamentos continua proibido (há teste), e apagar a conta inteira funciona.

**Agregações do painel em memória, mas com fronteira clara.** Três queries indexadas em paralelo trazem 12 meses; a matemática fica em `overview.compute.ts`, uma função pura testada isoladamente. O saldo histórico usa `GROUP BY` no banco. Com 13 meses de dados, o painel inteiro responde em ~20 ms. Se o volume crescer muito, a função pura pode ser trocada por SQL sem mexer no resto.

**Gráficos carregados sob demanda.** O Recharts só é baixado no Painel. A Fita, usada todo dia, trafega ~167 KB de JS (gzip) sem nenhum código de gráfico; o Painel, ~288 KB.

**Paleta validada por script, não no olho.** A paleta "fiel às cédulas do Real" foi **reprovada** pelo validador: três tons liam como cinza e um par era indistinguível até para visão normal. A versão final passa em croma mínimo, contraste ≥ 3:1 e separação para daltonismo entre vizinhas. Como 8 cores nunca se separam em **todos** os pares, a regra do app é: cor nunca é a única identidade, e toda marca de categoria vem com o nome escrito.

**Fontes auto-hospedadas** (pacotes `@fontsource` no npm) em vez de Google Fonts: o build não depende de rede externa e nenhuma requisição vai a terceiros.

**bcryptjs** (JS puro): instalação sem compilação; hashing ~30% mais lento, irrelevante num login. O login com e-mail inexistente gasta o mesmo tempo que com e-mail existente, para não revelar quais contas existem.

---

## 7. O que foi validado (e como)

Nada aqui foi só "declarado pronto". Validado de fato no ambiente onde o projeto foi construído:

- **v4.4 (empréstimos a receber + topo, Fita e login no celular):**
  - **Backend: 11 testes novos** (`loans.test.ts`, Postgres real): sai da conta e do Disponível sem ser despesa; devolução parcial e limite do que falta; **5 devoluções simultâneas não passam do que falta** (linha travada com `SELECT … FOR UPDATE`); "virou gasto" com a conta perdendo uma vez só; apagar a despesa da baixa reabre; conversão do caso real (Pix de R$ 50 em "Outros") sem mudar o saldo; apagar em cascata; edição que não fica abaixo do devolvido; isolamento entre contas; validação; exportação LGPD. Suíte: 124.
  - **Frontend: 8 testes novos** (`loans.test.ts`, `headline.test.ts`, com o caso real do dia 4). Suíte: 122. `tsc` e `next build` ok.
  - **Chrome real, build de produção contra a API e um Postgres local:** converter a despesa do Kaynan → devolver R$ 20 → A receber 30,00, Fita com "Emprestei a Kaynan" e "Kaynan devolveu", saldo conferido na API (R$ 2.757,10); "+ Emprestei dinheiro" → "Não vai voltar" → despesa em Lazer, saldo conferido; tecla `2` com a folha aberta não troca de página; login em 375×812 com o botão "Entrar" visível e o aviso de cookies depois dele.
  - **Topo:** antes do salário cair, mostra a projeção do mês em vez de "Déficit até hoje". **Fita:** programado (data depois de hoje) num bloco separado, depois do que já aconteceu. **Login no celular:** sem o selo grande.
- **v4.3.1 (correções vistas no site em produção, 04/12/2026), sem migração e sem mudança na API:**
  - **Alertas de ritmo falsos no começo do mês:** no dia 4, uma assinatura (cobrança única) aparecia como "Assinaturas já usou 31% do orçamento com 13% do mês" e R$ 59 a mais que o mês passado como "▲ 88%" em vermelho. Regra única em `lib/pace.ts`: sem julgamento (cor, "acima do ritmo", "Atenção") antes do 7º dia do mês corrente, com diferença menor que R$ 50 ou com categoria de um lançamento só. Os números continuam na tela; "estourado" e "vai estourar" valem sempre.
  - **Projeção explicada:** "sobra de R$ 1.007" ao lado de "Disponível R$ 151" parecia erro. Agora diz quanto entra e quanto sai (a entrada conta o salário que ainda não caiu) e que não é o saldo em conta.
  - **Aviso de cookies no celular** ficava por cima do botão "Entrar": em telas estreitas ele vai para o fim da página.
  - **Atalhos globais** (`1`–`4`, `[`, `]`, `t`, `/`, `?`) não disparam com uma folha aberta (antes só o `n` era protegido).
  - **10 testes novos** (`pace.test.ts` e o caso real do dia 4 em `insights.test.ts`); suíte do frontend com 114 testes, `tsc` e `next build` passando.
- **v4.3 (tema escuro):**
  - **Cores conferidas por script:** paleta de categorias escura pelo validador do método de dataviz; contrastes WCAG de 21 pares de texto e fundo nos dois temas; escala do calendário. Viraram **7 testes de guarda** que leem o próprio CSS, mais 2 de cookie.
  - **Chrome real, build de produção, 16 fluxos:**
    - sistema escuro sem escolha;
    - a cor do Mercado na fita é o passo escuro;
    - linha do ritmo e calendário com as cores do tema;
    - "Claro" no menu com o sistema escuro, e "Sistema" volta;
    - botão da barra com `aria-pressed`;
    - o HTML do servidor já vem com `data-theme="dark"` depois do F5;
    - botão e menu sincronizados;
    - celular.
  - **axe-core sem violações** no escuro em Fita, Painel, Painel filtrado, formulário, Cartões, Categorias, Minha conta, Privacidade e celular, e no claro também.
  - As suítes da v4.1 (19) e da v4.2 (13) passaram de novo.
- **v4.2 (filtros):** **15 testes** novos no backend:
  - 11 unitários da função de filtros: lado a lado sem soma, orçamento só com filtro só por categoria, cartão pela data da compra, estorno fora, "sem histórico" antes da primeira forma, as 5 opções de "pago com", saneamento do filtro;
  - 4 de integração: Painel sem filtro intacto, isolamento entre contas, validação.

  Mais **8 de frontend** (filtro guardado, parâmetros, limpeza de categoria e cartão excluídos, totais da Fita lado a lado, cores repetidas). **Chrome real, build de produção: 13 fluxos**:
  - os totais na tela batem com a soma conferida direto na API, e a soma das categorias **não** aparece;
  - tabela do ritmo com uma coluna por categoria;
  - calendário só com uma categoria;
  - Fita com o mesmo total do Painel e sem receitas nem pagamentos de fatura;
  - o filtro sobrevive ao F5 e à troca de tela;
  - busca de texto junto com o filtro;
  - 7ª categoria desabilitada;
  - conta nova com Pix só a partir de hoje mostra "sem histórico";
  - celular sem rolagem lateral.

  **axe-core sem violações** (Painel filtrado, seletor aberto, Fita filtrada, celular) e zero erros de console.
- **v4.1 (formulário, forma, observação):** **9 testes de integração** novos no backend (forma aceita e recusada, forma com cartão recusada na criação e na edição, mover para o cartão limpa a forma, observação aparada e vazia → `null`, limite de 500, observação nasce e muda em **todas as parcelas** enquanto a descrição continua por parcela, isolamento entre contas e entre compras, busca pela observação, CSV com a forma e a observação protegida contra fórmula, exportação LGPD com os campos novos) e **13 de frontend** (regras do formulário, plano de parcelas, o que vai no PATCH). **Mutação proposital** da propagação da observação e da limpeza da forma: os testes pegam as duas. **Migração:** o SQL é idêntico ao que o motor oficial de migrações do Prisma 7.10.1 gera (versão WebAssembly, a mesma do Prisma instalado); o banco montado pelas migrations bate item por item (88 colunas, índices e restrições) com o montado direto do `schema.prisma`; e um banco no formato v4.0.1 com **300 lançamentos** passou pela migração com quantidade, soma e conteúdo idênticos. **Navegador real (Chrome), build de produção: 19 fluxos** (botão e tecla `n`, foco no valor, validação com foco no campo, receita filtra categorias, lançar com Pix e observação, parcelado 6x com prévia das faturas, editar a observação na 1ª parcela e conferir na 2ª no mês seguinte, trocar a forma depois, lançamento rápido intacto, texto levado do campo rápido para o formulário, cancelar sem perder o texto, **API derrubada no meio do lançamento** sem perder nada, filtro por forma e observação, `n` não descarta uma edição aberta, celular), **axe-core sem violações** (Fita, formulário novo, edição de parcela, formulário no celular) e zero erros de console.

- **v4 (Postgres):** os testes de backend rodam contra um **Postgres real** (embutido), inclusive o de 20 logins simultâneos com pool de 5 conexões. Mutação proposital da trava de concorrência é detectada (20 senhas conferidas em vez de 3). `db:import-sqlite` testado com bancos no formato v3.1 e v3.2 (547 lançamentos e 24 pagamentos, somas iguais dos dois lados), recusa banco não vazio, backup → restauração ida e volta, e login com o hash de senha importado. `vercel build` (CLI oficial 65.2) gera a Function da API (entrada `src/app.js`) e o site Next sem erros. Os 19 fluxos no navegador, as 10 checagens de teclado e o axe (24 combinações, zero violações) foram refeitos com a API de produção sobre Postgres.
- **v3.2 (segurança, LGPD, acessibilidade):** mais **30 testes de backend** (bloqueio progressivo com relógio controlado; 20 logins em paralelo conferindo **no máximo 3 senhas**, contadas no bcrypt; e-mail inexistente bloqueia igual; revogação de sessão; token adulterado; convite; campo-isca; senha comum e acima de 72 bytes; exportação sem hash; exclusão de conta com cartão e pagamentos; CSV contra injeção de fórmula; corpo grande → 413; API recusa acesso sem o segredo do proxy; `X-Forwarded-For` forjado não muda o limite; configuração insegura de produção recusada) e **7 de frontend** (regras do proxy `/api`). No navegador (Chromium, build de produção, API em `NODE_ENV=production`): **19 fluxos** (aviso de cookies, cadastro com termos e convite, cookie `__Host-`/`HttpOnly`/`Secure`, lançamento com a CSP ativa, Minha conta, exportar, trocar senha, sair de todos, bloqueio na 3ª senha, painel com gráficos sob a CSP, CSRF, excluir conta, **zero violações de CSP e zero erros de console**), **10 checagens de teclado** e **axe-core (WCAG 2.1/2.2 AA) em 24 combinações de tela × estado × desktop/celular: zero violações**. `npm audit`: zero vulnerabilidades.
- **Backend:** type-check estrito, build e **57 testes**. Incluem **20 regras de fatura** (fechamento, virada de ano, dia 31 em fevereiro, compra no dia do fechamento, parcelas que somam exatamente o total) e **9 testes de integração de cartão**: despesa no mês da compra sem sair da conta, pagamento que não vira despesa, pagamento parcial e acima do restante, parcelas em faturas consecutivas, recálculo só de faturas não pagas, estorno, CSV e **isolamento** (ninguém usa, vê ou paga o cartão de outra conta). Os demais: unitários (datas, projeção, fluxo, comparação "até o mesmo dia") e integração **ponta a ponta com SQLite real**, criado com as mesmas migrations versionadas. Cobrem cadastro/login/logout, cookie `HttpOnly` + `SameSite=Lax`, validação (centavos fracionados, data impossível, mês 13), **isolamento entre contas** (ninguém lê, edita ou usa a categoria de outra conta), mesclar, bloqueio de exclusão, CSV com aspas e `;` escapados, JSON malformado → 400, e FKs ativas.
- **Frontend:** type-check, build de produção e **61 testes**: parser, incluindo `@cartão` e `10x`; valores pt-BR; leituras; e as **mesmas 20 regras de fatura do backend**, para garantir que a prévia mostra a fatura que a API grava.
- **Navegador real (Chromium), contra o build de produção:** 18 fluxos (login, prévia, salvar, autocompletar, inferência de receita, erro sem valor, editar, apagar + desfazer, apagar de verdade, atalhos, navegação, tabela, ajuda) e 9 cenários de falha (**API derrubada no meio do uso**, rollback, texto preservado, reenvio, **sessão forjada** → volta ao login sem loop). Mais **16 fluxos de cartão**:
  - criar cartão pela tela;
  - `@` com autocompletar;
  - parcelado com prévia "3× R$ 100,00";
  - erros de `@` desconhecido e de parcelas sem cartão;
  - apagar a compra parcelada inteira;
  - **pagar fatura pelo botão da Fita**, conferindo que a conta e as faturas caem o mesmo valor e o Disponível não muda;
  - desfazer pagamento;
  - mover lançamento para o cartão pelo editor;
  - excluir cartão.

  Mais **17 checagens de cadastro pela tela** (v3.1), rodadas no build de produção e no `npm run dev` aberto por `localhost`, `127.0.0.1` e IP de rede: aba "Criar conta", senha curta, nome curto, e-mail inválido, e-mail com maiúsculas/espaços normalizado, conta nova entra na Fita vazia com categorias padrão, e-mail repetido, sair e entrar com a conta nova, e o aviso de "página não carregou" (escondido quando o JS roda, visível quando não roda).

  Zero erros de console.
- **Screenshots** desktop e celular de todas as telas, usados para corrigir layout (categorias no celular, Sankey sem largura no celular, comparações enganosas).
- **Docker:** sintaxe do compose validada com `docker compose config`. Cada estágio dos Dockerfiles foi **reproduzido em pastas limpas** com os mesmos comandos; o estágio final (só dependências de produção, 110 MB) subiu a API em modo produção contra um banco recém-migrado e recusou o segredo de desenvolvimento.

**O que NÃO pôde ser executado lá, e você deve rodar uma vez:**

- `docker compose up --build` de verdade: o Docker Hub estava bloqueado na rede de construção, então as imagens base não puderam ser baixadas. Os estágios foram simulados como descrito acima.
- `prisma migrate deploy` pela CLI: o binário do motor de migrações estava bloqueado. Em compensação, a **versão WebAssembly oficial do mesmo motor** (`@prisma/schema-engine-wasm`, na versão exata do Prisma instalado) rodou lá:
  - A migração de cartões foi **gerada por ele**, é o mesmo SQL que `prisma migrate dev` geraria.
  - Ele confirmou **"No difference detected"** entre o schema e o banco criado do zero e entre o schema e um **banco da versão anterior com 300 lançamentos, atualizado**. Os 300 continuaram lá, com a mesma soma em centavos e zero violações de chave estrangeira.
  - A migração inicial, escrita à mão na versão anterior, também foi conferida: sem diferença. Ou seja, não haverá "drift".

---

## 8. Limitações conhecidas e próximos passos

- **Tela de abertura do app instalado (PWA) continua clara:** o manifesto aceita uma cor só. A barra do sistema acompanha o tema.
- **Cor de categoria fora da paleta** (criada por fora do app) aparece com o próprio hex no tema escuro, sem passo próprio.
- **Sem lançamentos recorrentes** (aluguel todo dia 10). É o próximo recurso natural. Vai ser um recurso próprio (frequência), não uma forma de pagamento.
- **Empréstimo:** sem lembrete de cobrança nem data combinada de devolução; não aceita empréstimo pelo cartão (pagar a compra de um amigo no cartão continua sendo despesa).
- **Boleto e cheque pré-datado não têm "a pagar":** com data futura, entram como "programado" e contam como pagos quando a data chega, como qualquer lançamento futuro. Uma lista de contas a pagar (pago / em aberto) é um recurso à parte.
- **Forma de pagamento só no formulário,** não no lançamento rápido: o `@` é dos cartões e aceita só o começo do nome (`@b` seria Bradesco ou boleto?).
- **Filtros só de despesas.** Receitas não entram (são poucas e fáceis de achar no Painel). O filtro não vai para o endereço da página, então não dá para mandar um link já filtrado.
- **Cartão:** juros do rotativo não são calculados. Pagamento parcial deixa o restante na fatura como "vencida", sem juros. Compra internacional (IOF/câmbio) é lançada pelo valor em reais.
- **Busca entre meses:** a API aceita `?q=` em `/api/transactions`, mas a interface filtra só o mês aberto.
- **Uma moeda (BRL)** e um usuário por conta (sem contas compartilhadas).
- **Testes E2E de navegador** foram rodados durante a construção, mas não estão versionados no repositório. Próximo passo: portá-los para `@playwright/test` e rodar em CI (GitHub Actions: lint + typecheck + testes + build das imagens).
- **Sem "esqueci a senha" por e-mail.** Quem administra roda `npm run user:reset-password -- email`. Recuperação por e-mail exige um provedor de envio e um fluxo de token.
- **ESLint** não está configurado (o Next 16 removeu o `next lint`); a rede de segurança atual é TypeScript estrito + testes.

---

## 9. Problemas comuns

| Sintoma | Causa provável e solução |
|---|---|
| `Configuração inválida: DATABASE_URL: O Nodus agora usa Postgres` | Seu `backend/.env` ainda aponta para o `dev.db`. Apague a linha `DATABASE_URL` e veja a seção 0. |
| `connect ECONNREFUSED 127.0.0.1:5433` | O banco local não está ligado: `npm run db:local` em outro terminal (ou use o `iniciar-nodus.cmd`). |
| `db:local` diz que a porta 5433 está ocupada | Ele já está rodando em outra janela. Feche-a ou use essa. |
| `db:import-sqlite` diz que o banco já tem contas | A importação só roda em banco vazio. Para recomeçar do zero no local: feche o `db:local`, apague a pasta `%LOCALAPPDATA%\Nodus\pgdata` e rode o `iniciar-nodus.cmd` de novo. |
| `db:check`: `You must set datasource.shadowDatabaseUrl` | Versão antiga do `prisma.config.ts` (corrigido na v4.0.1). |
| `db:check` não conecta | O `db:local` precisa estar ligado (ele cria o banco descartável `nodus_shadow`). Se ele já estava aberto antes da atualização, feche e abra de novo. |
| `db:local` avisa "pasta sincronizada" | Os dados de uma versão anterior estão em `backend\.pgdata`, dentro do OneDrive. Feche o `db:local` e mova a pasta para o caminho que ele mostra. |
| `npm install` do backend falha em `prisma generate` com erro de download | A rede bloqueia `binaries.prisma.sh` (comum em rede corporativa). Tente outra rede, ou configure `PRISMA_ENGINES_MIRROR`. |
| `Error: Configuração inválida` ao subir a API | Alguma variável do `.env` está fora do formato. A mensagem diz qual. Em produção, `JWT_SECRET` é obrigatório. |
| Toast "Não foi possível falar com a API" | A API não está rodando no terminal 1, ou `API_URL` em `frontend/.env.local` aponta para outro lugar. |
| `relation "users" does not exist` / `The table public.users does not exist` | Faltou preparar o banco: `npm run db:bootstrap` no backend (com o `db:local` ligado). |
| `no such table: cards` / `no such column: cardId` | Atualizou o código mas não o banco: `npm run db:migrate` no backend (veja a seção 0). |
| `Property 'card' does not exist` / erro de tipo do Prisma | Client antigo: `npm run db:generate` (ou `npm install`) no backend. |
| Página aparece, mas **nenhum botão responde** (Criar conta, Entrar, abas) | O JavaScript não carregou. Com `npm run dev`, a causa típica é abrir por um endereço que o Next não libera: o terminal do frontend mostra `Blocked cross-origin request to Next.js dev resource`. Abra por `http://localhost:3000`, ou libere o host com `DEV_ORIGINS` (seção 2.3). Desde a v3.1 a própria página mostra um aviso depois de 4 s nesse caso. |
| Login funciona mas volto para `/entrar` | Cookie bloqueado pelo navegador para `localhost`? Teste em janela normal (não anônima com cookies bloqueados). |
| `node: bad option` / erro de sintaxe estranho | Node antigo. Precisa ser 22.12+ (`node -v`). |
| "Acesso a este e-mail bloqueado" | 3 senhas erradas seguidas. Espere o tempo indicado ou rode `npm run user:unlock -- seu@email` no backend. |
| `403` com `PROXY_REQUIRED` | A API tem `PROXY_SECRET` e a requisição não veio do site, ou o valor difere entre `backend/.env` e `frontend/.env.local`. Use o mesmo nos dois (ou nenhum, em desenvolvimento). |
| `500` com `MISCONFIGURED` no site | Em produção, `API_URL` fora da rede privada precisa ser `https://`, e `PROXY_SECRET` precisa estar definido no site. |
| "Código de convite inválido" | O servidor está em `REGISTRATION_MODE=invite` (padrão em produção). Peça o `INVITE_CODE` a quem administra. |
| `Configuração inválida` em produção | A API lista o que falta: `JWT_SECRET` 32+, `PROXY_SECRET` 32+, `INVITE_CODE` 12+, sem `COOKIE_SECURE=false`. Um `backend/.env` de desenvolvimento esquecido na pasta também causa isso. |
| Porta 3000 ou 3333 ocupada | Mude `PORT` no `backend/.env` (e `API_URL` no frontend), ou rode o frontend com `npm run dev -- -p 3001`. |
