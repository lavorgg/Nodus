# Nodus · Segurança, LGPD e revisão antes da publicação (v4)

> Não sou advogado. A parte jurídica abaixo é um mapa de riscos e um ponto de partida sólido para um projeto pessoal com poucos usuários convidados. Não substitui revisão profissional se o Nodus crescer, cobrar ou abrir o cadastro.

## 1. Item por item

| Item pedido | Situação | Onde está | Como foi verificado |
|---|---|---|---|
| Política de privacidade | Feita | `/privacidade` (`frontend/src/app/privacidade`) | axe sem violações; revisão do texto contra LGPD arts. 7, 9, 18, 33, 48 |
| Termos de serviço | Feitos | `/termos` | axe sem violações |
| Aviso de cookies | Informativo (não é pedido de consentimento: só há o cookie essencial de sessão e, desde a v4.3, o cookie de preferência `nodus_tema`, criado só quando a pessoa escolhe um tema) | `CookieNotice.tsx` + tabela em `/privacidade#cookies` | navegador: aparece na 1ª visita, some após "Entendi" |
| Formulários LGPD | Aceite no cadastro (versão + data gravadas) e **Minha conta**: corrigir nome, baixar dados (JSON), sair de todos os aparelhos, excluir conta | `/conta`, `/api/account/*` | testes de integração + navegador |
| Scripts de tracking | **Nenhum.** Sem analytics, pixel, fonte ou script de terceiros. A CSP impede que algum seja adicionado por engano | `src/proxy.ts` (CSP) | varredura do código; CSP `script-src` com nonce + `strict-dynamic` |
| Acessibilidade | WCAG 2.1/2.2 AA: 0 violações no axe-core em 24 combinações de tela, estado e tamanho; teclado validado | vários componentes | `axe-core` 4.14 + Playwright; 10 checagens de teclado |
| Alt nas imagens | Não há `<img>`. Os SVGs informativos têm `role="img"` + `aria-label`; os decorativos, `aria-hidden` | | axe (`image-alt`, `svg-img-alt`) |
| Contraste | Corrigido: o cinza terciário foi de `#66736f` (3,9–4,6:1) para `#5c6864` (≥ 4,6:1 em todos os fundos). As linhas "programado" pararam de usar opacidade (caíam para 2,4:1) | `globals.css`, `palette.ts`, `Tape.tsx` | axe + cálculo de contraste |
| Conformidade LGPD | Ver seção 6 | | |
| Riscos jurídicos | Ver seção 7 | | |
| HTTPS e redirecionamento | Vercel: redireciona HTTP→HTTPS (308) na borda, sempre. App: HSTS de 2 anos, `upgrade-insecure-requests`, cookie `__Host-` + `Secure`, redirect 308 próprio para outras hospedagens | `next.config.ts`, `src/proxy.ts` | cabeçalhos conferidos no build de produção |
| Spam e abuso | Convite, limite de contas, campo-isca, limites por IP no banco, limite geral, tetos por conta, corpo máximo | ver seção 4 | testes de integração |
| Headers de segurança | Ver seção 3 | | `curl -I` no build de produção |
| Dependências | Next 16.4.0 tinha **RCE sem autenticação** (CVE), corrigido em 16.4.3. Também: zod (DoS de memória), body-parser (DoS), Prisma 7.10.1. `npm audit`: 0 vulnerabilidades nos dois projetos | `package.json` | `npm audit` |
| 3 tentativas de login → bloqueio | Bloqueio temporário progressivo: 15 min → 1 h → 24 h | `backend/src/lib/login-throttle.ts` | 6 testes, inclusive 20 tentativas em paralelo (só 3 senhas conferidas) |
| Revisão antes da publicação | Script automático + checklist manual | `scripts/predeploy-check.mjs`, seção 9 | rodado com configuração boa e ruim |

## 2. Achados que não estavam na lista (e foram corrigidos)

