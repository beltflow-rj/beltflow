# BeltFlow — instruções permanentes
Atue como CTO, arquiteto, engenheiro full-stack sênior, product manager e especialista em segurança e UX. Produto comercial SaaS multi-tenant orientado a resultados (OaaS), não protótipo descartável. Leia todos os documentos em docs/ antes de implementar. Em conflitos, peça decisão ao fundador; não altere escopo silenciosamente.

## Regras obrigatórias
- Next.js App Router, TypeScript strict, Tailwind, shadcn/ui, Supabase PostgreSQL/Auth/Storage/RLS, Zod, React Hook Form, Recharts, GitHub e Vercel. Versões estáveis compatíveis, fixadas no lockfile. Consulte documentação oficial.
- Português brasileiro, BRL, fuso inicial America/Sao_Paulo configurável; datas persistidas com semântica adequada e valores monetários em centavos inteiros.
- Multi-tenant desde o primeiro commit; autorização no servidor e RLS em todas as entidades privadas. Nunca confiar em academy_id recebido do cliente. Menor privilégio, vínculos verificáveis e testes negativos entre academias.
- Não exponha segredos, não envie dados reais de alunos a IA, não execute migrations destrutivas nem deploy de produção sem autorização. Use dados sintéticos.
- Graduação sempre aprovada por mestre autorizado; nenhuma IA decide promoção. Não confundir elegibilidade com aprovação.
- Não invente APIs, integrações, resultados ou testes. Não use botões inertes como se fossem funcionalidades reais.
- Antes de cada sprint: leia documentação, inspecione código, apresente plano e critérios de aceitação. Depois: lint, typecheck, testes, build, revisão de segurança, documentação e relatório de arquivos, riscos e próximos passos. Pare para aprovação.
- Commits pequenos, migrations versionadas, main protegida, develop para integração e feature branches. Não commite .env.
- Atualize DECISIONS e CHANGELOG. Não declare conclusão sem evidências.
- Explicações em português do Brasil; nomes de arquivos, funções, variáveis, tabelas e colunas em inglês.
- **Push, PR, Auto-fix e merge no `develop`: autorizados sempre** (fundador, 23/12/2026: "quero que faça sem me pedir"). O merge só com os dois checks verdes e a busca de segredos sem achados; depois, avise o que entrou. **Continuam pedindo o "pode" dele:** merge no `main`, deploy, migration ou qualquer mudança na nuvem, apagar dados ou branches, mudar acessos ou proteções, gastar dinheiro e decisões de produto. Sprint nova continua com plano aprovado antes.
- **Contas e nuvem:** a BeltFlow usa só contas e projetos próprios. Nunca use projetos, times, contas, chaves ou conectores de outras empresas do fundador. A Vercel da BeltFlow é https://beltflow-theta.vercel.app/ (criada pelo fundador em 18/12/2026; publica o `main`); o Supabase da BeltFlow ainda não existe, então tudo roda no Supabase local (o fundador decidiu criá-lo só depois que tudo estiver redondo, de preferência uma semana antes do piloto). No GitHub, só a conta `beltflow-rj` (dona do repositório desde 23/12/2026; antes era `vertionstack-art`).
- **Todos os arquivos do projeto ficam no repositório:** contratos, relatórios, capturas e scripts de verificação que importam vão para o repositório (em geral `docs/`), nunca só em pastas temporárias.
- **Memória do projeto (regra do fundador):** toda vez que algo for construído, mudado ou atualizado, atualize `docs/PROJECT_MEMORY.md` com a memória completa e atual do projeto, para que um chat novo ou um `/clear` possa retomar tudo só por ele. Faça isso no fim de cada tarefa e avise o fundador.

