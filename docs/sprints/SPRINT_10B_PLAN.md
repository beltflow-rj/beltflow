# Sprint 10b — Subir para a nuvem (plano para aprovação)

> **Status:** **aprovado pelo fundador em 21/12/2026 com todas as recomendações** ("Aprovo com todas": D-10b-1 a D-10b-7). A 10b-1 está em andamento na `feature/sprint-10b-cloud-prep`; a 10b-2 fica para o dia marcado.
>
> **O que mudou desde a aprovação (22/12/2026, revisão antes do piloto):** no Supabase o plano é da organização, então são duas organizações; o CLI não pede a senha do banco; na Vercel, "voltar atrás" é o Instant Rollback, que desliga a publicação automática; a versão do Node vem do `package.json`. **Em 25/12/2026:** as migrations também apagam e refazem funções, então voltar o app nem sempre basta (seção 11 do roteiro); e a chave de produção fica fora da pasta do projeto, nunca no `.env.local`, e só você roda o que a lê (decisão K5). Vale sempre o `docs/CLOUD_RUNBOOK.md`.
>
> **Base:** a 10b já estava prevista no plano aprovado da Sprint 10 (`docs/sprints/SPRINT_10_PLAN.md`, D-S10-0): uma semana antes do piloto, com você. Este plano detalha o que preparo antes da data e o que acontece no dia.
>
> **Regra que vale o plano inteiro:** nada é criado, configurado ou publicado na nuvem sem você. Uso só contas e projetos próprios da BeltFlow. Chave nunca passa pelo chat: só vai para o `.env.local` da sua máquina e para as variáveis da Vercel.

## 1. Onde estamos

