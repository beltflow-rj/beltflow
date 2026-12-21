# Roteiro do dia da subida para a nuvem (Sprint 10b-2)

> Plano aprovado em `docs/sprints/SPRINT_10B_PLAN.md` (D-10b-1 a D-10b-7). Preparado na 10b-1 (21/12/2026).
>
> **Regras do dia:**
> - Só contas e projetos próprios da BeltFlow.
> - Chave nunca passa pelo chat: só vai para o arquivo `.env.cloud.local` da sua máquina (fora do Git) e para as variáveis da Vercel.
> - Cada publicação só acontece com o seu "pode".
> - Os nomes de menus dos painéis mudam com o tempo. Se um caminho daqui não bater, procure pelo nome da opção e anote a correção neste arquivo.

**Quem faz:** **Você** = o fundador. **Claude** = conduz, roda os scripts e confere.

## 0. Antes do dia (só você)

| # | Passo | Pronto quando |
|---|---|---|
| 0.1 | **Domínio de envio** (D-10b-2): registrar ou escolher o domínio que vai mandar os e-mails | O domínio é seu e você acessa o DNS dele |
| 0.2 | **Resend:** criar a conta da BeltFlow, adicionar o domínio e pôr no DNS os registros que ele pedir | O Resend mostra o domínio como verificado (pode levar horas ou dias) |
| 0.3 | **Supabase:** criar a organização da BeltFlow e dois projetos na região South America (São Paulo): `beltflow-prod` (plano pago, com backup diário) e `beltflow-dev` (gratuito). Guardar a senha do banco de cada um num gerenciador de senhas | Os dois projetos aparecem no painel |
| 0.4 | **GitHub:** tornar o repositório privado (D11). Para proteger branches num repositório privado de conta pessoal, conferir se o plano atual permite e, se precisar, assinar | O repositório aparece como "Private" |
| 0.5 | **Vercel:** conferir o plano (o Hobby não permite uso comercial) | O plano está certo |
| 0.6 | **Revisão jurídica** do `docs/legal/DATA_INVENTORY.md` e dos textos do portal | Ok do advogado, ou risco aceito por escrito |
| 0.7 | **Marcar o dia**, de preferência uma semana antes do piloto, com 3 a 4 horas livres | Data marcada |

## 1. Arquivo de variáveis da nuvem (você, na sua máquina)

1. Na raiz do repositório, criar `.env.cloud.local`. A regra `.env*` do `.gitignore` já deixa o arquivo fora do Git: confira com `git status`, que não pode mostrar esse arquivo.
2. Preencher, copiando do painel do Supabase (`beltflow-prod`, Project Settings → API Keys / Data API) e gerando o segredo do HMAC:

```
NEXT_PUBLIC_SITE_URL=https://beltflow-theta.vercel.app
NEXT_PUBLIC_SUPABASE_URL=https://<ref-do-beltflow-prod>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
LEAD_IP_HMAC_SECRET=<saída de: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
```

3. **Não** coloque `CSP_MODE` nem `LEAD_ALLOW_FIXED_IP` (o preflight recusa).

## 2. Banco de produção

| # | Quem | Passo | Conferência |
|---|---|---|---|
| 2.1 | Claude | `npx supabase link --project-ref <ref-do-beltflow-prod>` (pede a senha do banco: você digita no terminal) | "Finished supabase link" |
| 2.2 | Claude | `npm run cloud:preflight -- --env-file .env.cloud.local --skip-migrations` | Variáveis: todas "ok" |
| 2.3 | Claude, com o seu "pode" | `npx supabase db push --remote --dry-run` e, depois de ver a lista, `npx supabase db push --remote`. **Nunca** o `seed.sql` | As 44 migrations aplicadas (ou mais, se houver novas) |
| 2.4 | Claude | `npm run cloud:preflight -- --env-file .env.cloud.local` | Variáveis e migrations: "Pronto para publicar." |
| 2.5 | Você | Painel → Database → Extensions: confirmar que dá para ligar `pg_cron`. Depois, no SQL Editor, colar e rodar `supabase/production/01_schedules.sql` | A última consulta lista os 3 agendamentos ativos, do `postgres` |
| 2.6 | Você | Rodar o Security Advisor (painel → Advisors) | Copiar o resultado para o relatório. Esperado: só os avisos já conhecidos (`pg_net`) |

**Voltar atrás:** antes de entrar dado real, o projeto pode ser apagado e recriado. As migrations só criam, não apagam.

## 3. Autenticação (você, no painel; Claude confere)

| # | Onde (painel do `beltflow-prod`) | O que pôr |
|---|---|---|
| 3.1 | Authentication → URL Configuration | Site URL: `https://beltflow-theta.vercel.app`. Redirect URLs: `https://beltflow-theta.vercel.app/auth/confirm**` |
| 3.2 | Authentication → Sign In / Providers → Email | Confirmação de e-mail obrigatória; "secure email change" ligado; "secure password change" ligado; senha mínima 10, com letras e dígitos |
| 3.3 | Authentication → Sessions (ou JWT settings) | Prazo do token de acesso: **1800 segundos** (30 min, D-10b-3) |
| 3.4 | Authentication → Emails → SMTP Settings | Servidor do Resend, com o remetente no domínio verificado (ex.: `nao-responda@<domínio>`), nome "BeltFlow". A senha SMTP é a chave do Resend, colada só ali |
| 3.5 | Authentication → Emails → Templates | Para cada modelo, o assunto e o HTML de `supabase/templates/` (os assuntos estão em `supabase/config.jsonc`): Confirm signup = `confirmation.html`; Reset password = `recovery.html`; Change email = `email_change.html`; e o aviso de senha trocada = `password_changed.html`, se o painel oferecer avisos |
| 3.6 | Authentication → Rate Limits | Conferir os limites de envio de e-mail, login e cadastro; anotar no relatório |

