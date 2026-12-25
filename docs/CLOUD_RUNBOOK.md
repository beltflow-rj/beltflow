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
- o login, o `link`, o `db push`, o `cloud:preflight` da produção, o `cloud:backup` e a conferência da cópia rodam no **seu** terminal, e Claude só lê o resumo que você mostrar. Seu terminal é uma janela do PowerShell que você mesmo abriu na pasta do projeto, e não o painel de terminal do Claude, que ele consegue ler;
- **cada sessão termina com `npx supabase unlink` e `npx supabase logout --yes`**, também nos backups da semana. Sem o `--yes`, o CLI pergunta se você quer sair, e o Enter responde que não;
- nunca cole senha, chave nem dado de aluno no chat.

> **O ambiente de teste já existe, desde 24/12/2026:** `docs/TEST_ENVIRONMENT.md` adiantou o `beltflow-dev` e a prévia (4.3 e 4.3b). No dia, confira esses dois passos em vez de repetir, e lembre que lá as contas nascem no painel, com o cadastro desligado.

## 0. Antes do dia (só você)

| # | Passo | Pronto quando |
|---|---|---|
| 0.1 | **Domínio de envio** (D-10b-2): registrar ou escolher o domínio que vai mandar os e-mails | O domínio é seu e você acessa o DNS dele |
| 0.2 | **Resend:** criar a conta da BeltFlow, adicionar o domínio (de preferência um subdomínio só para envio, como o Resend recomenda) e pôr no DNS os registros que ele pedir. **Plano:** o gratuito manda no máximo 100 e-mails por dia e 3.000 por mês. Na semana dos convites do portal, uma turma de 100 alunos passa disso numa noite: assine o Pro nesse mês (US$ 20, sem limite por dia) ou convide em lotes de menos de 100 por dia. Deixe o **rastreio de cliques desligado**, como vem de fábrica: ligado, ele troca os links, e o token passaria por outro endereço | O Resend mostra o domínio como verificado (pode levar horas ou dias) |
| 0.3 | **Supabase:** passar a organização **beltflow** para o plano **Pro** e criar nela o projeto `beltflow-prod` (backup diário), na região South America (São Paulo), com a opção **"Automatically expose new tables" desligada**. Guardar a senha do banco num gerenciador de senhas. A outra organização, **BeltFlow Teste**, já existe com o `beltflow-dev` e continua gratuita: são duas porque o plano é da organização, e não dá para misturar pago e gratuito na mesma | O `beltflow-prod` aparece na organização beltflow, no plano Pro |
| 0.4 | **GitHub, nesta ordem:** assinar o Pro, pôr o teto de gasto (`docs/FOUNDER_CHECKLIST.md`, item 8c) e só então tornar o repositório privado (D11): sem o Pro, o `main` e o `develop` ficam sem proteção. Logo em seguida, avisar o Claude, que confere os testes | O repositório aparece como "Private", e o Claude conferiu os testes |
| 0.5 | **Vercel:** conferir o plano. Os termos da Vercel (seção 4, "Hobby Plan") só permitem o gratuito para uso pessoal ou não comercial; o Pro custa US$ 20 por mês por pessoa que publica | O plano está certo |
| 0.6 | **Revisão jurídica:** a mensagem pronta e os anexos em Word estão em `docs/legal/lawyer/`. Eles levam ao advogado o inventário (`docs/legal/DATA_INVENTORY.md`), o rascunho do termo do piloto (`docs/legal/PILOT_TERMS_DRAFT.md`), os termos e a política do portal (`src/components/portal/terms.ts`), a ciência que a academia confirma no cadastro (`src/lib/students/domain.ts`), o aviso do formulário do site (`src/components/site/legal.ts`) e a pergunta sobre os termos para a equipe da academia, que hoje não existem | Ok do advogado, ou risco aceito por escrito, texto por texto |
| 0.7 | **Marcar o dia**, de preferência uma semana antes do piloto, com 3 a 4 horas livres | Data marcada |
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
| 2.2 | Você, no seu terminal | `npm run cloud:preflight -- --env-file "$HOME\beltflow-copias\.env.cloud.local" --skip-migrations` | Variáveis: todas "ok". Se ele recusar o lugar do arquivo, faça o que ele mostrar na tela |
| 2.3 | Você, no seu terminal, com Claude conferindo a saída | `npx supabase db push --remote --dry-run` e, depois de vermos a lista juntos, `npx supabase db push --remote` (o CLI só pede a confirmação, sim ou não). **Nunca** o `seed.sql` | Todas as migrations aplicadas: o total é o número de arquivos em `supabase/migrations/` |
| 2.4 | Você, no seu terminal | `npm run cloud:preflight -- --env-file "$HOME\beltflow-copias\.env.cloud.local"` | "Pronto para publicar.": variáveis do projeto ligado, URL de produção e todas as migrations no banco |
| 2.5 | Você | Painel → Database → Extensions: confirmar que dá para ligar `pg_cron`. Depois, no SQL Editor, colar e rodar `supabase/production/01_schedules.sql` | A última consulta lista os 3 agendamentos ativos, do `postgres` |
| 2.6 | Você, no seu terminal; Claude compara | `npx supabase db advisors --remote --type security --level info -o json > advisor.json`. Depois, Claude roda `node scripts/security-advisor.mjs --compare advisor.json`, e o arquivo pode ser apagado (só tem nomes de tabelas e funções) | "O painel mostra só o que se espera." A lista está em `docs/SECURITY_ADVISOR.md`: uma função aberta a quem não entrou (`public_site`), as abertas a quem entrou (são as portas do app: cada uma confere o papel por dentro) e as tabelas com RLS e sem policy (fechadas de propósito). Saiu "FORA DA LISTA": parar. O painel (Advisors) mostra o mesmo, com mais de cem linhas. Os avisos de autenticação são conferidos depois da seção 3 |

