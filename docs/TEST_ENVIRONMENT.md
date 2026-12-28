# App no ar para o fundador testar, antes do piloto

> Pedido do fundador em 23/12/2026: ficar com a Vercel e deixar o app no ar para ele ir testando, antes de comercializar. **Adiado por ele no mesmo dia** ("ainda nao vou subri nada na vercel"): primeiro o repositório muda de conta (`docs/GITHUB_TRANSFER.md`). Só começa com o "pode" dele.
> **No ar desde 24/12/2026:** passos 1 a 4 feitos, e o fundador entrou no app. Falta o passo 5.
> É a prévia que o `docs/CLOUD_RUNBOOK.md` já previa (4.3 e 4.3b), adiantada. A produção (`main`, `beltflow-prod`) continua para a semana antes do piloto.

## Como fica
| Parte | No teste | No piloto |
|---|---|---|
| App | Prévia da branch `develop`, na Vercel gratuita | `main`, na Vercel Pro |
| Banco | `beltflow-dev`, no Supabase gratuito | `beltflow-prod`, no Supabase Pro |
| Quem abre | Só quem entra com a conta da Vercel, ou pelo link de compartilhamento | O mestre, a equipe e os alunos |
| Dados | **Só fictícios** | Reais, com termo, BitLocker e cópia testada |
| E-mails | Não saem: as contas são criadas no painel do Supabase | Resend, com o domínio |

**Custo: nada. Não precisa do domínio nem do Resend.**

## Regras
1. **Nenhum dado de aluno de verdade**, nem o seu mestre usando com a turma. Entrou gente de verdade, é o piloto: vale o `CLOUD_RUNBOOK.md` inteiro.
2. **Não rodar o `supabase/seed.sql`:** a senha das contas dele está no repositório.
3. **Não vender por ele.** Os termos da Vercel (seção 4) dão o gratuito para uso "personal or non-commercial" e não dizem nada sobre produto ainda não vendido (conferido em 23/12/2026). Sem cliente nem cobrança, o risco parece baixo, mas ela pode desligar um projeto gratuito sem aviso. Por isso, nada que faça falta fica só ali.
4. Chaves e senhas nunca passam pelo chat.

## Passo a passo (cerca de 1 hora)

### 1. Supabase (você)
1. A conta já existe (24/12/2026). Confira que ela usa o e-mail da BeltFlow. A verificação em duas etapas já está ligada (dito pelo fundador, 24/12/2026).
2. **Feito em 24/12/2026:** projeto **`beltflow-dev`**, na organização **BeltFlow Teste** (Free). A organização **beltflow** fica vazia até o `beltflow-prod`, na semana da subida: assim o teste continua grátis quando ela virar Pro. Pedido: região **South America (São Paulo)**, **"Grant API access to new tables automatically" desligada**, sem ligar o GitHub (a ligação poderia aplicar mudanças no banco sem conferência). Região conferida na lista de projetos do CLI; o primeiro projeto nasceu em Oregon, porque o campo vem em "Americas", e foi apagado vazio e refeito.
3. Anote o **ref** do projeto: o código em `https://<ref>.supabase.co`. Ele não é segredo.

### 2. Banco: **feito em 24/12/2026**
As 63 primeiras migrations estão no `beltflow-dev`, aplicadas pelo Claude com o login que o fundador fez no terminal e a pedido dele ("vc faz tudo"). Conferido por consulta só de leitura: 55 tabelas, todas com RLS, nenhum acesso de tabela para quem não entrou, 3 pastas de arquivos, nenhum usuário, e o Security Advisor igual à lista esperada.

**Depois delas,** cada migration nova é aplicada antes do merge no `develop` (a `20270101001800` e a `20270101001900`, do Mural, entraram em 24/12/2026, a `20270101002000`, da velocidade, e a `20270101002100`, do convite de 30 dias, em 25/12/2026, e as de `20270101002200` a `20270101002900`, das Sprints 19 e 20, em 26/12/2026: são 75).

**A ordem.** As da Sprint 19 (`20270101002200` a `20270101002600`) entram antes da `20270101002700`, do aplicativo da academia. O `db push` já aplica pela ordem do número; o cuidado é não rodar de uma branch que tem a 2700 e ainda não tem as outras. Se isso acontecer, o CLI passa a recusar as de número menor ("Found local migration files to be inserted before the last migration on remote database"), e o banco de teste deixa de provar a ordem da produção. Por isso a Sprint 20a só vai ao `beltflow-dev` depois da 19 no `develop`.