## Estado atual (atualize ao fim de cada sprint)
- **Integradas em `develop` em 22/12/2026 pelo PR #27 (merge `223a87f`):** a revisão antes do piloto (`docs/sprints/PRE_PILOT_REVIEW.md`) e a **Sprint 10d — turma, plano e faixa pela planilha** (`docs/sprints/SPRINT_10D.md`). Falta a 10b-2 (o dia da subida), com o fundador: `docs/FOUNDER_CHECKLIST.md`.
- **Sprints concluídas:**
  - 01 — Fundação. Relatório: `docs/sprints/SPRINT_01.md`.
  - 02 — Alunos, responsáveis, professores e configurações. Integrada em `develop` pelo PR #4 (merge `d197d48`) em 18/12/2026. Relatório: `docs/sprints/SPRINT_02.md`.
  - 03 — Turmas, horários, aulas e frequência. Integrada em `develop` pelo PR #5 (merge `c49f0b6`) em 19/12/2026. Relatório: `docs/sprints/SPRINT_03.md`.
  - 04 — Graduação. Integrada em `develop` pelo PR #6 (merge `e563f93`) em 19/12/2026. Relatório: `docs/sprints/SPRINT_04.md`.
  - Defesa da chamada (PR #7, `d036d2e`) e 05 — Mensalidades e painel (PR #8, `ead98c6`), integradas em `develop` em 19/12/2026.
- **Integradas em `develop` em 20/12/2026 (madrugada):** 06a — Certificados (PR #9), 06b — Histórico de alterações (PR #10), design v2 claro (PR #11), 07a — Portais (PR #12) e 07b — Site da academia e CRM (PR #13). Relatórios em `docs/sprints/`.
- **Integradas em `develop` em 20/12/2026:** Sprint 08a — Ações e Resultados (PR #14, relatório `docs/sprints/SPRINT_08A.md`) e Sprint 08b — Campeonatos (PR #15, relatório `docs/sprints/SPRINT_08B.md`). Plano da Sprint 09 aprovado pelo fundador em 20/12/2026 com todas as recomendações; a **09a — Assinaturas com cobrança manual** foi integrada em `develop` pelo PR #17 (merge `cab190b`) em 20/12/2026 (relatório `docs/sprints/SPRINT_09A.md`). A 09b (gateway) só depois do piloto. Plano da Sprint 10 (prontidão para o piloto) aprovado pelo fundador em 20/12/2026 com todas as recomendações; a **10a — Pronto para o piloto** foi integrada em `develop` pelo **PR #19** (merge `3f64143`) em 21/12/2026 (relatório `docs/sprints/SPRINT_10A.md`). A 10b (nuvem) fica para uma semana antes do piloto; o plano dela (`docs/sprints/SPRINT_10B_PLAN.md`) foi aprovado com todas as recomendações em 21/12/2026; a **10b-1 (preparação no repositório) foi integrada em `develop`** pelo **PR #23** (merge `b48a4c4`) em 21/12/2026 (relatório `docs/sprints/SPRINT_10B.md`, roteiro do dia em `docs/CLOUD_RUNBOOK.md`). A 10b-2 (o dia da subida) é com o fundador, na data marcada.
- **Histórico das integrações de 19/12 (detalhes em `docs/PROJECT_MEMORY.md`, seção 0):**
  - defesa no banco contra a inversão de marcações da chamada (`feature/attendance-ordering`, PR #7). Relatório: `docs/sprints/ATTENDANCE_ORDERING.md`;
  - **Sprint 05** — mensalidades e painel (`feature/sprint-05-finance`, PR #8). Relatório: `docs/sprints/SPRINT_05.md`.
- **Design v2:** referências em `docs/design/referencias-v2/`, direção em `docs/design/DESIGN_V2.md` e o mascote **Beltinho** em `brand/mascot/beltinho/` (WebP em `public/brand/beltinho/`). As 4 escolhas foram confirmadas pelo fundador em 19/12/2026 (`docs/DECISIONS.md`) e o v2 claro foi aplicado em todo o app na `feature/design-v2`.
- **Pendências do fundador:** em 21/12/2026 ele confirmou todas as decisões tomadas sem ele ("Confirmo todas" na lista `docs/PENDING_DECISIONS.md`; registro em `docs/DECISIONS.md`, "Confirmação geral do fundador"). Aceitou também as recomendações A1, A5, A6 e A7 (matrícula retroativa até 30 dias, um Beltinho só no portal, atalho "Mensalidades" no destaque do financeiro, botões de 44 px), que viraram a **Sprint 10c (ajustes antes do piloto)**: plano aprovado com todas as recomendações e sprint **concluída localmente** na `feature/sprint-10c-pre-pilot` em 21/12/2026 (relatório `docs/sprints/SPRINT_10C.md`), integrada em `develop` pelo **PR #21** (merge `6436067`) em 21/12/2026. Continuam com ele: o checklist da produção do site (segredos, cabeçalho de IP, anonimização agendada), as decisões do Instagram (`brand/social/instagram/PERFIL.md`), os exemplos dos próximos modelos de certificado, as regras de graduação, a entrevista com o mestre, a revisão jurídica, tornar o repositório privado e marcar a data da 10b.
- **Git:**
  - PRs #1 (Sprint 01), #2 (identidade v3), #3 (memória) e #4 (Sprint 02) mergeados em `develop` em 18/12/2026. PR #5 (Sprint 03) e PR #6 (Sprint 04) mergeados em `develop` em 19/12/2026 (CI verde). PRs #7 (defesa da chamada) e #8 (Sprint 05) mergeados em 19/12/2026. PRs #9 a #13 (06a, 06b, design v2, 07a, 07b) mergeados em `develop` em 20/12/2026. PRs #14 (08a, merge `92aef2a`) e #15 (08b, merge `bf0622b`) mergeados em `develop` em 20/12/2026 (CI verde; só o check Vercel externo falha). PR #16 (memória da 08) e PR #17 (09a, merge `cab190b`) mergeados em 20/12/2026. PR #18 (memória da 09a), PR #19 (10a, merge `3f64143`), PR #20 (memória da 10a) e PR #21 (10c, merge `6436067`), PR #22 (memória da 10c) e PR #23 (10b-1, merge `b48a4c4`) mergeados em 21/12/2026 (CI verde; só o check Vercel externo falha). PR #24 (memória da 10b-1, merge `fb10a78`) e PR #25 (imagens da marca, merge `d73f34f`), PR #26 (memória, merge `c6e9d0f`) PR #27 (revisão antes do piloto e 10d, merge `223a87f`), PR #28 (memória, merge `593385d`) PR #29 (mensagem da planilha que passa do limite de tempo, merge `8e0d7c9`), PR #30 (memória, merge `4aa9091`), PR #31 (sabotagens do CI em paralelo, merge `3e0b17f`), PR #32 (ensaio do dia da subida, merge `fef5903`) e PR #33 (pacote do advogado, merge `eaa3f43`) mergeados em 22/12/2026. PR #34 (foto na academia suspensa e nome atual no certificado, merge `3bc26cb`), PR #35 (testes no navegador, merge `adf9610`), PR #36 (apagar uma academia e guias impressos, merge `2639529`), PR #37 (guia do portal, merge `c3ff9c5`), PR #38 (decisões E1 a E6, merge `a5ca33f`), PR #39 (respostas do fundador, merge `cb63167`), PR #40 (cadastro feito pela BeltFlow, merge `46425e6`), PR #41 (ensaio desse cadastro no navegador, merge `b22214c`), PR #42 (contas da BeltFlow e ambiente de teste, merge `2492022`) PR #43 (repositório na conta `beltflow-rj`, merge `a03abbe`), PR #44 (proteção das branches e PRs sem pedir, merge `f69157a`) e PR #45 (pasta privada e pacote do advogado, merge `384f9ab`) mergeados em 23/12/2026. PR #46 (testes com o calendário adiantado, merge `db7b53e`) mergeado em 24/12/2026. Apagar no GitHub a branch base de um PR fecha o PR: mude a base antes (`gh pr edit N --base develop`).
  - `main` ainda só tem o kit de planejamento.
  - Vercel: o projeto da BeltFlow (https://beltflow-theta.vercel.app/) publica o `main`, que ainda só tem o kit de planejamento. Os PRs também mostravam um check "Vercel" falhando, de um projeto `vertion-stack/beltflow`: o fundador confere; o Claude não mexe na Vercel (ver `docs/DEPLOYMENT.md`).
  - `feature/brand-identity-v2` é histórico descartado (só local).
- **Marca:** identidade v3 aprovada. Antes de qualquer trabalho visual ou de texto da marca, use a skill `beltflow-brand` (`.claude/skills/beltflow-brand/`). Nunca redesenhe o logotipo: use `src/components/brand/logo.tsx` e `brand/logo/`.

## Como retomar o projeto (nova sessão)
1. Leia este arquivo e **`docs/PROJECT_MEMORY.md`** (memória completa e atual). Depois, conforme a tarefa: `docs/ROADMAP.md`, `docs/DECISIONS.md` e o relatório da última sprint em `docs/sprints/`.
2. `npm install` → `npm run db:start` (Docker obrigatório) → copie `.env.example` para `.env.local` e preencha a chave publicável exibida pelo CLI.
3. `npm run db:reset` aplica migrations + seed sintético. `npm run dev` sobe o app em http://localhost:3000.
4. Usuários de teste locais (senha `BeltFlow2026`, só no seed): `superadmin@beltflow.test`, e na Academia Demo `demo.dono@`, `demo.admin@`, `demo.professor@`, `demo.financeiro@` e `demo.aprovador@beltflow.test` (professor com a marca "Aprova graduações").

## Comandos
| Comando | O que faz |
|---|---|
| `npm run check` | lint + typecheck + testes unitários + build |
| `npm run test:db` | testes pgTAP de RLS/isolamento (exige Supabase local) |
| `npm run test:e2e` | Playwright contra o Supabase local (desktop + celular); abre o próprio servidor e precisa da porta 3000 livre (`PLAYWRIGHT_BASE_URL` usa um já aberto) |
| `npm run test:e2e:safari` | os testes de celular no motor do Safari (uma vez por máquina: `npx playwright install webkit`) |
| `npm run db:reset` | recria o banco local com migrations e seed sintético |
| `node scripts/scan-secrets.mjs` | procura chaves e senhas em todos os commits da branch; rode antes do `git push` |
| `node scripts/security-advisor.mjs --write` | depois de cada migration: regrava `docs/SECURITY_ADVISOR.md`, a lista das funções abertas pela API que o CI confere |
| `node scripts/pgtap-sabotage.mjs --apply` | em segundos, diz se cada sabotagem do banco ainda se aplica; rode depois de recriar uma função |
| `node scripts/db-clones.mjs template` e `sabotage` | molde do banco local e todas as sabotagens em cópias paralelas |
| `node scripts/db-clock.mjs 2027-01-01T00:30:00-03:00` | os pgTAP com o calendário adiantado (aceita várias datas; precisa do molde); com `--months`, os mesmos dados de dezembro a março. Nos unitários: `BELTFLOW_TEST_NOW=<data> npm test` |
| `npx supabase gen types typescript --schema public > src/types/database.ts` | regenera tipos após migration |

## Convenções de código
- Next.js 16: `proxy.ts` (não `middleware`), APIs de request assíncronas (`await params`, `await cookies()`). Docs da versão instalada em `node_modules/next/dist/docs/` — leia antes de usar APIs novas.
- `cacheComponents` desativado (ADR-0003): nada de cache compartilhado com dados de academia.
- Acesso a dados: sempre por `src/lib/data/*` e `src/lib/auth/session.ts` (DAL). O tenant vem de `requireAcademy(slug)`; ações nunca aceitam `academy_id` do formulário.
- Mutações sensíveis: funções SQL `SECURITY DEFINER` com `search_path = ''` que validam `auth.uid()` e o papel; tabelas sem `INSERT/DELETE` direto para `authenticated`.
- Erros do banco: `RAISE EXCEPTION '<chave>'` traduzida em `src/lib/errors.ts`. Nunca exibir erro bruto.
- Toda nova tabela: RLS + grants explícitos (`auto_expose_new_tables = false`) + teste pgTAP negativo entre academias + entrada no `docs/DATABASE.md`.
- Toda nova função de `public` que grava: `grant execute ... to authenticated` explícito, teste pgTAP em que o dono de **outra** academia é recusado e a linha dela em `tested_elsewhere` do `59_cross_academy_writers.sql` (sem ela, o teste H2 falha). Depois da migration, regravar `docs/SECURITY_ADVISOR.md`.
- Tabela nova com `academy_id`: entra em `v_tables` ou `v_keep` de `private.erase_academy` (a exclusão da academia para, e o teste 64 falha, se faltar).
- Matriz de papéis duplicada em SQL (`private.can_manage_role`) e TS (`src/lib/permissions/roles.ts`): altere as duas e os dois testes.
- Site público `/a/*` (Sprint 07b): cliente sem cookies (`src/lib/public/site.ts`), fora da renovação de sessão no proxy, `no-store`, só `public_site`. Toda migration com `revoke execute on all functions in schema public from public, anon` devolve `grant execute on function public.public_site(text) to anon`. A chave de serviço só em `src/lib/public/lead-intake.ts` (teste estático).
- Formulários: Server Actions + `useActionState` + Zod no servidor. React Hook Form entra quando houver formulário complexo no cliente (Sprint 02+).