**Voltar atrás:** antes de entrar dado real, o projeto pode ser apagado e recriado. O projeto novo tem outro endereço e outras chaves, então refaça, nesta ordem: 2.1 a 2.6, a seção 3 inteira, as variáveis da Vercel (4.2) e uma publicação nova, porque o endereço do Supabase entra no app na hora do build. Com dado real dentro, o caminho é outro: seção 11, caso 3.

## 3. Autenticação (você, no painel; Claude confere)

| # | Onde (painel do `beltflow-prod`) | O que pôr |
|---|---|---|
| 3.1 | Authentication → URL Configuration | Site URL: `https://beltflow-wheat.vercel.app`, **sem barra no fim** e igual à `NEXT_PUBLIC_SITE_URL`: os três e-mails montam o link com ela, e com outro endereço a pessoa perde o convite no caminho. Redirect URLs: `https://beltflow-wheat.vercel.app/auth/confirm**` |
| 3.2 | Authentication → Sign In / Providers → Email | Confirmação de e-mail obrigatória; "secure email change" ligado; "secure password change" ligado; senha mínima 10, com letras e dígitos; validade do link de e-mail (email OTP expiration) em **3600 segundos**, a 1 hora que os guias dizem; proteção contra senhas vazadas (leaked password protection) **ligada**, que é do plano Pro. O login por telefone fica desligado, mas "Confirm phone" fica **ligado**: sem ele, o Supabase responde "já cadastrado" a quem consultar a API com o e-mail de outra pessoa. Se houver a opção que exige a **senha atual** para trocar a senha (require current password), ela fica **desligada**: o app não pede a senha atual, e com ela ligada trocar a senha em Minha conta falha |
| 3.3 | Authentication → Sessions (ou JWT settings) | Prazo do token de acesso: **1800 segundos** (30 min, D-10b-3) |
| 3.4 | Authentication → Emails → SMTP Settings | Servidor `smtp.resend.com`, porta `465`, usuário `resend`; a senha é a chave do Resend, colada só ali. Remetente no domínio verificado (ex.: `nao-responda@<domínio>`), nome "BeltFlow". O intervalo mínimo entre dois e-mails para a mesma pessoa fica em **60 segundos**, e nunca abaixo de 10: o app reconhece o cadastro repetido por um intervalo maior que 10 s |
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
- O banco não volta junto, e a versão anterior só funciona com ele se o teste `db:api-compat` tiver passado sem exceção (seção 11, caso 3).