- O app inteiro (Sprints 01 a 10a e 10c) está no `develop`, verificado no Supabase local.
- A Vercel da BeltFlow existe (https://beltflow-theta.vercel.app/) e publica o `main`, que ainda só tem o kit de planejamento.
- O Supabase da BeltFlow na nuvem ainda não existe.
- `docs/DEPLOYMENT.md` lista os passos soltos (GitHub, Supabase, Vercel e os itens 9 a 13 das sprints). Falta transformar isso num roteiro de um dia, com scripts que conferem cada passo.

## 2. Divisão

- **10b-1, preparação (agora, só no repositório, sem nuvem):** eu faço e você aprova pelo PR.
- **10b-2, o dia da subida (com a data do piloto marcada):** você cria as contas e cola as chaves; eu conduzo o roteiro, rodo as conferências e só publico com a sua autorização em cada passo.

## 3. 10b-1: o que preparo agora

| # | Entrega | Por quê |
|---|---|---|
| P1 | **E-mails do Auth em português**: confirmação de cadastro, redefinição de senha, troca de e-mail e aviso de senha trocada, com a marca, em `supabase/templates/`, ligados no `supabase/config.jsonc` para o local já usar | Hoje os e-mails do Supabase saem no modelo padrão, em inglês. O mestre e os alunos vão receber esses e-mails no primeiro dia. Os links continuam indo para `/auth/confirm`, como hoje, e o E2E confere que funcionam |
| P2 | **SQL de produção revisado** em `supabase/production/`: os agendamentos do `pg_cron` (anonimização dos interessados em 180 dias, limpeza da quarentena, rodada das Ações de madrugada, limpeza dos avisos de 13 meses) e o modelo do primeiro Super Admin. Um teste confere que cada função agendada existe e que o `postgres` pode executá-la | Hoje esses passos estão espalhados no `DEPLOYMENT.md`, nos itens 10 e 11. Juntos, testados no local, viram um arquivo só para rodar no dia |
| P3 | **`scripts/cloud-preflight.mjs`**: antes de publicar, confere sem nunca imprimir valores: as variáveis obrigatórias existem e têm o formato certo; `CSP_MODE` e `LEAD_ALLOW_FIXED_IP` não existem; a lista de migrations do projeto remoto bate com a do repositório (`supabase migration list`) | Pega o erro antes de os usuários verem. Também fecha o achado da revisão da 10c: migrations sempre antes do app |
| P4 | **`scripts/smoke-cloud.mjs`**: depois de publicar, confere a URL de verdade só com leitura: o login abre, o cabeçalho `Content-Security-Policy` tem `nonce` e não é `-Report-Only`, o `/a/<slug>` responde, os cabeçalhos de segurança estão lá e nada responde com erro 500 | A prova de que a produção está como o local |
| P5 | **Backup da nuvem**: `scripts/backup-local.mjs` e `restore-local.mjs` passam a aceitar o endereço do banco por variável de ambiente (nunca por argumento nem no log), e o roteiro de restaurar num projeto de teste fica em `docs/OPERATIONS.md` | O plano aprovado pede uma restauração de verdade na nuvem antes do piloto |
| P6 | **`docs/CLOUD_RUNBOOK.md`**: o roteiro do dia, passo a passo, com quem faz cada passo (você ou eu), o que conferir depois e como voltar atrás em cada etapa. Também o que fazer na primeira semana: olhar a rodada da madrugada, os logs, os limites do Auth e o backup | Um dia só, sem improviso |
| P7 | **PR `develop` → `main` preparado** (só aberto no dia, com a sua autorização), mais o texto da proteção de branches para você aplicar no GitHub | O `main` é o que a Vercel publica |

**Fora da 10b-1:** criar qualquer conta, projeto ou chave; mexer na Vercel; push no `main`; deploy.

**Critérios de aceite da 10b-1:**
- [ ] Os e-mails em português aparecem no Mailpit local, e os testes de ponta a ponta de cadastro e de redefinição de senha passam com eles.
- [ ] O SQL de produção roda limpo num banco local recém-resetado, e um pgTAP confere os agendamentos e as permissões.
- [ ] O `cloud-preflight` e o `smoke-cloud` passam contra o ambiente local e falham de propósito nos casos errados (variável faltando, CSP em modo de relatório, migration faltando). Esses casos ficam em teste.
- [ ] O backup e a restauração por variável de ambiente funcionam no local, sem o endereço aparecer em nenhuma saída.
- [ ] Check, banco, sabotagens, mutações e E2E verdes. Revisão de segurança dos scripts.
- [ ] Relatório `docs/sprints/SPRINT_10B.md` (parte 1), memória, `DECISIONS` e `CHANGELOG`.

## 4. 10b-2: o dia da subida (resumo; o detalhe vai no `CLOUD_RUNBOOK.md`)

**Antes do dia, só você:**
1. **Supabase:** criar uma organização própria da BeltFlow e o projeto de produção na região South America (São Paulo), com o plano decidido em D-10b-1.
2. **E-mail:** criar a conta do serviço de envio (D-10b-2) e verificar o domínio de envio.
3. **GitHub:** tornar o repositório privado (D11) e, se for o caso, assinar o plano que permite proteger branches em repositório privado.
4. **Vercel:** conferir o plano (o Hobby não permite uso comercial).
5. **Marcar a data:** de preferência uma semana antes do piloto.

**No dia, juntos e nesta ordem:**
1. **Supabase:** você cola as chaves no seu `.env.local`. Eu rodo o `cloud-preflight` e, com a sua autorização, aplico as migrations (`supabase link` e `supabase db push`). O `seed.sql` nunca roda na produção.
2. **Configuração do Auth:**
   - você aplica, comigo conferindo pelo painel: URL do site, endereços de retorno, senha mínima de 10 com letras e dígitos, troca de senha e troca de e-mail seguras, prazo do token (D-10b-3), SMTP próprio e os e-mails em português;
   - você roda o SQL de produção (P2) no editor SQL e cria o primeiro Super Admin;
   - rodamos o Security Advisor do painel.
3. **Vercel:** você cola as variáveis de Production e Preview, que nunca apontam para o mesmo banco (`DEPLOYMENT.md`, Vercel, item 2) e confere o preset Next.js e o Node 24.
4. **`main`:** com a sua autorização, abro e mergeio o PR `develop` → `main`. A Vercel publica.
5. **Conferência:** rodo o `smoke-cloud` contra a URL de produção. Depois fazemos juntos, de verdade:
   - um cadastro com e-mail de confirmação e uma redefinição de senha;
   - a criação da academia do piloto pela plataforma;
   - um convite;
   - um certificado em PDF;
   - o site público;
   - uma importação pequena de teste.
6. **Backup:** um backup e uma restauração num projeto de teste, com o resultado anotado em `docs/OPERATIONS.md`.
7. **Fechamento:** relatório `docs/sprints/SPRINT_10B.md` (parte 2), memória e página de acompanhamento.

**Voltar atrás:** a Vercel permite voltar ao deploy anterior em um clique, mas o banco não volta junto, e as migrations também apagam e refazem funções: antes de voltar, vale a seção 11 do `docs/CLOUD_RUNBOOK.md`, caso 3. Se algo der errado antes de entrar um dado real, o projeto do Supabase pode ser recriado do zero.

## 5. Decisões para você

| # | Decisão | Recomendação | Alternativa |
|---|---|---|---|
| D-10b-1 | Projetos do Supabase | **Dois:** `beltflow-prod` no plano pago, com backup diário (os dados reais do piloto), e `beltflow-dev` gratuito para as prévias da Vercel. Conferir preços e limites atuais no site do Supabase no dia | Só um projeto de produção, com as prévias da Vercel desligadas |
| D-10b-2 | E-mail de envio | **Resend com domínio próprio verificado.** O envio padrão do Supabase é só para teste e tem limite muito baixo de e-mails por hora | Outro serviço de envio de sua escolha. Em qualquer caso, **precisa de um domínio**: se a busca no INPI ainda não terminou, vale registrar um domínio de envio antes do piloto |
| D-10b-3 | Prazo do token de acesso (A2 aceita) | **30 minutos** | 15 minutos (mais seguro, renova a sessão com mais frequência) ou manter 1 hora |
| D-10b-4 | Monitoramento de erros no piloto | **Logs da Vercel mais o código do erro da 10a**, sem conta nova; reavaliar depois do primeiro mês | Sentry, com conta criada por você |
| D-10b-5 | Caminho até o `main` | **PR `develop` → `main`**, com proteção nas duas branches (PR obrigatório e CI verde). O `main` passa a ser só o que está em produção | Apontar a produção da Vercel para o `develop` (mais simples, porém sem separação entre o que está pronto e o que está no ar) |
| D-10b-6 | Quando os dados reais entram | **Só depois** do `smoke-cloud` verde, do backup testado e do repositório privado. Os dados entram pela importação da 10a, feita pelo dono | Importar no mesmo dia da subida |
| D-10b-7 | Ordem da 10b-1 | **Fazer a 10b-1 agora**, para o dia da subida ser só configuração e conferência | Fazer tudo no dia |

## 6. Riscos

- **Domínio e e-mail:** sem domínio verificado não há e-mail confiável, e sem e-mail não há cadastro nem redefinição de senha. É o item com mais tempo de espera: DNS e verificação podem levar horas ou dias.
- **Custos:** plano pago do Supabase, plano comercial da Vercel e serviço de e-mail. Não chuto valores; conferimos os preços atuais nos sites no dia.
- **Dados de menores:** a revisão jurídica (`docs/legal/DATA_INVENTORY.md`) e o repositório privado vêm antes de qualquer dado real.
- **`pg_cron` e funções agendadas:** a sintaxe é conferida na documentação do Supabase no dia. O P2 testa no local o que dá para testar.