**Para as próximas migrations.** Rede sem IPv6, como a do fundador: `db push --remote=<ref>` para com "IPv6 is not supported on your current network". O que funcionou, sem senha: copiar `config.jsonc`, `migrations/` e `templates/` para uma pasta temporária, `npx supabase link --workdir <pasta> --project-ref <ref>` e `db push --workdir <pasta> --remote=<ref> --skip-vault`, primeiro com `--dry-run`. A ligação fica só na cópia. Os passos originais:
1. `npx supabase login`, com a conta da BeltFlow, e `npx supabase projects list`: só pode aparecer o `beltflow-dev`. Apareceu projeto de outra empresa: `npx supabase logout --yes` e entre com a certa.
2. `npx supabase db push --remote=<ref> --dry-run`, conferimos a lista, e então `npx supabase db push --remote=<ref>`. **Sem `link`:** a pasta só se liga à produção.
3. `npx supabase logout --yes`. Sem o `--yes`, o CLI pergunta, e o Enter responde que não.

### 3. Contas (você, no painel do `beltflow-dev`)
1. **Authentication → Sign In / Providers:** desligue os cadastros novos (as contas de teste nascem no painel) e ponha senha mínima de 10, com letras e dígitos.
2. **Authentication → Users → Add user**, com a opção de confirmar o e-mail automaticamente: uma conta para você (Plataforma) e outra para o "mestre" do teste. O e-mail do mestre pode ser inventado, com final `.test`: nada é enviado.
3. **SQL Editor:** `supabase/production/02_first_super_admin.sql`, com o e-mail da sua conta nos dois lugares. Não salve o arquivo com ele.

### 4. Vercel (você)
1. No projeto da BeltFlow: Framework Preset **Next.js**, Node.js **24**, funções em **São Paulo (gru1)**.
2. **Environment Variables**, só no ambiente **Preview**, as seis do `CLOUD_RUNBOOK.md` (seção 1), com as chaves do `beltflow-dev` e segredos gerados para o teste. `NEXT_PUBLIC_SITE_URL` é o endereço fixo da prévia do `develop` (`https://<projeto>-git-develop-<conta>.vercel.app`), sem barra no fim.
3. Copie as seis também para `.env.preview.local` (fora do Git) e rode, sem mostrar o arquivo a ninguém: `npm run cloud:preflight -- --env-file .env.preview.local --preview <ref> --target local --skip-migrations`. Tem de sair "Variáveis certas. Falta conferir as migrations (passo 2.4).". O 2.4 é do roteiro da subida: aqui, elas já foram conferidas no passo 2.
4. **Deployment Protection** continua ligada (Vercel Authentication). É ela que deixa o teste fechado.
5. Publique de novo a última versão do `develop` (Deployments → Redeploy).
6. No Supabase, **Authentication → URL Configuration:** Site URL com o endereço da prévia, sem barra no fim, e nas Redirect URLs o mesmo endereço com `/auth/confirm**`. **Feito em 28/12/2026:** até ali estava `http://localhost:3000`, e o link de um e-mail abriria no lugar errado.

**O check "Vercel" nos PRs** é, desde 24/12/2026, do projeto da própria BeltFlow (conta nova). Falhou até as variáveis do passo 2 entrarem, porque sem elas o build para em `src/lib/env.ts` (reproduzido no computador), e **passa desde o PR #57**. Não impede o merge, mas vermelho quer dizer que a prévia não montou: ver o motivo antes de mesclar.

### 5. Primeiro uso
**Roteiro completo, com caixinhas para marcar:** `docs/TEST_SCRIPT.md`.
1. Abra o endereço da prévia, entre com a sua conta e crie a academia de teste na Plataforma, com o e-mail do "mestre". Copie o link do convite.
2. Numa janela anônima, abra o link, toque em **Já tenho conta**, entre como mestre, escreva o nome (a tela pede, porque conta criada no painel nasce sem ele) e aceite.
3. Crie as turmas **Adulto Noite** e **Infantil** e os planos **Adulto mensal** e **Infantil mensal**.
4. **Alunos → Importar planilha:** `docs/test-data/alunos-ficticios.csv`, com 11 alunos inventados. Dois avisos e um erro são de propósito: entram 10.
5. No celular, abra o mesmo endereço e entre com a conta da Vercel. É o melhor lugar para testar a chamada.

## O que não dá para testar assim
- Cadastro, confirmação e "Esqueci minha senha": dependem de e-mail. O envio de fábrica do Supabase só chega a quem é da organização, 2 por hora, e no gratuito não deixa trocar os modelos.
- Cópia de segurança da nuvem e os agendamentos da madrugada.

## Bom saber
- O Supabase gratuito **pausa depois de uma semana sem uso**. É só reativar no painel.
- Cada merge no `develop` atualiza a prévia sozinho. Se o merge trouxer migration, o passo 2 vem **antes**.
- No piloto, este ambiente continua existindo para testar novidades. Nada dele passa para a produção.

## O que já foi provado, e o que não
- **No computador, em 23/12/2026:** conta criada sem e-mail e sem nome, nome preenchido em Minha conta, convite aceito, e a planilha fictícia importada inteira (10 alunos, 10 com turma, 9 com plano; quem está trancado fica sem).
- **Na nuvem, em 24/12/2026:** o banco montado e conferido (passo 2) e o fundador dentro do app. **Falta:** terminar o passo 5. Os nomes dos menus podem variar.