## 6. Conferência da produção

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6.1 | Claude | `npm run cloud:smoke -- https://beltflow-wheat.vercel.app` | "Produção conferida.", com o aviso de que o formulário do site não foi conferido (é o 6.7) |
| 6.2 | Você | Criar a sua conta no app, pelo cadastro, com o seu e-mail. **Abra o link do e-mail em OUTRO aparelho** (cadastro no computador, link no celular) | O e-mail em português chega pelo domínio da BeltFlow. O link abre uma página do app com um botão; é o toque no botão que confirma, nos dois aparelhos |
| 6.3 | Você | No SQL Editor, rodar `supabase/production/02_first_super_admin.sql` com o seu e-mail nos dois lugares indicados (não salvar o arquivo com ele) | A conferência lista o seu e-mail e o id; confira que é a sua conta antes de seguir |
| 6.4 | Você | "Esqueci minha senha" na tela de entrada; abra o link no celular. Repita a partir de um convite aberto sem sessão | O e-mail chega e a senha nova funciona, também abrindo em outro aparelho (mesma observação do 6.2). Vindo do convite, "Voltar ao convite" leva de volta a ele |
| 6.4b | Você | Com um e-mail ainda sem confirmar, toque em "Criar conta" duas vezes, com mais de 1 minuto entre elas e uma senha diferente em cada; abra o segundo link | O botão leva a "Definir nova senha", e a primeira senha não entra mais |
| 6.5 | Você e Claude | Plataforma → criar a academia do piloto com o e-mail do mestre, copiar o link do convite na hora e mandar a ele; ele aceita. Perdeu o link ou errou o e-mail: "Gerar novo convite" na mesma tela | O mestre entra na academia dele |
| 6.5b | Você | Plataforma → Assinaturas → a academia → **Colocar em piloto**, com a data do fim. Academia nova nasce "Em teste", no plano de 50 alunos: sem este passo o mestre vê aviso de teste e de limite, e ela entra na fila de faturas | A situação aparece como "Piloto", com a data |
| 6.6 | Você e Claude | Numa academia de teste: cadastrar um aluno fictício, com foto, aprovar uma graduação, gerar o certificado em PDF, publicar o site, importar uma planilha pequena fictícia, convidar um responsável para o portal e baixar a exportação (a hora dos arquivos dentro do ZIP tem de ser a mesma do LEIAME, no horário de São Paulo). Abrir o endereço da foto do aluno como professor (aparece), como financeiro (página não encontrada) e numa janela sem login (não aparece). **Pelo celular, enviar o formulário do site de teste** | Tudo funciona. O contato do formulário aparece em Interessados: é o único lugar que usa a chave secreta (o 6.7 confere de novo, sem gravar) |
| 6.7 | Claude | `npm run cloud:smoke -- https://beltflow-wheat.vercel.app --site <slug-do-site-de-teste>` | "Produção conferida.", com "ok site <slug>: formulário assinado pelo servidor" e "ok o formulário do site chega ao banco". O script manda um envio fictício só, para um endereço que não existe: o banco recusa e nada é gravado. Se falhar com 503, procure `lead intake:` em Vercel → Logs (`docs/OPERATIONS.md`, seção 2) |
| 6.8 | Você | Plataforma → Ver assinatura da academia de teste → **Encerrar contrato**, com o motivo. Academia não se apaga nem se arquiva. Encerrar é definitivo: se quiser usar a mesma em outros testes, use **Suspender** | "Encerrada" em Assinaturas e "Suspensa" na lista da Plataforma, onde ela continua aparecendo. Fica fora da receita e de "Gerar faturas", e `/a/<slug>` responde 404 |

**Voltar atrás:** nada desta seção mexe em dado real.
- E-mail errado no 6.3: no SQL Editor, `delete from public.platform_admins where user_id = '<id que a conferência mostrou>';` e rodar de novo com o certo. A troca fica no histórico.
- Academia criada com o endereço errado: o endereço não muda. Encerre o contrato dela (6.8) e crie outra.
- Defeito achado aqui: não convide o mestre. Corrija, publique e repita a seção.

## 7. Backup testado (D-10b-6)

1. **No seu terminal**, rode `npm run cloud:backup`. Ele usa o login do CLI (2.0) e mostra "Projeto copiado: <ref>", que também fica no `meta.json` (`project_ref`): tem de ser o do `beltflow-prod`, que aparece no endereço dele no painel. Sem projeto ligado, ele para e diz o que rodar. A cópia fica em `beltflow-copias`, na sua pasta de usuário, fora do projeto e do OneDrive (decisão K4).
2. **Feche a porta:** `npx supabase unlink` e `npx supabase logout --yes`. Sem isso, qualquer programa do seu Windows continua com acesso ao banco. O passo seguinte não usa a nuvem.
3. **No seu terminal também**, com o Supabase local no ar (`npm run db:start`), rode o comando que o passo 1 mostrou no fim: `node scripts/verify-backup.mjs "$HOME\beltflow-copias\cloud-<data>"`. Ele remonta a cópia num banco descartável, confere e apaga esse banco sozinho, dando certo ou errado. O banco local não é tocado. O certo é terminar assim:
   - "Conferido em N s: N tabelas e N linhas iguais às da cópia.", com o mesmo total que a cópia mostrou;
   - "Os N vínculos entre tabelas também fecham.";
   - "Fora da conferência, porque é da plataforma: cron.job, cron.job_run_details…": são os agendamentos do 2.5, e é o esperado;
   - "O banco descartável foi apagado."

   **Claude não roda a conferência dos dados reais**: só lê esse resumo, que não traz dado de ninguém.
