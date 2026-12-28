# Roteiro do dia da subida para a nuvem (Sprint 10b-2)

> Plano aprovado em `docs/sprints/SPRINT_10B_PLAN.md` (D-10b-1 a D-10b-7). Preparado na 10b-1 (21/12/2026).
>
> **Regras do dia:**
> - Só contas e projetos próprios da BeltFlow.
> - Chave nunca passa pelo chat: só vai para o arquivo da seção 1, fora da pasta do projeto, e para as variáveis da Vercel. O último passo do dia apaga esse arquivo (seção 8b).
> - Cada publicação só acontece com o seu "pode".
> - Os nomes de menus dos painéis mudam com o tempo. Se um caminho daqui não bater, procure pelo nome da opção e anote a correção neste arquivo.
>
> **O app já está no ar e precisa de uma correção?** Vá direto à seção 11.

**Quem faz:** **Você** = o fundador. **Claude** = conduz, roda os scripts que não leem chave nem pedem senha, e confere.

**Acesso ao banco e dados reais:** o `supabase login` dá ao CLI acesso ao banco inteiro, **sem pedir a senha** (conferido na versão 3.7.0 em 22/12/2026). Enquanto você estiver logado, com o projeto ligado, qualquer programa aberto no seu Windows alcança os dados, inclusive o Claude. Quem fecha a porta é o logout. Por isso:
- o login, o `link`, o `db push`, o `cloud:preflight` da produção, o `cloud:weekly`, o `cloud:backup` e a conferência da cópia rodam no **seu** terminal, e Claude só lê o resumo que você mostrar. Seu terminal é uma janela do PowerShell que você mesmo abriu na pasta do projeto, e não o painel de terminal do Claude, que ele consegue ler;
- **cada sessão termina com `npx supabase unlink` e `npx supabase logout --yes`**, também quando algo dá errado. Na cópia da semana, o `npm run cloud:weekly` faz isso sozinho. Sem o `--yes`, o CLI pergunta se você quer sair, e o Enter responde que não;
- nunca cole senha, chave nem dado de aluno no chat.

**Para abrir o seu terminal:** no Explorador, entre na pasta do projeto, a `beltflow`, clique com o botão direito num espaço vazio e escolha **Abrir no Terminal**. Aparece uma linha que começa com `PS` e termina com `beltflow>`. Ao colar várias linhas, ele pergunta se você quer continuar: escolha **Colar mesmo assim** e, no fim, aperte Enter. Se um comando responder "Could not read package.json", a janela está em outra pasta: feche e abra de novo assim.

> **O ambiente de teste já existe, desde 24/12/2026:** `docs/TEST_ENVIRONMENT.md` adiantou o `beltflow-dev` e a prévia (4.3 e 4.3b). No dia, confira esses dois passos em vez de repetir, e lembre que lá as contas nascem no painel, com o cadastro desligado.

## 0. Antes do dia (só você)

| # | Passo | Pronto quando |
|---|---|---|
| 0.1 | **E-mail de cadastro** (D-10b-2, mudou em 28/12/2026): o domínio será o `beltflow.com.br`, que só pode ser pedido em 13/01. No dia da subida, os e-mails saem do Gmail da BeltFlow (passo 3.4b) | O teste no `beltflow-dev` chegou |
| 0.2 | **Resend:** criar a conta da BeltFlow, adicionar o domínio (de preferência um subdomínio só para envio, como o Resend recomenda) e pôr no DNS os registros que ele pedir. **Plano:** o gratuito manda no máximo 100 e-mails por dia e 3.000 por mês. Na semana dos convites do portal, uma turma de 100 alunos passa disso numa noite: assine o Pro nesse mês (US$ 20, sem limite por dia) ou convide em lotes de menos de 100 por dia. Deixe o **rastreio de cliques desligado**, como vem de fábrica: ligado, ele troca os links, e o token passaria por outro endereço | O Resend mostra o domínio como verificado (pode levar horas ou dias) |
| 0.3 | **Supabase, na véspera (07/01):** passar a organização **beltflow** para o plano **Pro** e criar nela o projeto `beltflow-prod` (backup diário), na região South America (São Paulo), com a opção **"Automatically expose new tables" desligada**. Guardar a senha do banco num gerenciador de senhas. A outra organização, **BeltFlow Teste**, já existe com o `beltflow-dev` e continua gratuita: são duas porque o plano é da organização, e não dá para misturar pago e gratuito na mesma | O `beltflow-prod` aparece na organização beltflow, no plano Pro |
| 0.4 | **GitHub, em 11/01, depois da subida e antes do primeiro dado real** (é uma das condições da seção 9). **Nesta ordem:** assinar o Pro, pôr o teto de gasto (`docs/FOUNDER_CHECKLIST.md`, item 8c) e só então tornar o repositório privado (D11): sem o Pro, o `main` e o `develop` ficam sem proteção. Logo em seguida, avisar o Claude, que confere os testes | O repositório aparece como "Private", e o Claude conferiu os testes |
| 0.5 | **Vercel, na véspera (07/01):** assinar o Pro. Os termos da Vercel (seção 4, "Hobby Plan") só permitem o gratuito para uso pessoal ou não comercial; o Pro custa US$ 20 por mês por pessoa que publica | O plano está certo |
| 0.6 | **Revisão jurídica:** a mensagem pronta e os anexos em Word estão em `docs/legal/lawyer/`. Eles levam ao advogado o inventário (`docs/legal/DATA_INVENTORY.md`), o rascunho do termo do piloto (`docs/legal/PILOT_TERMS_DRAFT.md`), os termos e a política do portal (`src/components/portal/terms.ts`), a ciência que a academia confirma no cadastro (`src/lib/students/domain.ts`), o aviso do formulário do site (`src/components/site/legal.ts`) e a pergunta sobre os termos para a equipe da academia, que hoje não existem | Ok do advogado, ou risco aceito por escrito, texto por texto |
| 0.7 | **Reservar o dia: sexta, 08/01/2027,** com 3 a 4 horas livres. Se o domínio, a conversa com o mestre ou o termo atrasar, a data anda uma semana (`docs/PILOT_CALENDAR.md`) | Data marcada |
| 0.8 | **Ligar o BitLocker** no disco C: (passo a passo abaixo): a cópia de segurança com dados reais fica nesse disco | O Windows mostra o BitLocker ativado no C:, e a chave de recuperação está fora do computador |