## 4. Vercel (você; Claude confere)

| # | Passo |
|---|---|
| 4.1 | Project Settings → General: Framework Preset **Next.js**; Node.js **24**; região das funções **São Paulo (gru1)** |
| 4.2 | Project Settings → Environment Variables, ambiente **Production**: as cinco variáveis do `.env.cloud.local` (as do Supabase do `beltflow-prod`) |
| 4.3 | Ambiente **Preview**: as mesmas cinco, mas com as chaves do `beltflow-dev`, com `NEXT_PUBLIC_SITE_URL` da prévia e outro segredo do HMAC. **Preview nunca aponta para o banco de produção** |
| 4.4 | Conferir que a produção publica a branch `main` |
| 4.5 | Se ainda existir o projeto externo `vertion-stack/beltflow` ligado ao repositório, desligar a integração dele (é ele que deixa o check "Vercel" vermelho nos PRs) |

## 5. Levar o app ao `main` (Claude, com o seu "pode")

1. Abrir o PR `develop` → `main` com o texto de `docs/sprints/sprint-10/PR_MAIN.md` e esperar o CI verde.
2. Com o seu "pode", fazer o merge. A Vercel publica.
3. Logo depois, você aplica a proteção das branches (seção 8).

**Voltar atrás:** Vercel → Deployments → o deploy anterior → "Promote to Production" (ou "Instant Rollback"). O banco não volta junto, mas as migrations só acrescentam.

## 6. Conferência da produção

| # | Quem | Passo | Esperado |
|---|---|---|---|
| 6.1 | Claude | `npm run cloud:smoke -- https://beltflow-theta.vercel.app` | "Produção conferida." |
| 6.2 | Você | Criar a sua conta no app, pelo cadastro, com o seu e-mail | O e-mail em português chega pelo domínio da BeltFlow; o link confirma e entra |
| 6.3 | Você | No SQL Editor, rodar `supabase/production/02_first_super_admin.sql` com o seu e-mail no lugar indicado (não salvar o arquivo com ele) | A conferência lista o seu e-mail |
| 6.4 | Você | "Esqueci a senha" na tela de entrada | O e-mail chega e a senha nova funciona |
| 6.5 | Você e Claude | Plataforma → criar a academia do piloto; convidar o mestre como dono; ele aceita | O mestre entra na academia dele |
| 6.6 | Você e Claude | Numa academia de teste: cadastrar um aluno fictício, aprovar uma graduação, gerar o certificado em PDF, publicar o site e importar uma planilha pequena fictícia | Tudo funciona; o site responde |
| 6.7 | Claude | `npm run cloud:smoke -- https://beltflow-theta.vercel.app --site <slug-do-site-de-teste>` | Site 200 e sem cache |
| 6.8 | Você | Arquivar a academia de teste | Some da lista |

## 7. Backup testado (D-10b-6)

1. Você define a senha do banco só no terminal (`$env:SUPABASE_DB_PASSWORD = "<senha>"`). Eu rodo `npm run cloud:backup`.
2. Eu rodo `node scripts/restore-local.mjs "backups/cloud-<data>" --yes`, que confere as contagens.
3. Anotar data, tempo e resultado em `docs/OPERATIONS.md`. Depois: `Remove-Item Env:SUPABASE_DB_PASSWORD` e `npm run db:reset`.

## 8. Proteção das branches (você, no GitHub)

Settings → Branches (ou Rules → Rulesets), para `main` e para `develop`:
- exigir pull request antes do merge;
- exigir os checks `Lint, typecheck, unit tests, build` e `Database (migrations + pgTAP RLS tests)` verdes;
- bloquear force-push e a exclusão da branch;
- Dependabot alerts e Secret scanning ligados (Settings → Code security).

## 9. Só então: dados reais (D-10b-6)

Os dados reais entram só quando três coisas estiverem feitas: a seção 6 verde, a seção 7 feita e o repositório privado. O dono importa a planilha da academia pela importação da 10a, revisando a prévia.

## 10. Primeira semana

- **Todo dia:**
  - Painel do Supabase → Integrations → Cron: as 3 rodadas rodaram;
  - `select academy_id, last_refresh_error_at from public.alert_settings where last_refresh_error_at is not null;` volta vazio;
  - Vercel → Logs: erros 500 (o código do erro da 10a liga a tela ao log).
- **No fim da semana:** um `npm run cloud:backup` com restauração, anotado em `docs/OPERATIONS.md`; os limites do Auth; o uso dos planos.
- **Relatório** `docs/sprints/SPRINT_10B.md` (parte 2), a memória e a página de acompanhamento.