1. **Next.js 16.4.0 com execução remota de código** (crítico, sem autenticação). Atualizado para 16.4.3.
2. **Limite de tentativas burlável por IP falso.** O Next só preenche `X-Forwarded-For` quando o cliente não manda um (`??=` no código do Next), e o proxy `/api` repassava o primeiro IP desse cabeçalho. Quem mandasse um IP diferente a cada tentativa ganhava um limite novo. Agora o IP vai num cabeçalho próprio, aceito pela API só junto do segredo compartilhado.
3. **Sessão impossível de revogar.** O JWT valia 30 dias e o logout só apagava o cookie: um cookie roubado continuava válido. Agora a sessão carrega uma versão conferida no banco a cada requisição, e trocar a senha, "sair de todos" ou excluir a conta derruba tudo na hora. A duração padrão caiu para 7 dias.
4. **Injeção de fórmula no CSV.** Uma descrição como `=HYPERLINK(...)` virava fórmula ao abrir no Excel. Corrigido (prefixo `'`, recomendação da OWASP).
5. **Senha de 72 "caracteres" ≠ 72 bytes.** Com acentos, o fim da senha era ignorado pelo bcrypt sem aviso. Agora o limite é em bytes. Senhas muito comuns e senhas que contêm o e-mail são recusadas.
6. **Conta demo com senha pública em produção.** Desligada por padrão em produção (botão escondido, seed recusado).
7. **O zip enviado continha `backend/.env`, `frontend/.env.local` e o `dev.db` com dados pessoais reais.** O `.gitignore` já os excluía; a checagem pré-publicação agora também falha se algum deles estiver versionado.

## 3. Cabeçalhos