**Como ligar o BitLocker** (Windows 11 Pro; os nomes dos menus podem variar):
1. No menu Iniciar, procure **"Gerenciar BitLocker"** e, na unidade C:, toque em **"Ativar BitLocker"**.
2. Quando ele pedir, **guarde a chave de recuperação fora deste computador**: na sua conta da Microsoft e também impressa ou num gerenciador de senhas. **Sem essa chave, um problema no Windows pode deixar o disco inacessível para sempre.** Nunca a mande no chat nem a ponha no repositório.
3. Escolha cifrar a **unidade inteira**: o computador já está em uso, e assim o que foi apagado também fica protegido.
4. Deixe terminar, com o computador na tomada. Dá para usar durante o processo.
5. Volte ao "Gerenciar BitLocker" e veja se o C: aparece como ativado. Abra a chave guardada e confira que consegue lê-la.

## 1. Arquivo de variáveis da nuvem (você, no seu terminal)

1. Crie o arquivo em `beltflow-copias`, na sua pasta de usuário, a mesma da cópia do banco (decisão K5). **Nunca na pasta do projeto**, onde as IAs trabalham, nem em Documentos, Imagens ou na Área de Trabalho, que costumam ir para o OneDrive. Cole no PowerShell:

```
New-Item -ItemType Directory -Force "$HOME\beltflow-copias"
New-Item -ItemType File "$HOME\beltflow-copias\.env.cloud.local"
notepad "$HOME\beltflow-copias\.env.cloud.local"
```

2. No Bloco de Notas, preencha e salve, copiando do painel do Supabase (`beltflow-prod`, Project Settings → API Keys / Data API) e gerando os dois últimos valores:

```
NEXT_PUBLIC_SITE_URL=https://beltflow-wheat.vercel.app
NEXT_PUBLIC_SUPABASE_URL=https://<ref-do-beltflow-prod>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
LEAD_IP_HMAC_SECRET=<saída de: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=<saída de: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))">
```

A última é do próprio Next: sem ela, a chave interna dos formulários muda no máximo a cada 14 dias, e quem estava com a página aberta na hora da publicação precisa recarregar.

3. **Não** coloque `CSP_MODE` nem `LEAD_ALLOW_FIXED_IP` (o preflight recusa).

## 2. Banco de produção

| # | Quem | Passo | Conferência |
|---|---|---|---|
| 2.0 | Você, no seu terminal | `npx supabase login` (abre o navegador: entre com a conta **da BeltFlow**) e `npx supabase projects list` | A lista mostra só o `beltflow-prod` e o `beltflow-dev`. Apareceu projeto de outra empresa: é a conta errada, rode `npx supabase logout --yes` e entre com a certa |
| 2.1 | Você, no seu terminal | `npx supabase link --project-ref <ref-do-beltflow-prod>` | "Finished supabase link" |
| 2.2 | Você, no seu terminal | `npm run cloud:preflight -- --env-file "$HOME\beltflow-copias\.env.cloud.local" --skip-migrations` | Variáveis: todas "ok" e, no fim, "Variáveis certas. Falta conferir as migrations (passo 2.4)." Se ele recusar o lugar do arquivo, faça o que ele mostrar na tela, na ordem, antes de rodar de novo |
| 2.3 | Você, no seu terminal, com Claude conferindo a saída | `npx supabase db push --remote --dry-run` e, depois de vermos a lista juntos, `npx supabase db push --remote` (o CLI só pede a confirmação, sim ou não). **Nunca** o `seed.sql` | Todas as migrations aplicadas: o total é o número de arquivos em `supabase/migrations/`. O CLI aplica pela ordem do número |
| 2.4 | Você, no seu terminal | `npm run cloud:preflight -- --env-file "$HOME\beltflow-copias\.env.cloud.local"` | "Pronto para publicar.": variáveis do projeto ligado, URL de produção e todas as migrations no banco |
| 2.5 | Você | Painel → Database → Extensions: confirmar que dá para ligar `pg_cron`. Depois, no SQL Editor, colar e rodar `supabase/production/01_schedules.sql` | A última consulta lista os 3 agendamentos ativos, do `postgres` |
| 2.6 | Você, no seu terminal; Claude compara | `npx supabase db advisors --remote --type security --level info -o json > advisor.json`. Depois, Claude roda `node scripts/security-advisor.mjs --compare advisor.json`, e o arquivo pode ser apagado (só tem nomes de tabelas e funções) | "O painel mostra só o que se espera." A lista está em `docs/SECURITY_ADVISOR.md`: duas funções abertas a quem não entrou (`public_site` e `public_app`), as abertas a quem entrou (são as portas do app: cada uma confere o papel por dentro) e as tabelas com RLS e sem policy (fechadas de propósito). Saiu "FORA DA LISTA": parar. O painel (Advisors) mostra o mesmo, com mais de cem linhas. Os avisos de autenticação são conferidos depois da seção 3 |

**Voltar atrás:** antes de entrar dado real, o projeto pode ser apagado e recriado. O projeto novo tem outro endereço e outras chaves, então refaça, nesta ordem: 2.1 a 2.6, a seção 3 inteira, as variáveis da Vercel (4.2) e uma publicação nova, porque o endereço do Supabase entra no app na hora do build. Com dado real dentro, o caminho é outro: seção 11, caso 3.

## 3. Autenticação (você, no painel; Claude confere)

| # | Onde (painel do `beltflow-prod`) | O que pôr |
|---|---|---|
| 3.1 | Authentication → URL Configuration | Site URL: `https://beltflow-wheat.vercel.app`, **sem barra no fim** e igual à `NEXT_PUBLIC_SITE_URL`: os três e-mails montam o link com ela, e com outro endereço a pessoa perde o convite no caminho. Redirect URLs: `https://beltflow-wheat.vercel.app/auth/confirm**` |
| 3.2 | Authentication → Sign In / Providers → Email | Confirmação de e-mail obrigatória; "secure email change" ligado; "secure password change" ligado; senha mínima 10, com letras e dígitos; validade do link de e-mail (email OTP expiration) em **3600 segundos**, a 1 hora que os guias dizem; proteção contra senhas vazadas (leaked password protection) **ligada**, que é do plano Pro. O login por telefone fica desligado, mas "Confirm phone" fica **ligado**: sem ele, o Supabase responde "já cadastrado" a quem consultar a API com o e-mail de outra pessoa. Se houver a opção que exige a **senha atual** para trocar a senha (require current password), ela fica **desligada**: o app não pede a senha atual, e com ela ligada trocar a senha em Minha conta falha |
| 3.3 | Authentication → Sessions (ou JWT settings) | Prazo do token de acesso: **1800 segundos** (30 min, D-10b-3) |
| 3.4 | Authentication → Emails → SMTP Settings | Servidor `smtp.resend.com`, porta `465`, usuário `resend`; a senha é a chave do Resend, colada só ali. Remetente no domínio verificado (ex.: `nao-responda@<domínio>`), nome "BeltFlow". O intervalo mínimo entre dois e-mails para a mesma pessoa fica em **60 segundos**, e nunca abaixo de 10: o app reconhece o cadastro repetido por um intervalo maior que 10 s |
| 3.4b | **Enquanto o `beltflow.com.br` não for seu,** no lugar do Resend: servidor `smtp.gmail.com`, porta `465`, usuário e remetente iguais ao Gmail da BeltFlow, e a senha é uma **senha de app** criada na conta Google (pede a verificação em duas etapas), colada só ali, nunca no chat. Nome do remetente "BeltFlow". Serve para o mestre e a equipe, não para os convites dos alunos: o limite é de uns 500 por dia, segundo a comunidade do Gmail, e o Google pode mudá-lo. Teste antes no `beltflow-dev`. Quando o domínio sair: volte ao 3.4 e apague a senha de app |
| 3.5 | Authentication → Emails → Templates | Para cada modelo, o assunto e o HTML de `supabase/templates/` (os assuntos estão em `supabase/config.jsonc`): Confirm signup = `confirmation.html`; Reset password = `recovery.html`; Change email = `email_change.html`; e o aviso de senha trocada = `password_changed.html`, se o painel oferecer avisos |
| 3.6 | Authentication → Rate Limits | **Trocar os números**, porque o login, o cadastro e a confirmação saem do servidor do app e contam como um endereço só. Ao ligar o SMTP próprio, o Supabase deixa 30 e-mails por hora no projeto inteiro. Pôr: envio de e-mails, **200 por hora**; cadastros e logins, **150 a cada 5 minutos**; verificações, **150 a cada 5 minutos**; renovações de sessão, **1.000 a cada 5 minutos**. Anotar no relatório |