4. Anotar data, tempo e resultado em `docs/OPERATIONS.md`, e apagar a cópia em até 30 dias, pelo PowerShell, porque o Explorador só a manda para a Lixeira: `Remove-Item -Recurse "$HOME\beltflow-copias\cloud-<data>"`.

**Voltar atrás:** a cópia só lê a nuvem, e a conferência não muda nada neste computador. Se ela não passar, `docs/OPERATIONS.md`, seção 1, diz o que fazer com cada mensagem; a produção continua como estava. **Não use o `restore-local`:** ele é para cópias de dados fictícios e recusa a da nuvem.

## 8. Proteção das branches (você, no GitHub)

> **Ligada em 23/12/2026** nas duas, também para o dono, sem exigir aprovação de outra pessoa. No dia, só conferir que continua ligada: com o repositório privado, ela depende do GitHub Pro. Falta o Dependabot.

Settings → Branches (ou Rules → Rulesets), para `main` e para `develop`:
- exigir pull request antes do merge;
- exigir os checks `Lint, typecheck, unit tests, build` e `Database (migrations + pgTAP RLS tests)` verdes;
- bloquear force-push e a exclusão da branch;
- Dependabot alerts ligado (Settings → Code security). O Secret scanning do GitHub não existe em repositório privado de conta pessoal: quem confere as chaves é o CI, a cada PR, no passo "Secret scan (all commits)", que fica dentro do check `Lint, typecheck, unit tests, build` (não há um terceiro check para exigir). Ele só avisa depois do push: antes de enviar uma branch, rode `node scripts/scan-secrets.mjs` (`docs/SECURITY.md`).

## 8b. Fechar o dia: apagar o arquivo da chave (você, no seu terminal)

É o último passo do dia, também se a subida parar no meio e continuar depois: enquanto o arquivo existe, qualquer programa do seu Windows consegue lê-lo. Os valores ficam na Vercel, que é quem usa.

1. No Bloco de Notas, feche a **aba** do arquivo, e não só a janela: ele reabre sozinho o que ficou aberto.
2. Apague e confira, no PowerShell. Pelo Explorador, o arquivo iria para a Lixeira, com a chave dentro. O `*` pega também uma cópia que o editor tenha deixado:

```
Remove-Item "$HOME\beltflow-copias\.env*"
Test-Path "$HOME\beltflow-copias\.env*"
```

3. Tem de aparecer **False**. Apareceu True, ou uma mensagem de erro: o arquivo pode continuar lá. Mostre a mensagem ao Claude, nunca o arquivo.

**Precisou dele de novo**, por exemplo porque o projeto foi refeito: faça a seção 1 outra vez. As chaves estão no painel do Supabase, e os dois últimos valores se geram de novo. O valor que mudar, troque também na Vercel (4.2).

## 9. Só então: dados reais (D-10b-6)

Os dados reais entram só quando quatro coisas estiverem feitas: a seção 6 verde, a seção 7 feita, o repositório privado e a **exclusão a pedido do titular** ensaiada na academia de teste até o fim (`docs/OPERATIONS.md`, seção 8), inclusive apagar a foto em Storage e a conta em Authentication, porque os termos do portal prometem isso desde o primeiro dia. O dono importa a planilha da academia pela importação da 10a, revisando a prévia.

## 10. Primeira semana

- **Todo dia:**
  - Painel do Supabase → Integrations → Cron: as 3 rodadas rodaram;
  - `select academy_id, last_refresh_error_at from public.alert_settings where last_refresh_error_at is not null;` volta vazio;
  - Vercel → Logs: erros 500 (o código do erro da 10a liga a tela ao log), linhas `[auth]`, que dizem por que alguém não entrou ou não recebeu e-mail, e a frase `lead intake:`, que quer dizer formulário do site sem gravar (`docs/OPERATIONS.md`, seção 2);
  - Supabase → Logs → Auth: e-mail recusado ou limite estourado, principalmente no dia em que os alunos forem convidados.
- **No fim da semana:** login do CLI, `link`, um `npm run cloud:backup`, `unlink` com `logout --yes` e a conferência da cópia (seção 7), anotada em `docs/OPERATIONS.md`; os limites do Auth; o uso dos planos.
- **Relatório** `docs/sprints/SPRINT_10B.md` (parte 2), a memória e a página de acompanhamento.

## 11. Publicar uma correção com a academia usando