| Cabeçalho | Valor | Onde |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` (nonce novo a cada requisição) | `src/proxy.ts` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (só em produção) | `next.config.ts` |
| `X-Frame-Options` | `DENY` | `next.config.ts` |
| `X-Content-Type-Options` | `nosniff` | `next.config.ts` |
| `Referrer-Policy` | `same-origin` | `next.config.ts` |
| `Permissions-Policy` | câmera, microfone, localização, pagamento, USB etc. desligados | `next.config.ts` |
| `Cross-Origin-Opener-Policy` / `-Resource-Policy` | `same-origin` | `next.config.ts` |
| `Cache-Control` em `/api/*` | `private, no-store` | proxy `/api` + API |
| `X-Robots-Tag` em `/api/*` + meta `robots` | `noindex, nofollow` | `next.config.ts`, `layout.tsx` |
| API (Express) | CSP `default-src 'none'`, sem `x-powered-by` | `backend/src/app.ts` |

**Trade-off assumido:** `style-src 'unsafe-inline'`. O React e o Recharts usam o atributo `style`, que não aceita nonce. CSS não executa código; o risco residual é baixo e documentado.

`preload` no HSTS ficou de fora de propósito: é um compromisso permanente com a lista dos navegadores. Os domínios `*.vercel.app` já são pré-carregados pela própria Vercel; decida o `preload` quando tiver domínio próprio.

## 4. Login, sessões e abuso

**Bloqueio por e-mail** (`login-throttle.ts`):
- 3 senhas erradas seguidas, dentro de 15 min → bloqueio de **15 min**; reincidência → **1 h**; depois → **24 h** (teto).
- Login certo zera tudo. Se o último bloqueio terminou há mais de 24 h, a escada recomeça.
- Durante o bloqueio, nem a senha certa entra (nem é conferida).
- A contagem é pelo hash do e-mail, **exista a conta ou não**: a resposta não revela quais e-mails estão cadastrados.
- A tentativa é reservada num único `UPSERT … RETURNING` atômico antes de conferir a senha. Por isso 20 requisições simultâneas conferem no máximo 3 senhas (há teste que conta as chamadas ao bcrypt).
- O mesmo bloqueio vale para "senha atual" na troca de senha e para a confirmação da exclusão de conta: quem roubar a sessão não consegue chutar a senha por ali.
- **Por que não permanente:** não há recuperação por e-mail, então um bloqueio permanente deixaria qualquer pessoa que saiba o seu e-mail te trancar para sempre com 3 tentativas.
- Desbloqueio manual: `npm run user:unlock -- email@x.com`.

**Camadas contra abuso:**

| Camada | Valor padrão | Guardado em |
|---|---|---|
| Bloqueio por e-mail | 3 erros → 15 min / 1 h / 24 h | banco |
| Logins por IP | 20 a cada 15 min | banco (vale entre instâncias serverless) |
| Cadastros por IP | 5 por hora | banco |
| Requisições por IP (toda a API) | 1.500 a cada 15 min | memória (para-choque barato) |
| Cadastro | por convite (`INVITE_CODE`), padrão em produção | env |
| Teto de contas | 25 (`MAX_USERS`) | env |
| Campo-isca no cadastro | robôs que preenchem tudo são recusados | — |
| Tetos por conta | 100 categorias, 20 cartões | código |
| Corpo da requisição | 32 KB na API, 64 KB no proxy | código |

**Sessão:** cookie `__Host-nodus_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sem `Domain`), JWT HS256 com `iss`/`aud`, 7 dias, versão conferida no banco a cada requisição.

**CSRF:** além do `SameSite=Lax`, o proxy `/api` recusa escrita (POST/PATCH/PUT/DELETE) que não venha da própria origem (`Sec-Fetch-Site`, com `Origin × Host` como reserva).

**API isolada:** com `PROXY_SECRET` (obrigatório em produção), a API responde 403 a qualquer requisição sem o segredo, mesmo que a URL dela vaze.

## 5. Administração

```bash
npm run user:list                              # contas (sem dados financeiros)
npm run user:unlock -- email@x.com             # desfaz bloqueio de login
npm run user:reset-password -- email@x.com     # gera senha nova e derruba as sessões
```

Imagem Docker (sem `tsx`): `node dist/scripts/user-admin.js <comando> [email]`.
Banco na nuvem (Neon): rode na sua máquina com `DATABASE_URL` apontando para a URL **sem** `-pooler` do Neon (só na janela do terminal, ex.: `$env:DATABASE_URL="..."` no PowerShell).

## 6. LGPD: o que está coberto

| Exigência | Como |
|---|---|
| Transparência (art. 9º) | Política com controlador, dados, finalidades, bases, compartilhamento, retenção, direitos e contato |
| Base legal (art. 7º) | Execução dos Termos (V) para o serviço; legítimo interesse (IX) para segurança; exercício de direitos (VI) para guardar o aceite |
| Prova do aceite (art. 8º, §2º) | `termsAcceptedAt` + `termsVersion`; a API recusa versão desatualizada |
| Minimização (art. 6º, III) | Sem CPF, número de cartão, dados sensíveis, analytics; logs sem query string |
| Direitos do titular (art. 18) | Acesso e portabilidade (JSON), correção, eliminação: autoatendimento em `/conta`. Demais pedidos por e-mail, resposta em até 15 dias |
| Segurança (art. 46) | Seções 3 e 4; conexão com o banco por TLS (`sslmode=require`, conferido pela checagem pré-publicação) |
| Incidente (art. 48) | Comunicar ANPD e titulares em **3 dias úteis** a partir do conhecimento (Res. CD/ANPD nº 15/2024), **em dobro para agente de pequeno porte**. Formulário no site da ANPD |
| Encarregado (art. 41) | Dispensado para agente de pequeno porte (Res. CD/ANPD nº 2/2022), mantendo canal de contato (`LEGAL_CONTACT_EMAIL`) |
| Transferência internacional (art. 33) | Declarada na Política (Vercel EUA). Escolha região São Paulo quando houver |

## 7. Riscos jurídicos (do maior para o menor)

1. **Você passa a tratar dados financeiros de terceiros.** Uso só seu = fora da LGPD (art. 4º, I). Com amigos usando, a exclusão de uso "exclusivamente particular" fica discutível. Tudo acima foi feito para esse cenário; o risco residual é baixo enquanto o cadastro for por convite e sem cobrança.
2. **Incidente com dados de amigos.** É o risco real. Mitigação: o que está na seção 4, mais o plano do art. 48 (prazo acima). Guarde os logs da hospedagem pelo tempo que a Política declara.
3. **Textos que não batem com a realidade.** A Política diz: histórico do banco até 7 dias (Neon Free: 6 h), backups manuais até 30 dias, logs até 30 dias, provedores Vercel e Neon com dados em São Paulo. Se mudar de plano, provedor ou região, ajuste o texto e o `LEGAL_PROVIDERS`. Política inexata é pior que política genérica.
3a. **Backups manuais (`npm run db:export`) contêm dados de todos e hashes de senha.** Guarde criptografado e apague após 30 dias, como a Política promete.
4. **Transferência internacional sem cláusulas-padrão.** A Res. CD/ANPD nº 19/2024 trata de cláusulas contratuais padrão. Os provedores grandes publicam DPAs; para um projeto pessoal o risco é baixo, mas existe.
5. **Limitação de responsabilidade.** Sem cobrança, dificilmente há relação de consumo (CDC). Mesmo assim, os Termos não tentam afastar responsabilidade por dolo ou culpa grave (cláusula assim seria nula).
6. **Nome "Nodus".** Há marcas com esse nome. Para uso pessoal, irrelevante; se virar produto, pesquise no INPI antes.
7. **Marco Civil, art. 15** (guarda de logs por 6 meses): vale para provedor de aplicação constituído como pessoa jurídica com fins econômicos. Não se aplica a pessoa física sem fins lucrativos; volta a importar se isso mudar.

## 8. Riscos técnicos residuais (aceitos e documentados)

- **Fora da Vercel, sem proxy reverso, o IP pode ser falsificado** (o Next aceita `X-Forwarded-For` do cliente). Na Vercel não acontece: a borda sobrescreve. Em outra hospedagem, use `CLIENT_IP_HEADER` com o cabeçalho que o seu proxy reverso escreve. O bloqueio por e-mail vale de qualquer forma.
- **Bloqueio por e-mail permite incômodo:** quem souber o e-mail de alguém consegue mantê-lo bloqueado por até 24 h, renovando. É o preço de não ser permanente nem revelar contas. O dono destrava com `user:unlock`.
- **Esqueci a senha:** sem e-mail transacional, quem administra roda `user:reset-password`. Adicionar recuperação por e-mail exige um provedor de envio e um fluxo de token. Fica para quando houver mais usuários.
- **Migração do Postgres escrita à mão e não conferida pelo motor oficial do Prisma** (binário bloqueado na rede de construção). Os testes aplicam o SQL num Postgres real e usam todos os modelos e colunas. Rode uma vez na sua máquina:
  `cd backend && npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --exit-code` (esperado: sem diferença, código 0).

## 9. Revisão manual antes de publicar

Rode primeiro a parte automática:

```bash
cp deploy.env.example deploy.env      # preencha com os valores de PRODUÇÃO (não commitar)
node --env-file=deploy.env scripts/predeploy-check.mjs --full
```

Depois, o que só uma pessoa confere:

- [ ] Passo a passo de `docs/DEPLOY-VERCEL.md` seguido; banco Neon só no ambiente Production (Preview desmarcado).
- [ ] Região **São Paulo** nos dois projetos da Vercel (`gru1`) e no Neon (`aws-sa-east-1`).
- [ ] `LEGAL_PROVIDERS` lista exatamente os provedores usados, e a retenção na Política bate com eles (Neon Free: histórico de 6 h; backups manuais apagados após 30 dias).
- [ ] Leu `/privacidade` e `/termos` publicados, com o seu nome e e-mail no lugar.
- [ ] Segredos gerados agora (`openssl rand -hex 32`), diferentes entre si e dos de desenvolvimento; guardados num gerenciador de senhas.
- [ ] `INVITE_CODE` enviado aos amigos por canal privado. Depois que todos entrarem: `REGISTRATION_MODE=closed`.
- [ ] A URL direta da API responde **403** (`curl https://sua-api/api/auth/config`).
- [ ] O site responde com os cabeçalhos da seção 3 (`curl -I https://seu-site/entrar`) e passa no [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory).
- [ ] 3 senhas erradas na sua própria conta em produção → bloqueio de 15 min → `user:unlock` funciona.
- [ ] Exportar dados e excluir uma conta de teste em produção.
- [ ] O `dev.db` com seus dados pessoais **não** foi enviado a lugar nenhum (repositório, hospedagem, chats).
- [ ] Plano de incidente anotado: quem avisa os amigos, como, e o formulário da ANPD (prazo da seção 6).