**Voltar atrás:** anote o valor antigo de cada opção antes de trocar. Todas voltam por ali mesmo, sem publicar de novo.

## 4. Vercel (você; Claude confere)

| # | Passo |
|---|---|
| 4.1 | Project Settings → Build and Deployment: Framework Preset **Next.js** e Node.js **24** (o `package.json` já pede 24; o log do build mostra "Node.js 24", sem aviso de `engines`). Project Settings → Functions: região **São Paulo (gru1)** |
| 4.2 | Project Settings → Environment Variables, ambiente **Production**: as seis variáveis do `.env.cloud.local` (as do Supabase do `beltflow-prod`). Na mesma página, deixar ligada a opção de expor as variáveis de sistema da Vercel ao app: o formulário do site depende dela para saber de onde veio o pedido |
| 4.2b | Project Settings → Advanced → **Skew Protection** ligada (só existe no Pro), com a idade máxima em 7 dias: quem estava com a página aberta durante uma publicação continua sendo atendido pela versão antiga, até recarregar a página ou até essa versão completar 7 dias (contados da criação dela, e não da troca) |
| 4.3 | **Ambiente Preview, montado em 24/12/2026; no dia, só conferir:** as mesmas seis, mas com as chaves do `beltflow-dev`, outros segredos e, em `NEXT_PUBLIC_SITE_URL`, o endereço fixo da prévia da branch `develop` (copie do painel; tem a forma `https://<projeto>-git-develop-<conta>.vercel.app`). Cada prévia tem o seu próprio endereço, então os links dos e-mails de todas abrem esse. **Preview nunca aponta para o banco de produção** |
| 4.3b | **Banco das prévias, montado em 24/12/2026; no dia, só conferir:** no seu terminal, `npx supabase db push --remote=<ref-do-beltflow-dev>`, **sem** religar a pasta com `link` (a pasta fica sempre ligada à produção, porque o backup copia o projeto ligado) e sem o `seed.sql`. Parou em "IPv6 is not supported": o jeito está em `docs/TEST_ENVIRONMENT.md`, passo 2. No painel do `beltflow-dev`: Site URL e Redirect URL da prévia (o endereço fixo do 4.3), e uma conta fictícia criada em Authentication → Users. Confira, ainda com a pasta ligada ao `beltflow-prod`: copie as seis variáveis do Preview para um arquivo `.env.preview.local` (a regra `.env*` já o deixa fora do Git) e rode `npm run cloud:preflight -- --env-file .env.preview.local --preview <ref-do-beltflow-dev>`. Tem de sair "ok prévias separadas da produção", "ok projeto das prévias" e "Pronto para publicar." |
| 4.4 | Conferir que a produção publica a branch `main` |
| 4.5 | Se ainda existir um projeto externo antigo ligado ao repositório, desligar a integração dele. O check "Vercel" dos PRs já é o da prévia da BeltFlow |

## 5. Levar o app ao `main` (Claude, com o seu "pode")

1. Abrir o PR `develop` → `main` com o texto de `docs/sprints/sprint-10/PR_MAIN.md` e esperar tudo verde: os dois checks do CI e os cinco `Browser tests`. O GitHub deixa fazer o merge sem esses cinco; nós, não. Reserve até 40 minutos: o mais demorado leva uns 16 com o repositório público e deve levar mais com ele privado, porque a máquina é menor.
2. Com o seu "pode", fazer o merge. A Vercel publica.
3. Logo depois, você aplica a proteção das branches (seção 8).

**Voltar atrás:** Vercel → Deployments → **Instant Rollback** para a publicação anterior.
- Na **primeira** publicação, a anterior é só o kit de planejamento, e a página inicial dá 404: é melhor corrigir e publicar de novo.
- O rollback **desliga a publicação automática**. Depois da correção, o CI fica verde e a produção não muda até alguém promover a publicação nova no painel, o que liga o automático de novo.
- O banco não volta junto. Antes de voltar, veja se a versão anterior funciona com ele: seção 11, caso 3.

