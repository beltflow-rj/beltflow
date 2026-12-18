# BeltFlow — Memória do projeto

> **Para que serve:** é o ponto de retomada. Num chat novo ou depois de um `/clear`, leia este arquivo e o `CLAUDE.md` antes de qualquer coisa.
> **Regra do fundador:** toda vez que algo for construído, mudado ou atualizado, este arquivo é atualizado no fim da tarefa.
> **Última atualização:** 18/12/2026, 12:15. **Sprint 03 em andamento** na branch local `feature/sprint-03-classes`: plano aprovado "como proposto", **camada de banco pronta e commitada**, camada do app sendo construída por um Workflow. A Sprint 02 está em `develop` (PR #4, merge `d197d48`).

---

## 0. Onde paramos (leia primeiro)
- **Sprint 03 (turmas, horários, aulas e frequência): EM ANDAMENTO.** Detalhes na seção 10A.
  - O fundador aprovou o plano "como proposto" (decisões D-S3-1 a D-S3-10) e mandou continuar.
  - **Feito e commitado** (local, sem push): migration, RLS e 10 RPCs; seed; tipos; domínio, validações e permissões em TypeScript; 518 asserções pgTAP; 853 unitários; revisão adversarial do banco com 6 achados corrigidos; decisões registradas.
  - **Em execução:** Workflow da camada do app (núcleo de dados e ações → telas de chamada, turmas e ficha em paralelo → E2E → revisão de segurança e de UX → correções).
  - **Se a sessão cair no meio:** rode `git status` na branch. Arquivos novos sem commit em `src/lib/data/classes.ts`, `src/features/classes`, `src/features/attendance`, `src/components/classes` ou `src/app/app/[academySlug]/attendance|classes` são trabalho do Workflow: rode `npm run check` e confira antes de commitar.
  - **Falta depois do Workflow:** verificação completa (check, pgTAP, E2E, `db lint`, `npm audit`), capturas, documentação (SECURITY, CHANGELOG 0.4.0, README, ROADMAP, relatório `docs/sprints/SPRINT_03.md`), esta memória, commits. Depois, **parar para aprovação**. Push e PR só com autorização.
- **Sprint 02 (alunos, responsáveis, professores e configurações): concluída e integrada em `develop`.**
  - O fundador autorizou o push, o PR e o merge.
  - O **PR #4** (https://github.com/vertionstack-art/beltflow/pull/4) foi mergeado em `develop` em 18/12/2026, às 10:17 de Brasília (13:17 UTC). O commit de merge é `d197d48`.
  - O CI do GitHub passou no último commit do PR (`9e2d4e8`): `app` (lint, typecheck, unitários e build) em 49 s e `database` (migrations, pgTAP e `db lint`) em 1 min 16 s.
  - **O CI do `develop` também passou depois do merge:** `app` em 51 s e `database` em 1 min 44 s.
- **As atualizações da memória feitas depois do merge** (`80a34cb`, `790871b`) estão na branch local `chore/project-memory-sync`, que é a base da `feature/sprint-03-classes`: elas entram no PR da Sprint 03.
- **Nuvem (avisos do fundador, 18/12/2026):** **nunca usar recursos de outras empresas dele** (projetos, times, contas, chaves, conectores MCP). **Todos os arquivos do projeto ficam no repositório** (nada importante só em pastas temporárias).
  - **Vercel: o fundador criou o projeto da BeltFlow, https://beltflow-theta.vercel.app/.** Conferido só pela URL pública: ele publica o `main`, que ainda só tem o kit de planejamento (raiz `/` dá 404, `/docs/PRD.md` abre). O que falta para o app rodar lá está em `docs/DEPLOYMENT.md`: Supabase próprio, as três variáveis públicas, preset Next.js e Node 24, e o app no `main` ou a produção apontada para outra branch.
  - **Supabase da BeltFlow: ainda não criado.** Tudo roda no Supabase local até lá.
- **Check "Vercel" falhando** nos PRs e no `develop` (visto antes de o fundador criar o projeto `beltflow-theta`). É separado do CI do projeto, que são os dois jobs do GitHub Actions. Se o projeto abaixo não for o mesmo `beltflow-theta`, o fundador confere e desliga o que sobrar.
  - Existe um projeto `vertion-stack/beltflow` na Vercel ligado ao repositório. Cada push cria um build. Nos PRs é um **preview**. A branch de produção da Vercel não foi conferida; o padrão é `main`.
  - O build falha, provavelmente porque o projeto na Vercel não tem `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. O `src/lib/env.ts` valida essas variáveis assim que é carregado. Num teste local sem elas, o build para em "Collecting page data".
  - Os logs da Vercel não foram lidos: o conector da Vercel desta sessão não tem acesso ao time `vertion-stack` (erro 403).
  - **Decisão do fundador:** conferir de onde veio esse projeto e desligá-lo ou apagá-lo, se não for o da BeltFlow. O Claude não mexe em projetos da Vercel. Detalhes em `docs/DEPLOYMENT.md`.
  - Na manhã de 18/12, para diagnosticar o check, houve uma tentativa de ler os logs pelo conector da Vercel desta máquina: acesso negado (403), nada lido nem alterado. Esse conector e os de Supabase não serão mais usados para a BeltFlow (podem estar ligados a outra empresa).
- **Verificação final:**
  - lint 0;
  - typecheck ok;
  - build ok (23 rotas);
  - **451/451** unitários;
  - **190/190** pgTAP (também após `db:reset` limpo);
  - **18/18** E2E (desktop e celular);
  - `supabase db lint` sem erros;
  - `npm audit --omit=dev` 0.
- **Revisão de segurança feita** (4 lentes + verificação adversarial). 1 achado médio (open redirect no login, código da Sprint 01) e vários baixos. **Todos corrigidos**, e as correções foram verificadas de novo.
- **Esperando o fundador:**
  1. Revisar as decisões da Sprint 02 tomadas sem ele (seção 8, "Decisões a confirmar").
  2. Testar no celular, de preferência uma foto de retrato.
  3. Nuvem: criar o Supabase próprio da BeltFlow e configurar o projeto da Vercel (`beltflow-theta`) quando quiser o app online (passos em `docs/DEPLOYMENT.md`); conferir o projeto `vertion-stack/beltflow`, se ele ainda existir.
  4. Confirmar as decisões da Sprint 03 tomadas sem ele (seção 8). A principal: o financeiro só pede o resumo de frequência dos últimos 30 dias até hoje.
- **Relatório completo da Sprint 02:** `docs/sprints/SPRINT_02.md`, com critérios de aceitação, números, capturas em `docs/sprints/sprint-02/`, riscos e próximos passos.
- **Frases prontas para um chat novo:**
  > "Leia o `CLAUDE.md` e o `docs/PROJECT_MEMORY.md` do projeto BeltFlow em `C:\Users\lucas\beltflow`. A Sprint 03 está em andamento na branch `feature/sprint-03-classes`: confira o `git status` e a seção 10A da memória, e continue de onde parou."

## 1. O que é a BeltFlow
- SaaS **multi-tenant** de gestão para academias de **Jiu-Jitsu**, com posicionamento **OaaS** (vende resultado, não recurso).
- **Slogan:** "Menos burocracia. Mais Jiu-Jitsu."
- **Fundador e CEO:** é o usuário destas sessões. Decide estratégia, comercial, identidade visual e aprova toda implementação.
- **Piloto:** a academia do mestre do fundador. Metas: MVP em 30 dias, piloto em 60, lançamento em 90.
- **Planejamento original:** kit em `docs/` (PRD, BUSINESS, OUTCOMES, PILOT, ROADMAP, ARCHITECTURE, DATABASE, SECURITY, DESIGN_SYSTEM). Arquivos originais do fundador em `C:\Users\lucas\Downloads\BELTFLOW\`.

## 2. Como o fundador quer trabalhar (regras permanentes)
- **Papéis do Claude:** CTO, arquiteto, full-stack sênior, segurança, DevOps e banco.
- **Idioma:** explicações em português do Brasil; código, arquivos, tabelas e colunas em inglês.
- **Ciclo de sprint:**
  - Antes: plano e critérios de aceitação, depois parar para aprovação.
  - Depois: lint, typecheck, testes, build, revisão de segurança, documentação e relatório.
- **Nunca sem autorização expressa:** push, merge ou deploy.
- **Proibido sempre:** segredos no chat ou no repositório, dados reais de alunos em IA, funcionalidade fictícia, botão inerte (nem botão fadado ao erro).
- **Contas e nuvem (18/12/2026):** a BeltFlow usa só contas e projetos próprios. **Nunca** usar projetos, times, contas, chaves ou conectores de outras empresas do fundador. A Vercel da BeltFlow existe (https://beltflow-theta.vercel.app/); o Supabase ainda não: até lá, tudo é local.
- **Arquivos (18/12/2026):** todos os arquivos do projeto ficam no repositório. Contratos, relatórios e capturas vão para `docs/`; nada importante fica só em pastas temporárias.
- **Graduação:** sempre aprovada por humano autorizado.
- **Commits:** pequenos, migrations versionadas (nunca editar migration já commitada; criar uma nova), `develop` para integração, feature branches.
- **Memória:** atualizar este arquivo a cada mudança (pedido de 18/12/2026).
- **Qualidade:** o fundador valoriza qualidade de nível profissional e quer ver evidência (testes, prints), não promessa.
- **Ritmo:**
  - O fundador às vezes pede "pause" e quer a memória completa antes de seguir.
  - Quando ele diz que vai sair ("continue sem parar"), trabalhe direto, sem perguntas: decida pelo caminho mais seguro, registre a decisão para ele confirmar e pare perto de ~950k de contexto, atualizando esta memória e commitando localmente.
- **Ultracode:** quando ligado, use Workflows com agentes (construção em paralelo com arquivos disjuntos, revisão adversarial, verificação). Veja as armadilhas na seção 10.

## 3. Ambiente local (máquina do fundador, Windows 11)
- **Repositório:** `C:\Users\lucas\beltflow`, remoto `https://github.com/vertionstack-art/beltflow`.
  - Está **público** por decisão do fundador (D11). Tornar privado antes do piloto com dados reais.
- **Ferramentas:** Node 24.15 com npm, Docker 29 (obrigatório para o Supabase local), GitHub CLI, Python 3.14 (geradores da marca).
  - Adobe Illustrator 2027 e Photoshop 2027 instalados, automatizáveis por COM e ExtendScript.
- **Contas do GitHub CLI:**
  - Ativa: `vertionstack-art` (dona do repositório, permissão de admin).
  - `telesouttax` também está logada, mas só tem leitura no repositório. **É de outra empresa: não usar na BeltFlow.**
- **Supabase local** nas portas **55321 a 55329** (API 55321, banco 55322, Studio 55323, Mailpit 55324).
  - Já existe outro stack do fundador ("vertion_*") nas portas 54321 e 54322. **Não mexer nele.**
- **`.env.local`** existe, é ignorado pelo Git e contém só as chaves padrão do Supabase local.
- **Logins de teste**, só no seed local, todos com a senha `BeltFlow2026`:
  - `superadmin@beltflow.test`: Super Admin da plataforma.
  - Academia Demo (`/app/academia-demo`): `demo.dono@`, `demo.admin@`, `demo.professor@` e `demo.financeiro@beltflow.test`.
- **Retomar o ambiente:**
  1. `git switch feature/sprint-03-classes` (Sprint 03 em andamento; o `develop` tem a Sprint 02)
  2. `npm install` (a Sprint 02 trouxe `react-hook-form`, `@hookform/resolvers` e `sharp` explícito)
  3. `npm run db:start`
  4. `npm run db:reset` (aplica as **5** migrations e o seed de demonstração, que desde a Sprint 03 tem turmas, grade, matrículas e aulas dos últimos 10 dias)
  5. `npm run dev` (ou `npm run build` + `npm run start`, que é o que o E2E reutiliza na porta 3000)
- **Verificar:** `npm run check` (lint, typecheck, unit e build), `npm run test:db`, `npm run test:e2e` (sobe ou reaproveita o servidor na porta 3000).

## 4. Estado do Git e do GitHub
| Branch | Conteúdo | Situação |
|---|---|---|
| `main` | só o kit de planejamento (commit `539f8f4`) | branch padrão do repositório; sem proteção configurada |
| `develop` | Sprint 01 + identidade v3 + memória do projeto + **Sprint 02** (último merge `d197d48`, PR #4) | integração |
| `feature/sprint-02-students` | plano + Sprint 02 completa (ver commits abaixo) | mergeada pelo PR #4 em 18/12/2026; continua no GitHub, como as branches dos PRs anteriores |
| `feature/sprint-01-foundation`, `feature/brand-identity-v3`, `docs/project-memory` | PRs #1, #2 e #3 | mergeados em 18/12/2026 |
| `chore/project-memory-sync` | atualizações da memória feitas depois de cada merge (`80a34cb`, `790871b`: registro do merge do PR #4) | **local, sem push**; é a base da `feature/sprint-03-classes` e entra no PR da Sprint 03 |
| `feature/sprint-03-classes` | Sprint 03 em andamento (commits abaixo) | **local, sem push** |
| `feature/brand-identity-v2` | identidade v2 descartada | só local, nunca publicada (histórico) |

- **Commits da Sprint 02** (em ordem):
  - `9358fc5` plano;
  - `f650fea` banco;
  - `1f17d5b` app (WIP);
  - `ca2d627` memória na pausa;
  - `985aa45` RPC atômica de responsável;
  - `6ac0e65` validações e ações;
  - `2ed99e0` telas;
  - `ceb0a80` unitários;
  - `37cee74` E2E;
  - `bf71caf` menu e seletor de foto;
  - `4aa7071` assinatura da imagem;
  - `ab5fb63` open redirect do login;
  - `76eef66` migration de endurecimento;
  - `00df5a9` endurecimento no app;
  - `49935d2` documentação (relatório, changelog, docs, memória);
  - `ef0cf76` proposta do plano da Sprint 03;
  - `a936afd` e `9e2d4e8` registro do push, do PR, do CI e do check da Vercel;
  - merge `d197d48` no `develop`.
- **Commits da Sprint 03** (até agora, em ordem):
  - `87e5fe9` plano aprovado "como proposto" (D-S3-1 a D-S3-10);
  - `f2608b9` domínio, validações, permissões e mensagens de erro em TypeScript;
  - `52299ec` banco: migration, tipos, DATABASE.md e teste `db-mirror`;
  - `9a758fc` pgTAP 12 a 15;
  - `32c082e` seed;
  - `ed733a9` decisões de implementação e da revisão do banco.
  - `ac42234`, `ac4419b`, `3b8e6b0`, `a7bb15f` memória, SECURITY (banco), regra de contas próprias, projeto da Vercel e contratos em `docs/sprints/sprint-03/`;
  - `510b64a` núcleo do app: acesso a dados (`src/lib/data/classes.ts`, `attendance.ts`), ações do servidor, selos de status e helpers com 81 unitários.
- **CI** (`.github/workflows/ci.yml`): dois jobs.
  - `app`: lint, typecheck, unit e build.
  - `database`: Supabase local, migrations, pgTAP e `db lint`.
  - Passou nos PRs #1, #2 e #3.
  - No **PR #4** (Sprint 02), os dois jobs passaram nos commits `a936afd` e `9e2d4e8`, o último do PR: `app` em 49 s e `database` em 1 min 16 s.
  - No `develop`, o CI do merge (`d197d48`) **passou**: `app` em 51 s e `database` em 1 min 44 s.
- **Vercel:** o projeto da BeltFlow, criado pelo fundador, é https://beltflow-theta.vercel.app/ (publica o `main`). Antes dele, os PRs já mostravam os checks "Vercel" e "Vercel Preview Comments" de um projeto `vertion-stack/beltflow`, com builds falhando sem as variáveis públicas do Supabase (veja a seção 0).
- **Pendências no GitHub:**
  - Proteção de `main` e `develop`.
  - Dependabot e Secret scanning.
  - Decidir quando promover `develop` para `main`.

## 5. Arquitetura
- **Stack:** Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 5 strict, Tailwind 4, shadcn/ui (radix-nova), Zod 4, React Hook Form 7.93, Supabase (`@supabase/ssr` 0.12, Postgres 17), `sharp` 0.35 (fotos), Vitest 5, Playwright 1.66.
- **Particularidades do Next 16:**
  - usa `src/proxy.ts` (não `middleware`);
  - `cacheComponents` desligado (ADR-0003);
  - docs da versão instalada em `node_modules/next/dist/docs/`;
  - os tipos das rotas (`PageProps<"/rota">`) são gerados por `next typegen`, que o `npm run typecheck` já roda antes do `tsc`;
  - corpo das Server Actions no padrão (1 MB).
- **Tenant na URL:** `/app/[academySlug]`. O `requireAcademy(slug)` resolve a academia e o papel (`membership.role`) no servidor; sem vínculo, a página dá 404 (ADR-0001). Página sem permissão para o papel também dá 404.
- **Escrita sensível** só por funções SQL `SECURITY DEFINER` com `search_path=''` (ADR-0002). O cliente nunca envia `academy_id`. **Argumentos de `.bind()` em Server Actions vão ao cliente e podem ser adulterados:** toda ação revalida slug, ids e caminhos.
- **Rotas:**
  - `/` landing; `/login`, `/signup`, `/forgot-password`, `/update-password`;
  - `/auth/confirm` (links de e-mail);
  - `/app` (minhas academias), `/app/[slug]` (início, com o card "Alunos ativos"), `/app/[slug]/team`;
  - **Sprint 02:** `/app/[slug]/students`, `/students/new`, `/students/[id]` (ficha), `/students/[id]/edit`, `/guardians/[id]/edit?from=`, `/instructors`, `/settings`;
  - `/invite/[token]`, `/platform` (Super Admin), `/account`.
- **Código-chave:**
  - Server Actions em `src/features/*/actions.ts` (auth, team, platform, invitations, account, **students**, **academy**);
  - DAL em `src/lib/auth/session.ts`, `src/lib/data/academies.ts` e `src/lib/data/students.ts`:
    - `getStudent` busca os motivos de status por RPC, só para a equipe;
    - também ficam ali `countStudents`, `STUDENT_HISTORY_LIMIT` e `listStudents`, que trata página fora do intervalo;
  - permissões em `src/lib/permissions/roles.ts` (`can.*` e `allowedStatusTargets`, espelho do SQL);
  - validações Zod em `src/lib/validations/schemas.ts` (`safeNextPath` endurecido) e `students.ts`;
  - domínio em `src/lib/students/domain.ts`:
    - rótulos e faixas;
    - `ageOn`, `todayIn`, formatação;
    - `maskPhoneBR` e `phoneHref` (`tel:+55`);
    - `studentReturnPath`;
    - `detectImageType`;
  - `src/lib/students/photo.ts` (server-only): regravação com `sharp`;
  - erros do banco traduzidos em `src/lib/errors.ts`;
  - helper `sqlNullable()` em `src/lib/forms.ts` (o Supabase tipa todo argumento de RPC como obrigatório). `validationError` não repete mensagens.
- **Componentes da Sprint 02:**
  - `forms/phone-field.tsx` (máscara), `forms/textarea-field.tsx`, `forms/select-field.tsx` (`SelectField`, `CheckboxField` com 44 px);
  - `ui/native-select.tsx` (mesmo visual do Input), `ui/textarea.tsx`;
  - `app/nav-link.tsx` (seção atual com `aria-current`);
  - `students/belt-chip.tsx`, `students/status-badge.tsx`, `students/student-form.tsx` (React Hook Form + `isPending`);
  - componentes da ficha em `src/app/app/[academySlug]/students/[studentId]/`.
- **Cabeçalhos de segurança:** em `next.config.ts`. CSP ainda pendente.

## 6. Banco de dados
- **Migrations:**
  - `supabase/migrations/20261218000100_foundation.sql` (Sprint 01);
  - `20261219000100_students.sql` (modelo da Sprint 02);
  - `20261219000200_guardian_create_and_link.sql` (RPC atômica);
  - `20261219000300_security_hardening.sql` (revisão de segurança);
  - **`20261220000100_classes_attendance.sql` (Sprint 03, só na branch local `feature/sprint-03-classes`).**
- **Tabelas da Sprint 01:** `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`.
- **Tabelas da Sprint 02:**
  - `academy_settings`: fuso BR, telefone, cidade, UF; criada automaticamente com a academia.
  - `academy_counters`: matrícula sequencial; sem acesso direto.
  - `students`: status `experimental`, `active`, `on_leave`, `inactive`, `cancelled`; matrícula única por academia; faixa e grau declarados; `photo_path`; ciência (`data_notice_*`); `archived_at`; `search_name` sem acento. CHECKs:
    - e-mail estrito;
    - versão da ciência curta;
    - grau só com faixa;
    - matrícula não antes do nascimento.
  - `student_status_events`: imutável. A coluna `reason` só sai pela RPC `student_status_reasons` (equipe).
  - `student_notes`: privadas; o financeiro não lê.
  - `guardians`: exige telefone ou e-mail. `student_guardians`: chaves compostas com `academy_id`.
  - `instructors`: com ou sem acesso; ligação só a membro owner, admin ou instructor da mesma academia.
- **RPCs da Sprint 02 (14):**
  - `create_student`, `update_student`, `change_student_status`, `set_student_archived`;
  - `set_student_photo`: devolve o caminho anterior; exige caminho `academia/aluno/<uuid>.jpg` com o objeto existente; menor precisa de responsável legal;
  - `add_student_note`;
  - `create_guardian`, `update_guardian`, `link_guardian`, `unlink_guardian`, **`create_and_link_guardian`** (atômica);
  - `save_instructor`, `update_academy_settings`, **`student_status_reasons`**.
- **Regras no banco:**
  - Menor de 18 anos (no fuso da academia) só fica `active` com responsável legal, e não se desvincula o único responsável legal de um menor ativo.
  - Foto de menor só com responsável legal.
  - Data de nascimento não pode estar no futuro, nem antes de 1900.
  - O registro de ciência é obrigatório.
  - O professor não cancela nem reativa aluno cancelado.
  - Aluno arquivado não muda de status.
- **Tabelas da Sprint 03** (chaves compostas com `academy_id`, CHECKs todos com nome, escrita só por RPC):
  - `classes`: turma; arquivada = inativa (sem coluna `active`); nome único entre as não arquivadas; faixa etária só avisa (D-S3-6); capacidade só informativa (D-S3-8).
  - `class_schedules`: grade semanal na hora local da academia, `weekday` 0 = domingo; horário que sai da grade é desativado, nunca apagado.
  - `class_enrollments`: matrícula com histórico (`starts_on`, `ends_on` inclusivo); uma aberta por aluno e turma.
  - `class_sessions`: aula criada ao abrir a chamada (D-S3-5); única por turma e início **e** por horário da grade e data local; status `open`, `closed`, `cancelled` (motivo obrigatório).
  - `attendance`: um registro por aluno e aula (chave primária); `drop_in` (avulso) calculado pelo banco e só "presente". **O financeiro não lê esta tabela** (D-S3-10).
- **RPCs da Sprint 03 (10):** `save_class` (turma + grade numa transação), `set_class_archived`, `enroll_student`, `unenroll_student`, `open_session` (idempotente), `record_attendance` (lista JSON estrita; `null` apaga), `close_session` (lança falta de quem ficou sem marcação, menos trancados), `cancel_session` (só sem marcações), `set_session_instructor`, `student_attendance_summary` (contagens; o financeiro só pede os últimos 30 dias até hoje).
- **Janela do professor (D-S3-4):** até 48 h depois do fim da aula (`private.session_window_open`, espelhada em `canEditSession`). Dono e admin sem janela.
- **Storage:** bucket **privado** `student-photos` (2 MB no bucket; o app aceita 900 KB e grava sempre JPEG de até 800 px, sem metadados).
  - Sem policy de UPDATE (não há sobrescrita).
  - INSERT só no padrão de aluno existente.
  - DELETE nunca da foto atual.
  - Leitura só por dono, admin e professor.
- **Testes:** **518 asserções pgTAP** em `supabase/tests/database/00–15`:
  - 56 da Sprint 01;
  - 134 da Sprint 02: `06` isolamento, `07` papéis, `08` regras, `09` fotos, `10` responsável atômico, `11` endurecimento;
  - **328 da Sprint 03:** `12` isolamento, `13` papéis, `14` regras da chamada, `15` restrições e auditoria.
  - Sabotagens detectadas em todas as camadas (na Sprint 03: 10 sabotagens × 4 arquivos, todas pegas).
- **Seed** (`supabase/seed.sql`, 100% fictício, telefones com **DDD 20**): Super Admin, mais a Academia Demo com 4 usuários de equipe, 30 alunos (21 ativos, 10 menores com responsável) e 3 professores. **Desde a Sprint 03:** turmas "Adulto — Fundamentos" (seg, qua e sex 19:00), "Kids — 6 a 11 anos" (ter e qui 17:30) e "Treino livre" (todo dia 07:00, então sempre há aula hoje); matrículas pela idade; aulas fechadas dos últimos 10 dias, uma cancelada e uma presença avulsa.
- **Detalhes:** `docs/DATABASE.md` (com a seção da Sprint 03) e `docs/SECURITY.md`.

## 7. Identidade visual v3 (oficial)
- **Direção aprovada:** rota **"Fluxo"** com o tema **"Tatame azul"**. A v2 e o pacote original recebido foram descartados.
- **Logotipo:** "beltflow" sempre em minúsculas, em **lettering próprio**, sem fonte. O "fl" é um traço contínuo e é também o **símbolo**.
- **Cores:**
  - azul tatame `#1B3A6B` e azul claro `#8FB3EE` (modo escuro);
  - tinta `#0E1726`, noite `#0B1424`, névoa `#F4F6F9`, cinza de texto `#4A5568`.
- **Graduação:** as faixas são um sistema funcional, sempre com contorno. O componente é `BeltChip`.
- **Tipografia:** **Manrope**, família única. **Grafismo:** "linha de fluxo".
- **Onde está:** `brand/BRAND.md`; manual em `brand/exports/beltflow-manual-de-marca-v3.pdf`; SVGs em `brand/logo/`; `.ai` e PDF em `brand/exports/ai/` e `brand/exports/pdf/`; estratégia em `brand/strategy/`.
- **Regenerar:** `python brand/scripts/build_v3.py`. Para o Illustrator, `brand/scripts/illustrator_export.jsx` via COM.
- **Skill do projeto `beltflow-brand`** (`.claude/skills/beltflow-brand/`). **Use antes de qualquer tela ou texto.**
  - Sem rótulos em caixa-alta espaçada, sem ponto médio como separador, sem palavra do título pintada de outra cor.
  - Status sempre com ícone e texto.
  - Nunca redesenhe o logo: use `src/components/brand/logo.tsx`.
- **Referências de terceiros:** `brand/references/` é **ignorado pelo Git** (local apenas).

## 8. Decisões (resumo, detalhes em `docs/DECISIONS.md`)
- **Do planejamento:** D1 repositório `beltflow`; D3 npm; D4 e-mail e senha; D5 academia criada pelo Super Admin; D6 uma membership por academia; D7 Supabase local; D8 planos pagos antes do piloto; D9 convites; D10 entrevista com o mestre (pendente); D11 repositório público por enquanto.
- **ADRs:**
  - 0001: tenant na URL.
  - 0002: escrita só por RPC.
  - 0003: `cacheComponents` desligado.
  - 0004: TypeScript 5.
  - 0005: convite por link copiável.
  - 0006: contraste, superado pela 0008.
  - 0007: portas 5532x.
  - 0008: identidade v3.
  - **0009:** foto reduzida no navegador e regravada no servidor.
- **Sprint 02:**
  - D-S2-1 a D-S2-9, aprovadas "como proposto";
  - ajuste do financeiro, que lê todas as colunas de `students`. Tudo registrado no `DECISIONS.md`.
- **Decisões a confirmar** (tomadas com o fundador ausente; tabelas no `DECISIONS.md`):
  - formulário de responsável sem React Hook Form, com a máscara de telefone pedida;
  - foto de menor só com responsável legal;
  - motivo do status só para a equipe, com aviso para não registrar saúde;
  - "Responsável legal" desmarcado por padrão;
  - status sem pré-seleção;
  - desvincular travado para o único responsável legal de menor ativo;
  - e-mail e versão de ciência estritos;
  - professor ligado só a acesso de equipe;
  - limite de foto de 900 KB;
  - `create_guardian` continua aberto ao professor (o fundador decide se fecha);
  - riscos aceitos: oráculo de existência por UUID, cascata pelo Studio, dados pessoais em `audit_logs`, nome na URL da busca.
- **Sprint 03:** D-S3-1 a D-S3-10 aprovadas "como proposto" em 18/12/2026 (tabela no `DECISIONS.md`).
- **Decisões da Sprint 03 a confirmar** (tabelas no `DECISIONS.md`):
  - **o financeiro só pede o resumo de frequência dos últimos 30 dias até hoje** (com período livre, ele remontava a chamada dia a dia); alternativa: função separada que devolve só o percentual;
  - frequência arredondada para o inteiro mais próximo (199 presenças e 1 falta = 100%);
  - sem coluna `active` na turma (arquivada = inativa); grade salva junto com a turma;
  - faltas gravadas no fechamento da chamada (trancado não leva falta); avulso calculado pelo banco e só "presente";
  - cancelar aula só sem marcações; desmatricular mantém o aluno na chamada de hoje;
  - correção de marcação vale para quem saiu depois da aula; aula só de 2000-01-01 até hoje; 24:00 recusado; trocar o fuso não duplica aula.

## 9. O que já existe para o usuário final
- **Sprint 01:** cadastro com confirmação de e-mail, login e recuperação de senha; o Super Admin cria a academia e o convite do dono; o dono convida a equipe e gerencia papéis; auditoria.
- **Sprint 02** (em `develop` desde 18/12/2026, PR #4):
  - **Menu da academia:** Início, Alunos, Professores, Equipe e Configurações (para dono e admin), com a seção atual marcada; no celular, numa linha com rolagem lateral.
  - **Alunos:** lista com busca sem acento e por matrícula, filtros, paginação e arquivados; cadastro e edição; ficha completa (foto, dados, status com motivo, arquivar, responsáveis, observações, histórico e ciência).
  - **Responsáveis:** vincular, cadastrar e vincular, editar com retorno à ficha, desvincular.
  - **Professores** e **Configurações**.
  - **Cada papel vê só o que pode fazer:**
    - o financeiro só lê, sem observações, fotos nem motivos;
    - o professor não arquiva, não cancela e não vincula responsável.
- **Ainda não existe:** turmas, presença, graduação, financeiro, certificados, portais, site, CRM, Intelligence.

## 10A. Sprint 03: estado detalhado (em andamento)
**Plano aprovado:** `docs/sprints/SPRINT_03_PLAN.md` ("como proposto", 18/12/2026). **Branch:** `feature/sprint-03-classes` (local), criada a partir de `chore/project-memory-sync`.

### Feito (commitado)
- **Banco:** migration `20261220000100_classes_attendance.sql` (seção 6), seed, tipos regenerados, `docs/DATABASE.md`.
- **TypeScript:** `src/lib/classes/domain.ts` (rótulos, dia da semana com 0 = domingo, `attendanceRate`, janela de 48 h, `ATTENDANCE_RATE_DAYS = 30`, datas e horas no fuso), `src/lib/validations/classes.ts` (Zod; `MIN_SESSION_DATE`), `can.manageClasses`, `manageEnrollments`, `takeAttendance`, `seeAttendanceDetails`, `seeAttendanceRate`, `canEditSession`, `canChooseAttendancePeriod`, e 17 mensagens de erro novas.
- **Testes:** 518 pgTAP; 853 unitários (inclui `db-mirror` ampliado para a Sprint 03).
- **Revisão adversarial do banco:** 1 achado médio (financeiro remontava a chamada pelo resumo) e 5 baixos ou informativos, todos corrigidos com teste que falhava antes.

### Em execução: Workflow da camada do app (núcleo pronto e commitado em `510b64a`; telas em construção desde 12:47)
- Contratos usados pelos agentes, **no repositório**: `docs/sprints/sprint-03/contract-db.md` (banco) e `docs/sprints/sprint-03/contract-app.md` (app; a seção 5 traz os fatos do banco que valem por cima do resto). Os agentes leem uma cópia de trabalho no scratchpad da sessão; no fim da sprint, a versão do repositório é sincronizada.
- Etapas: núcleo (`src/lib/data/classes.ts`, `src/features/classes/actions.ts`, `src/features/attendance/actions.ts`, selos de status em `src/components/classes/`) → telas em paralelo (chamada + início + menu; turmas; ficha do aluno) → E2E (desktop e celular) → revisão de segurança e de UX no navegador → correções.
- Telas previstas: `/app/[slug]/attendance` (Chamada do dia), `/attendance/[sessionId]` (chamada com toque que grava na hora), `/classes`, `/classes/new`, `/classes/[id]`, `/classes/[id]/edit`; seções "Frequência" e "Turmas" na ficha; card "Chamadas de hoje" no início; menu com "Chamada" e "Turmas".

### Armadilhas novas (não repetir)
- **`db-mirror`, a partir da Sprint 03:** todo CHECK precisa de nome explícito; toda chamada a `require_role` precisa de lista literal `array['...']`; os enums de `src/types/database.ts` precisam bater com o SQL (regenere os tipos depois de cada migration).
- **JSON das RPCs é estrito:** `save_class` aceita só `weekday`, `starts_at` ("HH:MM") e `duration_minutes`; `record_attendance` aceita só `student_id` e `status`. O Zod devolve camelCase: converta campo a campo. Nunca envie `drop_in`.
- **PostgREST:** `classes?select=students(...)` não funciona (as FKs compostas incluem `academy_id`); use `class_enrollments(students(...))`.
- **Aula da grade** se identifica por horário + data local, não pelo instante (`starts_at`): é isso que sobrevive a uma troca de fuso.
- **Financeiro e resumo de frequência:** só a janela `lastNDaysRange(todayIn(tz), 30)`; outra janela dá `forbidden`.
- **Professor fora da janela de 48 h:** `open_session` recusa mesmo se a aula já existe; a tela não deve oferecer "Abrir chamada".

## 10. Sprint 02: estado detalhado
**Plano aprovado:** `docs/sprints/SPRINT_02_PLAN.md`. **Relatório:** `docs/sprints/SPRINT_02.md`, com os 12 critérios de aceitação atendidos localmente. O CI do GitHub passou no PR #4, que foi mergeado em `develop` (`d197d48`).

### Como foi feito (para repetir o método)
- **Construção:** um Workflow com 5 agentes em paralelo, cada um dono de arquivos disjuntos (cadastro, edição e início; ficha; responsável e configurações; professores; testes unitários). Depois, um revisor adversarial por área e uma passada final de consistência.
- **Revisão de segurança:** 4 lentes com sondas reais no app e no banco locais e um verificador adversarial por lente.
- **Endurecimento:** um agente de banco, depois um de app, depois um verificador.
- **Integração no laço principal:** correções transversais, build, E2E, capturas e documentação.

### Pendente
1. Aprovação do fundador para as decisões da seção 8. Push, PR e merge já foram autorizados e feitos (PR #4).
2. Teste em aparelho real: foto de retrato no Android e no iOS; uso geral pelo celular.
3. Débito pequeno:
   - componentes comuns `PageHeader`, `BackLink` e `Callout`;
   - "ver mais" para mais de 50 eventos ou observações;
   - a asserção 30 do pgTAP 11 depende do schema interno do Storage local.

### Armadilhas já descobertas (não repetir)
- **Funções criadas depois do `revoke execute on all functions`:** numa migration, toda função nova precisa de `revoke execute ... from public, anon` explícito.
- **E-mails do seed:** não podem repetir os dos testes pgTAP (os testes usam `dono@` e similares; o seed usa `demo.*@`). **Telefones fictícios usam DDD 20.**
- **Rotas novas:** rode `next typegen` antes do `tsc` (o `typecheck` já faz).
- **React Hook Form + Server Action:**
  - o `<form>` tem `action={formAction}`;
  - no `onSubmit`, chame `form.handleSubmit(() => startTransition(() => formAction(new FormData(formRef.current))))`;
  - use `isPending` do `useActionState`: o `useFormStatus` não fica pendente depois da validação assíncrona;
  - use `useWatch` e `getValues`, nunca `watch()` (React Compiler).
- **React 19 reseta o formulário depois de cada `<form action>`:**
  - devolva `values` no erro e use `defaultValue={state.values?.x ?? padrão}`;
  - `<select>` só aplica `defaultValue` na montagem, então use `key` derivada do valor.
- **`<select>` nativo** (`NativeSelect`): abre o seletor do celular e funciona com FormData.
- **Fuso da academia:** em `academy_settings.timezone`. Idade e "hoje" usam esse fuso (`todayIn`).
- **Server Actions:** os argumentos de `.bind()` são adulteráveis; revalide tudo. Para foto, o corpo é de 1 MB; o navegador reduz a foto e o servidor regrava com `sharp`.
- **Sabotagem pgTAP em uma transação descartável:** `begin; create extension if not exists pgtap with schema extensions; set local search_path = public, extensions;`, depois os helpers do `00_helpers.sql` sem `begin`/`commit`, depois a sabotagem e o corpo do teste, e por fim `rollback;`. Rode via `docker exec -i supabase_db_beltflow psql -U postgres`.
- **Agentes e servidor:** agentes que rodam build ou `db:reset` derrubam o `next start` da porta 3000 e as sessões. Depois de um Workflow, confira a porta e suba de novo. Na espera de Workflows, use `grep -c` sem `|| echo`.
- **Teste `db-mirror`:** ele reconstrói o estado final de todas as migrations em ordem. Uma migration nova com `ALTER POLICY/TYPE/FUNCTION` ou CHECK sem nome faz o teste falhar alto, de propósito. Ajuste o leitor do teste junto.

## 11. Pendências e riscos do projeto
- **Fundador:**
  - D10: entrevista com o mestre. Pode mudar status, faixas e a regra do menor, e bloqueia a graduação (Sprint 04) e o baseline OaaS.
  - Busca no INPI e disponibilidade de domínio.
  - Orçamento dos planos pagos (D8).
  - Revisão jurídica: LGPD, dados de menores, texto de ciência (D-S2-9), autorização de imagem de menores e exclusão a pedido do titular.
- **Infraestrutura:**
  - Criar o Supabase próprio da BeltFlow (`beltflow-dev`, região São Paulo) e configurar o projeto da Vercel já criado (https://beltflow-theta.vercel.app/): variáveis, preset Next.js, Node 24 e branch de produção (`docs/DEPLOYMENT.md`).
  - SMTP próprio.
  - CSP.
  - Rate limiting das ações (inclui o envio de foto).
  - Proteção de branches.
  - Repositório privado antes do piloto.
- **Marca:** fotografia real com autorização de imagem; prova de bordado do patch; CMYK e Pantone na gráfica; mockups no Photoshop.
- **Prazo:** a janela do roadmap 01–07/01 cobre as Sprints 02 e 03. A 02 ficou pronta antes e já está em `develop`; a 03 (turmas e frequência) começou em 18/12/2026, com o banco pronto no mesmo dia.

## 12. Histórico de atualizações desta memória
- **18/12/2026:** criação. A Sprint 01 e a identidade v3 estão mergeadas em `develop`. A regra de memória foi registrada no `CLAUDE.md`.
- **18/12/2026:** branch `docs/project-memory` publicada e PR #3 aberto. O CI do `develop` ficou verde depois do merge do #2.
- **18/12/2026:** PR #3 mergeado, depois de os 2 checks passarem. O registro ficou na branch local `chore/project-memory-sync`.
- **18/12/2026:** plano da Sprint 02 escrito e **aprovado como proposto**.
- **18/12/2026:** Sprint 02 implementada em parte e **pausada a pedido do fundador**.
- **18/12/2026 (madrugada):** Sprint 02 **concluída localmente**, com o fundador dormindo:
  - telas;
  - RPC atômica;
  - revisão de segurança em 4 lentes e endurecimento;
  - 451 unitários, 190 pgTAP e 18 E2E;
  - relatório com capturas;
  - decisões a confirmar.

  Tudo commitado localmente, sem push. Em seguida, plano da Sprint 03 proposto (`SPRINT_03_PLAN.md`) e roadmap atualizado.
- **18/12/2026:** o fundador autorizou o push e o PR.
  - A branch `feature/sprint-02-students` foi publicada, depois de conferir que não havia segredos nem `.env` no diff.
  - O **PR #4** foi aberto para `develop` e vinculado a esta sessão do app.
  - O CI do GitHub passou no PR: os jobs `app` e `database`, no commit `a936afd`.
  - Apareceu o check "Vercel" falhando. Um projeto na Vercel está ligado ao repositório, e a causa provável é a falta das variáveis públicas do Supabase nesse projeto.
  - Localmente, um build sem essas variáveis falha da mesma forma esperada. Os logs da Vercel não foram lidos, porque faltou acesso ao time.
  - O registro está nesta memória e no `docs/DEPLOYMENT.md`.
  - Merge não feito naquele momento: aguardava autorização expressa do fundador.
- **18/12/2026, 10:17 de Brasília:** o fundador autorizou o merge.
  - Os dois jobs do CI passaram no último commit do PR (`9e2d4e8`).
  - O **PR #4** foi mergeado em `develop` com commit de merge (`d197d48`), no padrão dos PRs anteriores, sem apagar a branch.
  - O CI do `develop` passou depois do merge, nos dois jobs.
  - O check da Vercel continuou falhando, provavelmente por falta das variáveis no projeto da Vercel.
  - O `develop` local foi atualizado.
  - Este registro ficou na branch local `chore/project-memory-sync`, que parte do `develop` com o merge, sem push.
- **18/12/2026, manhã:** o fundador aprovou o plano da Sprint 03 "como proposto" e pediu para continuar.
  - Branch local `feature/sprint-03-classes`, a partir de `chore/project-memory-sync`.
  - Um Workflow construiu a camada de banco: migration, seed, tipos, domínio TypeScript, pgTAP 12–15, `db-mirror`, revisão adversarial e correções.
  - Conferido e commitado em partes (`f2608b9` a `ed733a9`), com mais um CHECK de defesa (avulso só presente). Verificado: 518 pgTAP, 853 unitários, typecheck, lint, `db lint`, tipos idênticos ao banco.
- **18/12/2026, 12:15:** o fundador pediu de novo para continuar a Sprint 03. Workflow da camada do app em execução (seção 10A). Esta memória foi atualizada com o estado em andamento.
- **18/12/2026, 12:30:** aviso do fundador: o Supabase e a Vercel da BeltFlow ainda não foram criados, e nada de outras empresas dele pode ser usado. Regra registrada aqui (seções 0, 2, 3 e 11), no `CLAUDE.md`, no `docs/DEPLOYMENT.md` e no contrato dos agentes do Workflow. O trabalho segue 100% local.
- **18/12/2026, 12:50:** o fundador criou o projeto da Vercel (https://beltflow-theta.vercel.app/) e lembrou que **todos os arquivos têm de estar no repositório**. A URL foi conferida por fora (publica o `main`, só com o kit; o app ainda não está lá). Os contratos da Sprint 03 foram copiados para `docs/sprints/sprint-03/`. `DEPLOYMENT.md`, `CLAUDE.md` e esta memória foram atualizados.