O banco muda para todos na hora. O app, não: a Vercel leva alguns minutos, e quem já estava com o BeltFlow aberto fica na versão antiga até recarregar a página, por até 7 dias (4.2b). Nesse tempo, **a versão antiga usa o banco novo**. E o banco nem sempre só acrescenta: até 25/12/2026, 26 vezes uma função foi apagada e refeita, e cinco delas passaram a recusar a chamada antiga.

**O teste que avisa:** `npm run db:api-compat` compara o banco novo com a versão no ar. No PR para o `develop`, só avisa, no resumo do CI. No PR para o `main`, **barra**.

**Sempre:** o seu "pode", os checks verdes e, se der, uma hora sem aula. No fim, Claude roda `npm run cloud:smoke -- https://beltflow-wheat.vercel.app`, você testa a tela corrigida e pede à academia para **recarregar a página**.

### Caso 1: só a tela mudou
Nenhum arquivo novo em `supabase/migrations/`. PR para o `develop`, PR do `develop` para o `main` e merge. A Vercel publica.

### Caso 2: o banco também mudou
**Cópia, banco, app, conferência**, nesta ordem. Os comandos são no seu terminal.
1. **Cópia,** com o PR para o `main` verde e ainda sem merge: `npx supabase login`, `npx supabase link --project-ref <ref-do-beltflow-prod>` e `npm run cloud:backup` (seção 7).
2. **Banco,** com a pasta na branch do PR: `npx supabase db push --remote --dry-run`. A lista só pode trazer as migrations do PR. Depois, o mesmo sem `--dry-run`. Se uma falhar, ela não deixa nada pela metade, mas as anteriores ficam: conserte e rode de novo.
3. **App:** Claude faz o merge.
4. **Conferência.** Depois, `npx supabase unlink` e `npx supabase logout --yes`.

**O teste barrou?** Se nenhuma tela da versão no ar usa o que mudou, basta a exceção: Claude escreve o motivo em `supabase/api-compat-exceptions.json`. Se usa, são duas publicações:
1. **Primeiro acrescente.** O banco aceita o jeito novo sem largar o antigo: um parâmetro com valor padrão, ou uma função **com outro nome** (com o mesmo nome, a API pode recusar as duas). O app vai junto, já no jeito novo.
2. **Sete dias depois, tire o velho,** em outra migration. O teste barra de novo, porque algo sumiu, e aí cabe a exceção, com a data.

### Caso 3: voltar atrás
1. **O banco não volta.** A versão anterior funciona com ele se o PR passou no teste **sem exceção**. Na dúvida: `npm run db:api-compat -- origin/main~1 origin/main`. Quebra? Não volte: conserte, pelo caso 1 ou 2.
2. Vercel → Deployments → **Instant Rollback**, com o cuidado da seção 5: a publicação automática fica desligada.
3. Quem abriu a versão com defeito fica nela até recarregar: avise a academia.
4. Migration aplicada não se desfaz à mão: o conserto é outra migration.

### Caso 4: correção urgente, com o `develop` pela metade
1. A branch sai do `main` (`git fetch origin` e `git switch -c hotfix/<nome> origin/main`), e o PR vai direto para o `main`. Daí em diante, caso 1 ou 2.
2. **No mesmo dia, PR do `main` para o `develop`.** Sem ele, a próxima publicação desfaz a correção.
3. **Tem migration? O número dela** fica entre o da última da produção e o da primeira que só existe no `develop`: entre `20270101001900` e `20270215000100`, por exemplo, `20270101001950`. O CLI recusa migration mais antiga que a última aplicada ("Found local migration files to be inserted before the last migration on remote database") e oferece `--include-all`, que roda a antiga por cima da correção e pode desfazê-la, sem nenhum teste avisar. **Na produção, nunca:** troque o número da que ainda não chegou lá. No `beltflow-dev`, onde a do `develop` já entrou, pode: lá só há dado fictício.
4. Se o CLI disser "Remote migration versions not found in local migrations directory", a pasta está na branch errada. **Não rode o `migration repair`** que ele sugere.
5. **Defeito grave,** que não pode esperar ninguém recarregar: Vercel → Deployments → a publicação corrigida → ⋮ → **Skew Protection Threshold** → Set. As versões antigas param de atender na hora.

**O que o teste não vê, e Claude confere:**
- regra que mudou dentro de uma função, permissão retirada e texto que virou data ou código;
- situação nova numa lista, que a tela antiga não sabe mostrar;
- tabela nova que liga duas que já eram ligadas: a tela antiga que lê as duas juntas pode falhar;
- a gravação da chamada (`…/marks`): vai sempre para a versão nova, mesmo saindo da tela antiga, e tem de aceitar os dois formatos.