## 6. Conferência da produção

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6.1 | Claude | `npm run cloud:smoke -- https://beltflow-wheat.vercel.app` | "Produção conferida.", com o aviso de que o formulário do site não foi conferido (é o 6.7) |
| 6.2 | Você | Criar a sua conta no app, pelo cadastro, com o seu e-mail. **Abra o link do e-mail em OUTRO aparelho** (cadastro no computador, link no celular) | O e-mail em português chega pelo domínio da BeltFlow. O link abre uma página do app com um botão; é o toque no botão que confirma, nos dois aparelhos |
| 6.3 | Você | No SQL Editor, rodar `supabase/production/02_first_super_admin.sql` com o seu e-mail nos dois lugares indicados (não salvar o arquivo com ele) | A conferência lista o seu e-mail e o id; confira que é a sua conta antes de seguir |
| 6.3b | Você | Plataforma → Cobrança → **Contato de suporte** (o WhatsApp ou o e-mail da BeltFlow) e salvar. Na produção ele nasce vazio, e sem ele o mestre lê "Fale com a equipe BeltFlow" sem saber por onde | O contato aparece em Configurações → Assinatura, para o dono de uma academia (confira no 6.5) |
| 6.4 | Você | "Esqueci minha senha" na tela de entrada; abra o link no celular. Repita a partir de um convite aberto sem sessão | O e-mail chega e a senha nova funciona, também abrindo em outro aparelho (mesma observação do 6.2). Vindo do convite, "Voltar ao convite" leva de volta a ele |
| 6.4b | Você | Com um e-mail ainda sem confirmar, toque em "Criar conta" duas vezes, com mais de 1 minuto entre elas e uma senha diferente em cada; abra o segundo link | O botão leva a "Definir nova senha", e a primeira senha não entra mais |
| 6.5 | Você e Claude | Plataforma → criar a academia do piloto com o e-mail do mestre, copiar o link do convite na hora e mandar a ele; ele aceita. Perdeu o link ou errou o e-mail: "Gerar novo convite" na mesma tela | O mestre entra na academia dele. **O termo ainda não foi assinado?** O e-mail do mestre já é dado real: no dia, faça este passo e o 6.5b com uma academia de teste e outro e-mail seu. A academia dele nasce depois, com o termo assinado e o repositório privado |
| 6.5b | Você | Plataforma → Assinaturas → a academia → **Colocar em piloto**, com a data do fim. Academia nova nasce "Em teste", no plano de 50 alunos: sem este passo o mestre vê aviso de teste e de limite, e ela entra na fila de faturas | A situação aparece como "Piloto", com a data |
| 6.6 | Você e Claude | Numa academia de teste: cadastrar um aluno fictício, com foto, aprovar uma graduação, gerar o certificado em PDF, publicar o site, importar uma planilha pequena fictícia, convidar um responsável para o portal e baixar a exportação (a hora dos arquivos dentro do ZIP tem de ser a mesma do LEIAME, no horário de São Paulo). Abrir o endereço da foto do aluno como professor (aparece), como financeiro (página não encontrada) e numa janela sem login (não aparece). **Pelo celular, enviar o formulário do site de teste** | Tudo funciona. O contato do formulário aparece em Interessados: é o único lugar que usa a chave secreta (o 6.7 confere de novo, sem gravar) |
| 6.7 | Claude | `npm run cloud:smoke -- https://beltflow-wheat.vercel.app --site <slug-do-site-de-teste>` | "Produção conferida.", com "ok site <slug>: formulário assinado pelo servidor" e "ok o formulário do site chega ao banco". O script manda um envio fictício só, para um endereço que não existe: o banco recusa e nada é gravado. Se falhar com 503, procure `lead intake:` em Vercel → Logs (`docs/OPERATIONS.md`, seção 2) |
| 6.8 | Você | Plataforma → Ver assinatura da academia de teste → **Encerrar contrato**, com o motivo. Academia não se apaga nem se arquiva. Encerrar é definitivo: se quiser usar a mesma em outros testes, use **Suspender** | "Encerrada" em Assinaturas e "Suspensa" na lista da Plataforma, onde ela continua aparecendo. Fica fora da receita e de "Gerar faturas", e `/a/<slug>` responde 404 |

**Voltar atrás:** nada desta seção mexe em dado real.
- E-mail errado no 6.3: no SQL Editor, `delete from public.platform_admins where user_id = '<id que a conferência mostrou>';` e rodar de novo com o certo. A troca fica no histórico.
- Academia criada com o endereço errado: o endereço não muda. Encerre o contrato dela (6.8) e crie outra.
- Defeito achado aqui: não convide o mestre. Corrija, publique e repita a seção.

## 6b. Avisos no celular (Sprint 20b; pode ser em outro dia)
Sem este passo, os avisos ficam desligados e o resto do app funciona. **Faça só com as telas dos avisos já no `main`.**

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6b.1 | Você, no seu terminal | `node scripts/generate-vapid-keys.mjs`. Guarde os valores no cofre de senhas, e nunca num chat de IA. Em `VAPID_SUBJECT`, ponha o e-mail de contato da BeltFlow, com `mailto:` na frente | Cinco linhas na tela. Nada é gravado |
| 6b.2 | Você | Vercel → Environment Variables, só em **Production**: as cinco linhas. Para o e-mail de reserva, também `RESEND_API_KEY` (uma chave nova no Resend, só de envio) e `NOTICE_EMAIL_FROM` (só o endereço, ex.: `avisos@<domínio>`). `NOTICE_EMAIL_DAILY_LIMIT` é opcional: sem ela, 40 | A chave pública entra no app na publicação: **publique de novo** |
| 6b.3 | Você | SQL Editor do `beltflow-prod`: colar `supabase/production/07_notices.sql`, trocar as duas marcas (o endereço do app e o `NOTICE_DISPATCH_SECRET`) e rodar. **Não salve a consulta** | Os dois agendamentos, ativos, do `postgres` |
| 6b.4 | Você | Depois de 5 minutos, a consulta do fim do arquivo | `200`, com `status: ok` |
| 6b.5 | Você, com o seu celular e o de outra pessoa | Entre 9h e 19h30, numa academia de teste: instalar o aplicativo, permitir os avisos e mandar um recado para o aluno | O aviso chega em até 5 minutos com o nome da academia, sem o texto do recado, e o toque abre o recado. Repita num iPhone e num Android |
| 6b.6 | Você | Sair da conta no aplicativo e mandar outro recado | Não chega |

**Prévias:** com o `beltflow-dev`, use outro par de chaves e outro segredo. As prévias da Vercel pedem login, e por isso o Supabase não alcança a rota delas: lá, a prova é o ensaio local (`scripts/rehearsal/notices-e2e.mjs`).

**Voltar atrás:** `select cron.unschedule('beltflow-send-notices');` para tudo na hora.

## 6c. Saber do erro antes do mestre (Sprint 21a; no dia da subida)
| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6c.1 | Você | Vercel → Environment Variables, só em **Production**: `ALERT_EMAIL_TO` (quem recebe), `RESEND_API_KEY` e `NOTICE_EMAIL_FROM`, as mesmas da 6b. **Sem o domínio:** `NOTICE_EMAIL_FROM` = `onboarding@resend.dev` e `ALERT_EMAIL_TO` = o e-mail da conta do Resend, o único para quem ele manda sem domínio. Não ligue a 6b assim: o e-mail de reserva dos alunos não chegaria. Publique de novo | Sem uma das três, os e-mails ficam desligados |
| 6c.2 | Você | Numa academia de teste, escreva no **Fale com a BeltFlow** | O e-mail chega em até um minuto, com o endereço da academia e o link, sem o texto. Outra mensagem da mesma academia na mesma hora não manda outro |
| 6c.3 | Claude, com o seu "pode" | Ligar o vigia. O repositório público **já existe** desde 26/12/2026: https://github.com/beltflow-rj/beltflow-uptime, com o conteúdo de `ops/uptime` e o agendamento **desligado**, porque o app ainda não está no ar. No dia: conferir a `APP_URL` (trocar pelo domínio, se já estiver em uso) e **Enable workflow** | Em Actions, Vigia, **Run workflow** fica verde |
| 6c.4 | Você | No GitHub: Settings, Notifications, Actions: e-mail ligado, só para falhas | — |
| 6c.5 | Claude | Trocar a `APP_URL` por um endereço que não existe, rodar e destrocar | Fica vermelho, e o e-mail de falha chega |
| 6c.6 | Claude | Um erro de tela de verdade, numa **prévia** da Vercel com o endereço do banco trocado de propósito e as três variáveis | O e-mail chega. É o que o ensaio no computador não prova: a Vercel pode parar a função depois da resposta |
| 6c.7 | Você | Na agenda, a cada 50 dias: abrir Actions, Vigia, e ver se continua ligado | O GitHub desliga o agendamento depois de 60 dias sem mudança no repositório |

O mesmo erro manda no máximo dois e-mails por dia (um até o meio-dia e um depois), e o app inteiro, no máximo 20, para não gastar os 100 gratuitos. **Nem todo erro vira e-mail:** a lista completa está no registro da Vercel; procure por `[request-error]`, `[db]` e `Seção indisponível`.

## 6e. As faturas do mês e os e-mails de cobrança (Sprint 21c; só com o "pode" do fundador)
**Ligar é começar a cobrar.** Sem este passo, a equipe gera as faturas pelo botão, como hoje. Academia em piloto não recebe fatura nem e-mail.

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6e.1 | Você | SQL Editor do `beltflow-prod`: `select * from public.platform_next_invoice_run();`. Não grava nada | Toda academia aparece. **Gera:** o que sairia na próxima rodada, com valor e vencimento. **Fica de fora:** decida e gere pelo botão, se for para cobrar. **Não recebe:** aqui têm de estar as do piloto. Alguém no lugar errado? Resolva antes de seguir |
| 6e.2 | Você | SQL Editor do `beltflow-prod`: colar `supabase/production/08_invoices.sql` e rodar | O agendamento `beltflow-generate-invoices`, ativo, do `postgres` |
| 6e.3 | Você | No dia seguinte, depois das 5h: Plataforma → Assinaturas | "Geração automática das faturas" diz a hora da última rodada e quantas saíram: as mesmas da lista "Gera". Antes da primeira rodada, ela diz que está ligada e ainda não rodou |
| 6e.4 | Você | Os e-mails usam a chave, o remetente e o agendamento da 6b (`RESEND_API_KEY`, `NOTICE_EMAIL_FROM`, `NOTICE_DISPATCH_SECRET` e o `07_notices.sql`). **Se a 6b já está ligada, eles começam assim que o app novo for publicado.** Não quer para uma academia: Plataforma → a academia → **E-mails de cobrança** → **Desligar** | Entre 9h e 19h30, o dono recebe a fatura nova em até 5 minutos |

**Voltar atrás:** `select cron.unschedule('beltflow-generate-invoices');`. As faturas já geradas ficam; a que não devia sair, cancele na Plataforma: a rotina não gera de novo o mês cancelado.

## 7. Backup testado (D-10b-6)

**Num comando só:** com o Docker aberto e o Supabase local no ar (`npm run db:start`), rode **no seu terminal** `npm run cloud:weekly`. Ele abre o login de novo (use a conta da BeltFlow), copia o `beltflow-prod`, sai da conta, testa a cópia e anota. Tem de terminar com **"TUDO CERTO"** e **"Conta do Supabase: fechada."** Ele sai da conta e desliga a pasta: se ainda faltar um passo do dia que usa a nuvem, refaça o 2.0 e o 2.1. O resto está em `docs/OPERATIONS.md`, seção 1.

**À mão, como reserva,** se o comando não funcionar:

1. **No seu terminal**, rode `npm run cloud:backup`. Ele usa o login do CLI (2.0) e mostra "Projeto copiado: <ref>", que também fica no `meta.json` (`project_ref`): tem de ser o do `beltflow-prod`, que aparece no endereço dele no painel. Sem projeto ligado, ele para e diz o que rodar. A cópia fica em `beltflow-copias`, na sua pasta de usuário, fora do projeto e do OneDrive (decisão K4).
2. **Feche a porta:** `npx supabase unlink` e `npx supabase logout --yes`. Sem isso, qualquer programa do seu Windows continua com acesso ao banco. O passo seguinte não usa a nuvem.
3. **No seu terminal também**, com o Supabase local no ar (`npm run db:start`), rode o comando que o passo 1 mostrou no fim: `node scripts/verify-backup.mjs "$HOME\beltflow-copias\cloud-<data>"`. Ele remonta a cópia num banco descartável, confere e apaga esse banco sozinho, dando certo ou errado. O banco local não é tocado. O certo é terminar assim:
   - "Conferido em N s: N tabelas e N linhas iguais às da cópia.", com o mesmo total que a cópia mostrou;
   - "Os N vínculos entre tabelas também fecham.";
   - "Fora da conferência, porque é da plataforma: cron.job, cron.job_run_details…": são os agendamentos do 2.5, e é o esperado;
   - "O banco descartável foi apagado."

   **Claude não roda a conferência dos dados reais**: só lê esse resumo, que não traz dado de ninguém.
4. Anotar data, tempo e resultado, e apagar a cópia em até 30 dias, pelo PowerShell, porque o Explorador só a manda para a Lixeira: `Remove-Item -Recurse "$HOME\beltflow-copias\cloud-<data>"`.

**Voltar atrás:** a cópia só lê a nuvem, e a conferência não muda nada neste computador. Se ela não passar, `docs/OPERATIONS.md`, seção 1, diz o que fazer com cada mensagem; a produção continua como estava. **Não use o `restore-local`:** ele é para cópias de dados fictícios e recusa a da nuvem.

## 8. Proteção das branches (você, no GitHub)

> **Ligada em 23/12/2026** nas duas, também para o dono, sem exigir aprovação de outra pessoa. No dia, só conferir que continua ligada: com o repositório privado, ela depende do GitHub Pro. Falta o Dependabot.

Settings → Branches (ou Rules → Rulesets), para `main` e para `develop`:
- exigir pull request antes do merge;
- exigir os checks `Lint, typecheck, unit tests, build` e `Database (migrations + pgTAP RLS tests)` verdes;
- bloquear force-push e a exclusão da branch;
- Dependabot alerts ligado (Settings → Code security). O Secret scanning do GitHub não existe em repositório privado de conta pessoal: quem confere as chaves é o CI, a cada PR, no passo "Secret scan (all commits)", que fica dentro do check `Lint, typecheck, unit tests, build` (não há um terceiro check para exigir). Ele só avisa depois do push: antes de enviar uma branch, rode `node scripts/scan-secrets.mjs` (`docs/SECURITY.md`).

## 8b. Fechar o dia: apagar o arquivo da chave e fechar o login (você, no seu terminal)

É o último passo do dia, também se a subida parar no meio e continuar depois: enquanto o arquivo existe, qualquer programa do seu Windows consegue lê-lo. Os valores ficam na Vercel, que é quem usa.

1. No Bloco de Notas, feche a **aba** do arquivo, e não só a janela: ele reabre sozinho o que ficou aberto.
2. Apague e confira, no PowerShell. Pelo Explorador, o arquivo iria para a Lixeira, com a chave dentro. O `*` pega também uma cópia que o editor tenha deixado:

```
Remove-Item "$HOME\beltflow-copias\.env*"
Test-Path "$HOME\beltflow-copias\.env*"
```

3. Tem de aparecer **False**. Apareceu True, ou uma mensagem de erro: o arquivo pode continuar lá. Mostre a mensagem ao Claude, nunca o arquivo.
4. Feche o login do Supabase, no mesmo terminal. Se já fez isso na seção 7, pode repetir:

```
npx supabase unlink
npx supabase logout --yes
```

5. Tem de aparecer **You are now logged out** ou, se já estava fechado, **You were not logged in**. O `unlink` pode responder "Cannot find project ref": a pasta já estava desligada.

**Parou no meio?** Para continuar outro dia, refaça o 2.0 e o 2.1 e siga de onde parou. Se ainda não passou do 4.2, refaça antes a seção 1.

**Precisou do arquivo de novo**, por exemplo porque o projeto foi refeito: faça a seção 1 outra vez. As chaves estão no painel do Supabase, e os dois últimos valores se geram de novo. O valor que mudar, troque também na Vercel (4.2) e, com o app já no ar, publique de novo (Deployments → a publicação que está no ar → ⋮ → **Redeploy**, até aparecer **Ready**): a troca só vale a partir daí.

## 9. Só então: dados reais (D-10b-6)

Os dados reais entram só com o **termo do piloto assinado** e quando quatro coisas estiverem feitas: a seção 6 verde; a seção 7 feita e o dia fechado, com o **False** da seção 8b; o repositório privado; e a **exclusão a pedido do titular** ensaiada na academia de teste até o fim (`docs/OPERATIONS.md`, seção 8), inclusive apagar a foto em Storage e a conta em Authentication, porque os termos do portal prometem isso desde o primeiro dia. O dono importa a planilha da academia pela importação da 10a, revisando a prévia.

**No mesmo ensaio, antes de apagar o aluno de teste,** faça com ele o pedido de quem quer **ver** os próprios dados (`docs/OPERATIONS.md`, seção 8): tire a lista no painel, baixe o arquivo e abra no Excel. O painel da nuvem e o Excel são a parte que ainda não foi testada. Antes disso, cancele uma aula com o nome dele no motivo e reabra: é o que ensaia o passo 8 da exclusão.

## 10. Primeira semana

- **Todo dia:**
  - Painel do Supabase → Integrations → Cron: as 3 rodadas rodaram;
  - `select academy_id, last_refresh_error_at from public.alert_settings where last_refresh_error_at is not null;` volta vazio;
  - Vercel → Logs: erros 500 (o código do erro da 10a liga a tela ao log), linhas `[auth]`, que dizem por que alguém não entrou ou não recebeu e-mail, e a frase `lead intake:`, que quer dizer formulário do site sem gravar (`docs/OPERATIONS.md`, seção 2);
  - Supabase → Logs → Auth: e-mail recusado ou limite estourado, principalmente no dia em que os alunos forem convidados.
- **No fim da semana, e toda sexta do piloto:** `npm run cloud:weekly` (seção 7), que copia, sai da conta, confere, anota e oferece apagar, com um **sim**, a cópia que venceria antes da sexta seguinte; os limites do Auth; o uso dos planos.
- **Relatório** `docs/sprints/SPRINT_10B.md` (parte 2), a memória e a página de acompanhamento.

## 11. Publicar uma correção com a academia usando

Claude prepara a correção, diz qual dos quatro casos é o seu e mostra os checks verdes. Nada vai ao ar sem o seu "pode". Se der, escolha uma hora sem aula.

**Por que pedir à academia para recarregar a página.** O banco muda para todos na hora. O app leva alguns minutos, e até lá a versão antiga usa o banco novo. Depois da troca, a tela que já estava aberta continua sendo a antiga:
- se essa versão foi criada há menos de 7 dias, ela ainda atende quase tudo (4.2b);
- se tem mais, quem atende é a nova, e um formulário pode falhar até a pessoa recarregar. No piloto, já na primeira aula ela terá mais, se nada for publicado no meio: a subida é em 08/01, e a aula, em 18/01.

**Os comandos** são no seu terminal (começo desta página), **um de cada vez**. Nunca rode o que uma mensagem em inglês sugerir, como `--include-all` ou `migration repair`: mostre ao Claude.

### Caso 1: só a tela mudou
1. Claude confirma que **nada do banco vai junto**. Responda "pode": ele faz o merge, e a Vercel publica.
2. Quando ele disser que a versão nova entrou, peça à academia para **recarregar a página**: nessa hora, e não só no fim.
3. Recarregue a sua e teste a tela corrigida.

**Chame o Claude se** a tela continuar errada.

### Caso 2: o banco também mudou
A ordem é **cópia, banco, app**. Antes, Claude diz a **branch**, o **código** do último commit dela (como `a1b2c3d`) e **quantas migrations** ela traz.

1. **Abra a branch na sua pasta** (troque `<branch>` pelo nome):
   ```
   git fetch origin
   git switch --detach origin/<branch>
   ```
   Deve aparecer "HEAD is now at", com o código que Claude disse.
2. **Faça a cópia,** à mão, porque o `cloud:weekly` sairia da conta no fim, e o passo 3 precisa dela. Com a conta da BeltFlow:
   ```
   npx supabase login
   npx supabase link --project-ref <ref-do-beltflow-prod>
   npm run cloud:backup
   ```
   Deve aparecer "Projeto copiado:", com o ref do `beltflow-prod`. No fim, a tela manda fechar o acesso ao banco. **Ainda não:** o passo 3 precisa dele.
3. **Mude o banco.** Primeiro, só a lista:
   ```
   npx supabase db push --remote --dry-run
   ```
   Devem aparecer as migrations que Claude disse, **nem mais, nem menos**, do número menor para o maior. **Não aplique uma pulando as de antes:** a ordem do número é a ordem em que elas foram escritas e testadas. As da Sprint 19 (`20270101002200` a `20270101002600`) vêm antes da `20270101002700`, do aplicativo, que muda a função de apagar academia no texto que encontrar em vigor. Se a de número maior entrar primeiro, o CLI recusa as outras e sugere `--include-all`: não use, e chame o Claude. Bateu? Aplique e confira:
   ```
   npx supabase db push --remote
   npx supabase migration list --remote
   ```
   O primeiro pede a sua confirmação. Na tabela do segundo, toda linha tem o número nas duas colunas, "Local" e "Remote".
4. **Feche o acesso,** antes do app:
   ```
   npx supabase unlink
   npx supabase logout --yes
   ```
   Deve aparecer "You are now logged out".
5. **Mostre as duas listas ao Claude e diga "pode".** Daqui em diante é igual ao caso 1.

**Chame o Claude se** a lista não bater, se um lado da tabela estiver vazio ou se sair mensagem de erro. Antes, feche o acesso (passo 4).

### Caso 3: voltar atrás
A versão nova saiu com defeito, e a anterior servia. **O banco não volta junto:** primeiro, veja se a versão anterior funciona com ele.

1. Pergunte:
   ```
   git fetch origin
   npm run db:api-compat -- origin/main~1 origin/main
   ```
   Deve aparecer **uma frase só** (fora as linhas que começam com `>`): "Nada que quebre a versão no ar (origin/main~1, de …) com o banco de origin/main, de …". A segunda data é a da última publicação.
2. **Mostre a resposta ao Claude e espere o ok.** Há mudanças que este teste não vê.
3. Vercel → Deployments → a publicação anterior → ⋮ → **Instant Rollback**. A publicação automática fica desligada: quando o conserto sair, alguém precisa promovê-lo no painel (seção 5).
4. Peça à academia para **recarregar a página**. Quem abriu a versão com defeito fica nela até lá.

**Não volte, e chame o Claude, se** sair qualquer outra coisa, como "quebra", "Não barra, mas confira", "Aceito por escrito" ou "Aviso". O conserto sai pelo caso 1 ou 2.

### Caso 4: correção urgente, com o `develop` pela metade
O `develop` tem novidade que ainda não pode ir para a academia, e a correção não pode esperar.

1. Peça ao Claude uma **correção urgente**. Ela sai do `main` e volta para ele, sem levar nada do `develop`.
2. Siga o caso 1 ou o 2, o que Claude disser. A branch começa com `hotfix/`.
3. **Defeito grave,** que não pode esperar ninguém recarregar? Vercel → Deployments → a publicação corrigida → ⋮ → **Skew Protection Threshold** → Set. As versões antigas param de atender na hora.
4. **Ainda não acabou:** no mesmo dia, Claude leva a correção ao `develop`. Se ela mexeu no banco, ele pede o seu "pode" para o `beltflow-dev`.

**Cobre do Claude** o passo 4. Sem ele, o `develop` continua com o defeito, e a próxima publicação pode travar ou desfazer a correção do banco.

### Para o Claude: o que conferir

O caminho normal é PR para o `develop` e, dele, PR para o `main`.

**Antes de pedir o "pode", em todo PR para o `main`:**
1. **Qual é o caso?** `git fetch origin` e `git diff --name-status origin/main...origin/<branch> -- supabase/migrations/`. Só é o caso 1 se sair vazio: a correção pode ser só de tela, e o PR do `develop` levar junto a migration de outra entrega. Saiu lista: passe ao fundador a branch, o código e quantas são. Linha com `M` é erro: a produção já aplicou essa migration, e a mudança não chegaria lá.
2. **O resumo do CI.** Confira no código da versão no ar cada linha de "Não barra, mas confira" e, sempre, a lista "O que o teste não vê".
3. **No caso 2, as duas listas do passo 3, antes do merge:** a do `--dry-run` com todas, e a tabela com as duas colunas cheias. O PR tem de estar no mesmo código que o fundador aplicou. App que sobe sem o banco chama função que não existe.

**Depois do merge,** avise assim que a versão nova entrar e rode `npm run cloud:smoke -- https://beltflow-wheat.vercel.app`. O caso 2 deixa a pasta do fundador fora de qualquer branch ("detached HEAD"): antes de trabalhar nela, `git switch <branch>`.

**O teste que avisa.** `npm run db:api-compat` compara o `src/types/database.ts` do banco novo com o da versão no ar. No PR para o `develop`, só avisa, no resumo do CI; no PR para o `main`, **barra**. Ele existe porque o banco nem sempre só acrescenta: até 25/12/2026, 26 vezes uma função foi apagada e refeita, e cinco delas passaram a recusar a chamada antiga.

**O que o teste não vê:**
- regra que mudou dentro de uma função, `CHECK` novo, permissão retirada e texto que virou data ou código;
- o que vem dentro de um `jsonb`: campo que sumiu ou trocou de nome, como em `public_site`, `list_alerts` e `portal_invoices`;
- situação nova numa lista, que a tela antiga não sabe mostrar;
- tabela nova que liga duas que já eram ligadas: a tela antiga que lê as duas juntas pode falhar;
- **o que a tela antiga manda ao servidor novo,** que tem de aceitar o jeito antigo. A gravação da chamada (`…/marks`), o formulário do site, a exportação, as fotos e os PDFs vão sempre para a versão nova. Com a versão no ar há mais de 7 dias, os outros formulários também.

**O teste barrou?** Se nenhuma tela da versão no ar usa o que mudou, basta a exceção: o motivo, com a data, em `supabase/api-compat-exceptions.json`. Para saber: `git grep -n <nome> origin/main -- src`. De um vínculo, procure também a leitura que junta as duas tabelas, como `payments(`. Se usa, são duas publicações:
1. **Primeiro acrescente.** O banco aceita o jeito novo sem largar o antigo: um parâmetro com valor padrão, ou uma função **com outro nome** (com o mesmo nome, a API pode recusar as duas). O app vai junto, já no jeito novo.
2. **Sete dias depois, tire o velho,** em outra migration. O teste barra de novo, porque algo sumiu, e aí cabe a exceção, com a data.

**A exceção sai no primeiro PR depois da publicação,** mesmo que seja o de uma correção urgente. Enquanto ela sobra, o teste reprova todo PR: ela aceitaria sozinha a próxima mudança igual.

**Migration que falhou** não deixa nada pela metade, mas as anteriores ficam: conserte a que falhou, diga quantas faltam, e o fundador roda de novo. A que já foi aplicada não se desfaz à mão: o conserto é outra migration.

**Antes do ok para voltar atrás (caso 3),** leia as migrations da última publicação (`git diff origin/main~1 origin/main -- supabase/migrations/`) com a lista "O que o teste não vê" ao lado. Depois de voltar, a versão no ar não é mais o `main`: confira o PR do conserto também com `npm run db:api-compat -- origin/main~1`.

**Correção urgente (caso 4):**
1. A branch sai do `main` (`git fetch origin` e `git switch -c hotfix/<nome> origin/main`), e o PR vai direto para o `main`.
2. **Mexeu no banco? Vai com um teste pgTAP** que falha se a correção sumir. O `db:api-compat` não vê uma função que voltou ao texto antigo.
3. **O número da migration** fica entre o da última do `main` e o da primeira que só existe no `develop`: entre `20270101001900` e `20270215000100`, por exemplo, `20270101001950`. Com um número maior, o CLI depois recusa a do `develop` ("Found local migration files to be inserted before the last migration on remote database") e oferece o `--include-all`, que roda a antiga por cima da correção e pode desfazê-la, sem nenhum teste avisar. **Na produção, nunca:** troque o número da que ainda não chegou lá.
4. **No mesmo dia, a correção vai para o `develop`,** numa branch que sai dele e recebe `git merge origin/main`. Procure o nome da função nas migrations que só existem no `develop` (`git diff --name-only origin/main...origin/develop -- supabase/migrations/`). A que refaz a função roda depois e apaga a correção, sem conflito no Git: **ponha a correção dentro dela, no mesmo PR.**
5. **No `beltflow-dev`,** com o "pode" dele e do jeito de `docs/TEST_ENVIRONMENT.md` (passo 2), a do `develop` já entrou, e a correção só entra com o `--include-all`. Ali pode: só há dado fictício. Mas ela fica por cima da mais nova. Se uma pendente refaz a mesma função, rode de novo o trecho dela, no SQL Editor. Se essa pendente muda os parâmetros, sobraram duas versões, e a API recusa a chamada: apague as duas antes e rode também os `revoke` e os `grant` dela. Na dúvida, refaça esse banco.
6. **"Remote migration versions not found in local migrations directory":** a pasta está na branch errada, ou a correção urgente ainda não voltou para o `develop`. O CLI sugere o `migration repair`: **na produção, nunca.** No `beltflow-dev`, a mensagem aparece também quando uma pendente trocou de número, e só aí ele é o conserto: `npx supabase migration repair --status reverted <número antigo> --remote=<ref-do-beltflow-dev>` e, depois, `--status applied <número novo>`.

**Ensaiado em 25/12/2026,** neste computador: os casos 2 e 4 com o CLI 3.7.0, em bancos descartáveis, e o caso 3 com um repositório de mentira. **Na nuvem (login, cópia e logout) e na Vercel, ainda não.**

## 12. Passar para o `beltflow.com.br` (só com o domínio no seu nome)

**Quando:** até 22/01, antes dos convites aos alunos (`docs/PILOT_CALENDAR.md`). **Hora:** sem aula, porque a equipe sai e entra de novo. Uns 40 minutos, mais a espera do DNS, que pode levar horas. O app não sai do ar: o endereço antigo funciona o tempo todo e, no fim, leva ao novo, na mesma página.

**Antes de mandar convite:** cada convite guarda o endereço do dia em que foi criado. Os antigos continuam valendo, porque são levados ao novo.

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 12.1 | Você | registro.br → o domínio → DNS → usar o DNS do registro.br, que aceita os registros à mão | A zona abre para edição |
| 12.2 | Você | Vercel → Settings → Domains → adicionar `beltflow.com.br` e `www.beltflow.com.br` (este levando ao primeiro). Copiar para o registro.br os registros **que a Vercel mostrar**, e não os de um tutorial | "Valid Configuration" nos dois |
| 12.3 | Você | Resend → Domains → adicionar `mail.beltflow.com.br`, copiar os registros para o registro.br e deixar o rastreio de cliques desligado | "Verified". Até aqui, nada mudou para ninguém |
| 12.4 | Você | Supabase (`beltflow-prod`) → Authentication → URL Configuration: **acrescentar** `https://beltflow.com.br/auth/confirm**` às Redirect URLs, sem tirar a antiga | As duas na lista |
| 12.5 | Claude, com o seu "pode" | PR que troca `PRODUCTION_SITE_URL` (`scripts/lib/cloud-checks.mjs`) e os endereços dos documentos; depois, `develop` → `main` | Checks verdes. **Não mescle ainda** |
| 12.6 | Você | Vercel → Environment Variables, só **Production**: `NEXT_PUBLIC_SITE_URL` = `https://beltflow.com.br`, sem barra no fim | Só vale na próxima publicação |
| 12.7 | Claude, com o seu "pode" | Mesclar o PR do 12.5 no `main`. A publicação já sai com o endereço novo e liga sozinha o desvio do antigo (`src/lib/http/old-address.ts`) | `npm run cloud:smoke -- https://beltflow.com.br` verde; `https://beltflow-wheat.vercel.app/login` abre `https://beltflow.com.br/login` |
| 12.8 | Você, logo em seguida | Supabase → URL Configuration: **Site URL** = `https://beltflow.com.br`. SMTP: trocar o Gmail pelo Resend (3.4), com o remetente em `mail.beltflow.com.br` | "Esqueci minha senha" chega pelo domínio, e o link abre no endereço novo |
| 12.9 | Você | Apagar a **senha de app** do Gmail, na conta Google | Ela some da lista |
| 12.10 | Você | Vercel: `NOTICE_EMAIL_FROM` com o domínio e publicar de novo. **Se a 6b já estiver ligada:** no SQL Editor, rodar outra vez o `07_notices.sql` com o endereço novo | A consulta do fim do arquivo dá `200` |
| 12.11 | Claude | Trocar a `APP_URL` do vigia e rodar uma vez | Verde |
| 12.12 | A equipe da academia | Entrar no endereço novo. Quem instalou o aplicativo: **Sair** nele, apagar o ícone e instalar de novo. Quem ligou os avisos, liga outra vez | O aplicativo novo abre sem barra de endereço |
| 12.13 | Você e o mestre | Trocar onde o endereço antigo foi escrito: Instagram da academia, cartaz com QR code do site ou do aplicativo | Os antigos funcionam enquanto o projeto existir na Vercel |

**O que a pessoa sente:** precisa entrar de novo, e volta para as cores Claro, porque o navegador guarda isso por endereço. Nenhum dado muda.

**Voltar atrás:** devolver a `NEXT_PUBLIC_SITE_URL` e a Site URL antigas e publicar de novo. O desvio é temporário (307) de propósito, para o navegador não o guardar para sempre. O domínio novo continua funcionando.

**O que não foi testado:** o DNS, a Vercel e o Resend de verdade. No computador foi provado o desvio: a página, os parâmetros, e que as prévias não são desviadas (28/12/2026).

**Cuidado com subdomínios:** o app diz ao navegador para só abrir o domínio **e todos os subdomínios** com https, por dois anos. Se a loja ou outra coisa usar um deles, tem de ter https.
