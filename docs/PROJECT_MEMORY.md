# BeltFlow — Memória do projeto

> **Para que serve:** é o ponto de retomada. Num chat novo ou depois de um `/clear`, leia este arquivo e o `CLAUDE.md` antes de qualquer coisa.
> **Regra do fundador:** toda vez que algo for construído, mudado ou atualizado, este arquivo é atualizado no fim da tarefa.
> **Última atualização:** 18/12/2026. A Sprint 02 foi **pausada a pedido do fundador** no meio da implementação.

---

## 0. Onde paramos (leia primeiro)
- **Em andamento:** Sprint 02 (alunos, responsáveis, professores e configurações). Plano aprovado "como proposto" em 18/12/2026, com as decisões D-S2-1 a D-S2-9 conforme a recomendação.
- **Pausada:** a pedido do fundador. O trabalho está commitado na branch **local** `feature/sprint-02-students`, **sem push**.
- **Pronto:**
  - banco completo (migration, RLS, RPCs, Storage), com 116 testes de banco verdes;
  - seed de demonstração;
  - camada de dados, validações e Server Actions;
  - parte da interface: navegação e lista de alunos; o componente do formulário de aluno existe, mas ainda nenhuma página o usa.
- **Falta:**
  - as outras telas: cadastro, ficha, edição, responsáveis, professores e configurações;
  - testes unitários e E2E da sprint;
  - revisão de segurança, documentação e relatório.
- **Detalhes e ordem exata para continuar:** seção 10.
- **Frase pronta para um chat novo:**
  > "Leia o `CLAUDE.md` e o `docs/PROJECT_MEMORY.md` do projeto BeltFlow em `C:\Users\lucas\beltflow` e continue a Sprint 02 de onde parou, seguindo a seção 10 da memória."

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
- **Proibido sempre:** segredos no chat ou no repositório, dados reais de alunos em IA, funcionalidade fictícia, botão inerte.
- **Graduação:** sempre aprovada por humano autorizado.
- **Commits:** pequenos, migrations versionadas, `develop` para integração, feature branches.
- **Memória:** atualizar este arquivo a cada mudança (pedido de 18/12/2026).
- **Qualidade:** o fundador valoriza qualidade de nível profissional e quer ver evidência (testes, prints), não promessa.
- **Ritmo:** o fundador às vezes pede "pause" e quer a memória completa antes de seguir. Nesse caso, pare, verifique o estado real, atualize este arquivo e commite localmente.

## 3. Ambiente local (máquina do fundador, Windows 11)
- **Repositório:** `C:\Users\lucas\beltflow`, remoto `https://github.com/vertionstack-art/beltflow`.
  - Está **público** por decisão do fundador (D11). Tornar privado antes do piloto com dados reais.
- **Ferramentas:** Node 24.15 com npm, Docker 29 (obrigatório para o Supabase local), GitHub CLI, Python 3.14 (geradores da marca).
  - Adobe Illustrator 2027 e Photoshop 2027 instalados, automatizáveis por COM e ExtendScript.
- **Contas do GitHub CLI:**
  - Ativa: `vertionstack-art` (dona do repositório, permissão de admin).
  - `telesouttax` também está logada, mas só tem leitura no repositório.
- **Supabase local** nas portas **55321 a 55329** (API 55321, banco 55322, Studio 55323, Mailpit 55324).
  - Já existe outro stack do fundador ("vertion_*") nas portas 54321 e 54322. **Não mexer nele.**
- **`.env.local`** existe, é ignorado pelo Git e contém só as chaves padrão do Supabase local.
- **Logins de teste**, só no seed local, todos com a senha `BeltFlow2026`:
  - `superadmin@beltflow.test`: Super Admin da plataforma.
  - Academia Demo (`/app/academia-demo`): `demo.dono@`, `demo.admin@`, `demo.professor@` e `demo.financeiro@beltflow.test`.
- **Retomar o ambiente:**
  1. `git switch feature/sprint-02-students`
  2. `npm install` (a Sprint 02 adicionou `react-hook-form` e `@hookform/resolvers`)
  3. `npm run db:start`
  4. `npm run db:reset` (aplica as 2 migrations e o seed de demonstração)
  5. `npm run dev`
- **Verificar:** `npm run check` (lint, typecheck, unit e build), `npm run test:db`, `npm run test:e2e`.

## 4. Estado do Git e do GitHub
| Branch | Conteúdo | Situação |
|---|---|---|
| `main` | só o kit de planejamento (commit `539f8f4`) | branch padrão do repositório; sem proteção configurada |
| `develop` | Sprint 01 + identidade v3 + memória do projeto (último merge `331457c`) | integração |
| `feature/sprint-01-foundation` | Sprint 01 | **PR #1 mergeado** em 18/12/2026 (`36c6169`) |
| `feature/brand-identity-v3` | identidade v3 | **PR #2 mergeado** em 18/12/2026 (`87f94ac`) |
| `docs/project-memory` | criação desta memória e da regra no CLAUDE.md | **PR #3 mergeado** em 18/12/2026 (`331457c`) |
| `chore/project-memory-sync` | registro do merge do PR #3 nesta memória (`a054674`) | local; já está dentro da branch da Sprint 02 |
| `feature/sprint-02-students` | plano + implementação parcial da Sprint 02 | **local, sem push**, Sprint 02 pausada |
| `feature/brand-identity-v2` | identidade v2 descartada | só local, nunca publicada (histórico) |

- **CI** (`.github/workflows/ci.yml`): dois jobs.
  - `app`: lint, typecheck, unit e build.
  - `database`: Supabase local, migrations, pgTAP e `db lint`.
  - Passou nos PRs #1, #2 e #3.
  - Passou no `develop` depois do merge do #2. O run do merge do #1 aparece como cancelado só porque o push seguinte o substituiu.
- **PRs:** #1, #2 e #3 mergeados. Não há PR aberto. A Sprint 02 ainda não tem PR.
- **Pendências no GitHub:**
  - Proteção de `main` e `develop`.
  - Dependabot e Secret scanning.
  - Decidir quando promover `develop` para `main`.

## 5. Arquitetura
- **Stack:** Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 5 strict, Tailwind 4, shadcn/ui (radix-nova), Zod 4, React Hook Form 7.93 (Sprint 02), Supabase (`@supabase/ssr` 0.12, Postgres 17), Vitest 5, Playwright 1.66.
- **Particularidades do Next 16:**
  - usa `src/proxy.ts` (não `middleware`);
  - `cacheComponents` desligado (ADR-0003);
  - docs da versão instalada em `node_modules/next/dist/docs/`;
  - os tipos das rotas (`PageProps<"/rota">`) são gerados por `next typegen`, que o `npm run typecheck` já roda antes do `tsc`.
- **Tenant na URL:** `/app/[academySlug]`. O `requireAcademy(slug)` resolve a academia e o papel (`membership.role`) no servidor; sem vínculo, a página dá 404 (ADR-0001).
- **Escrita sensível** só por funções SQL `SECURITY DEFINER` com `search_path=''` (ADR-0002). O cliente nunca envia `academy_id`.
- **Rotas existentes:**
  - `/` landing; `/login`, `/signup`, `/forgot-password`, `/update-password`;
  - `/auth/confirm` (links de e-mail);
  - `/app` (minhas academias), `/app/[slug]` (início), `/app/[slug]/team`;
  - **`/app/[slug]/students`** (Sprint 02);
  - `/invite/[token]`, `/platform` (Super Admin), `/account`.
- **Código-chave:**
  - Server Actions em `src/features/*/actions.ts` (auth, team, platform, invitations, account, **students**, **academy**);
  - DAL em `src/lib/auth/session.ts`, `src/lib/data/academies.ts` e **`src/lib/data/students.ts`**;
  - permissões em `src/lib/permissions/roles.ts` (Sprint 02: objeto `can.*` e `allowedStatusTargets`);
  - validações Zod em `src/lib/validations/schemas.ts` e **`students.ts`**;
  - domínio de alunos em **`src/lib/students/domain.ts`** (rótulos, faixas com hex, idade e fuso, formatadores, texto de ciência);
  - erros do banco traduzidos em `src/lib/errors.ts`;
  - helper `sqlNullable()` em `src/lib/forms.ts`. O Supabase tipa todo argumento de RPC como obrigatório, mesmo quando o SQL aceita NULL.
- **Cabeçalhos de segurança:** em `next.config.ts`. CSP ainda pendente.

## 6. Banco de dados
- **Migrations:**
  - `supabase/migrations/20261218000100_foundation.sql` (Sprint 01);
  - `supabase/migrations/20261219000100_students.sql` (Sprint 02; aplicada só no banco local).
- **Tabelas da Sprint 01:** `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`.
- **Tabelas da Sprint 02:**
  - `academy_settings`: fuso BR, telefone, cidade, UF; criada automaticamente com a academia.
  - `academy_counters`: matrícula sequencial; sem acesso direto.
  - `students`: status `experimental`, `active`, `on_leave`, `inactive`, `cancelled`; matrícula única por academia; `declared_belt` e `declared_degree`; `photo_path`; registro de ciência (`data_notice_*`); `archived_at`; `search_name` sem acento.
  - `student_status_events`: imutável, até para o superusuário. É a base de retenção e coortes.
  - `student_notes`: privadas; o financeiro não lê.
  - `guardians`: exige telefone ou e-mail.
  - `student_guardians`: chaves compostas com `academy_id`, o que impede vínculo entre academias até por SQL direto.
  - `instructors`: com ou sem login; ligação opcional a um membro da equipe da mesma academia.
- **Enums novos:** `student_status`, `guardian_relationship`, `belt_color` (20 faixas, adulto e infantil, padrão IBJJF).
- **Extensões:** `unaccent` e `pg_trgm` (busca sem acento com índice GIN).
- **RPCs da Sprint 02:**
  - `create_student`: gera a matrícula, grava o evento inicial e bloqueia menor ativo;
  - `update_student`, `change_student_status`, `set_student_archived`, `set_student_photo`, `add_student_note`;
  - `create_guardian`, `update_guardian`, `link_guardian`, `unlink_guardian`;
  - `save_instructor`, `update_academy_settings`.
- **Regras no banco:**
  - Menor de 18 anos (no fuso da academia) só fica `active` com responsável legal vinculado, e não se desvincula o único responsável de um menor ativo.
  - Data de nascimento não pode estar no futuro.
  - O registro de ciência é obrigatório.
  - O professor não cancela nem reativa aluno cancelado.
  - Aluno arquivado não muda de status.
- **Storage:** bucket **privado** `student-photos`, com até 2 MB e JPEG, PNG ou WebP. O caminho é `academy_id/student_id/arquivo`. Só dono, admin e professor da academia leem e escrevem; o financeiro e outras academias não veem.
- **Matriz de papéis da Sprint 01:** owner gerencia admin, instructor e financial; admin gerencia instructor e financial.
- **Testes:** **116 asserções pgTAP** em `supabase/tests/database/00–09`, todas verdes.
  - 56 da Sprint 01.
  - 60 da Sprint 02: `06` isolamento, `07` papéis, `08` regras, `09` fotos.
  - Os testes de sabotagem (policy aberta, trava do menor desligada) foram detectados nas duas sprints.
- **Seed** (`supabase/seed.sql`, 100% fictício): Super Admin, mais a Academia Demo com 4 usuários de equipe, 30 alunos (21 ativos, 10 menores com responsável) e 3 professores.
- **Configuração local** (`supabase/config.jsonc`): confirmação de e-mail obrigatória, senha forte, redirects em `/auth/confirm**`, `auto_expose_new_tables=false`.
- **Detalhes:** `docs/DATABASE.md` e `docs/SECURITY.md`. Os dois ainda **não** foram atualizados com a Sprint 02 (item pendente).

## 7. Identidade visual v3 (oficial)
- **Direção aprovada:** rota **"Fluxo"** com o tema **"Tatame azul"**. A v2 e o pacote original recebido foram descartados.
- **Logotipo:** "beltflow" sempre em minúsculas, em **lettering próprio**, sem fonte. O "fl" é um traço contínuo e é também o **símbolo**.
- **Cores:**
  - azul tatame `#1B3A6B` e azul claro `#8FB3EE` (modo escuro);
  - tinta `#0E1726`, noite `#0B1424`, névoa `#F4F6F9`, cinza de texto `#4A5568`.
- **Graduação:** as faixas são um sistema funcional, sempre com contorno. O componente é `BeltChip`.
- **Tipografia:** **Manrope**, família única. **Grafismo:** "linha de fluxo".
- **Onde está:**
  - `brand/BRAND.md`;
  - manual em `brand/exports/beltflow-manual-de-marca-v3.pdf`;
  - SVGs em `brand/logo/`;
  - `.ai` e PDF do Illustrator em `brand/exports/ai/` e `brand/exports/pdf/`;
  - PNG, templates e tokens;
  - estratégia em `brand/strategy/`.
- **Regenerar:** `python brand/scripts/build_v3.py`. Para o Illustrator, `brand/scripts/illustrator_export.jsx` via COM.
- **Skill do projeto `beltflow-brand`** (`.claude/skills/beltflow-brand/`). **Use antes de qualquer tela ou texto.**
  - Sem rótulos em caixa-alta espaçada, sem ponto médio como separador, sem palavra do título pintada de outra cor.
  - Status sempre com ícone e texto.
  - Nunca redesenhe o logo: use `src/components/brand/logo.tsx`.
- **Referências de terceiros:** `brand/references/` é **ignorado pelo Git** (local apenas).

## 8. Decisões (resumo, detalhes em `docs/DECISIONS.md`)
- **Do planejamento:**
  - D1: repositório `beltflow`.
  - D3: npm.
  - D4: login por e-mail e senha.
  - D5: no piloto, a academia é criada pelo Super Admin, com convite para o dono.
  - D6: uma membership por academia, com `permissions[]`.
  - D7: Supabase local com Docker.
  - D8: planos pagos antes do piloto com dados reais.
  - D9: convites na Sprint 01.
  - D10: entrevista com o mestre (pendente).
  - D11: repositório público por enquanto.
- **ADRs:**
  - 0001: tenant na URL.
  - 0002: escrita só por RPC.
  - 0003: `cacheComponents` desligado.
  - 0004: TypeScript 5.
  - 0005: convite por link copiável.
  - 0006: contraste, superado pela 0008.
  - 0007: portas 5532x.
  - 0008: identidade v3.
- **Sprint 02** (aprovadas em 18/12/2026 como recomendado; **ainda não escritas no `DECISIONS.md`**):
  - D-S2-1: o professor vê todos os alunos (reavaliar na Sprint 03).
  - D-S2-2: dono, admin e professor cadastram alunos; o financeiro só lê.
  - D-S2-3: "interessado" fica para o CRM, fora dos status do aluno.
  - D-S2-4: menor de 18 só ativo com responsável legal.
  - D-S2-5: sem CPF, RG, dados médicos, gênero e endereço do aluno.
  - D-S2-6: faixa e grau declarados no cadastro até a Sprint 04.
  - D-S2-7: foto privada e opcional já nesta sprint.
  - D-S2-8: importação de planilha só antes do piloto, depois da entrevista.
  - D-S2-9: registro mínimo de ciência de uso dos dados, com texto **provisório** até a revisão jurídica.
- **Ajuste de implementação comunicado ao fundador:** o financeiro lê todas as colunas do cadastro do aluno, inclusive a data de nascimento. Permissão por coluna no Postgres vale por perfil de banco, não por papel do app. Observações e fotos seguem protegidas (tabela e bucket separados). Registrar no `DECISIONS.md` e no `SECURITY.md`.

## 9. O que já existe para o usuário final
- **Sprint 01:**
  - Cadastro com confirmação de e-mail, login e recuperação de senha.
  - O Super Admin cria a academia e o convite do dono.
  - O dono convida a equipe e gerencia papéis.
  - Auditoria.
- **Sprint 02, parcial e só na branch local:**
  - Menu da academia: Início, Alunos, Professores, Equipe, e Configurações para dono e admin.
  - Lista de alunos com busca sem acento (também por matrícula), filtro por status, paginação, arquivados e estados vazios.
  - **Ainda não há telas** de cadastro, ficha, edição, responsáveis, professores e configurações. Os links "Professores" e "Configurações" do menu levam a páginas que **ainda não existem** (404). É o primeiro bloco a fazer.
- **Ainda não existe:** turmas, presença, graduação, financeiro, certificados, portais, site, CRM, Intelligence.

## 10. Sprint 02: estado detalhado e como continuar
**Plano aprovado:** `docs/sprints/SPRINT_02_PLAN.md`, com o modelo, as permissões, as regras, as telas, os 12 critérios de aceitação e os testes.

### Pronto
1. Migration `20261219000100_students.sql` com tabelas, enums, extensões, RLS, grants, RPCs, auditoria, eventos imutáveis e Storage com policies.
2. pgTAP `06` a `09`: 60 asserções, mais as 56 antigas, total 116, todas verdes. Sabotagem detectada.
3. Seed da Academia Demo (logins na seção 3).
4. Tipos regenerados (`src/types/database.ts`). Dependências `react-hook-form` e `@hookform/resolvers` instaladas (aceitam Zod 4).
5. Domínio, validações e DAL:
   - `src/lib/students/domain.ts`;
   - `src/lib/validations/students.ts`;
   - `src/lib/data/students.ts`: configurações, lista com busca e paginação, ficha com responsáveis, eventos, observações e URL assinada da foto, responsáveis, professores e membros ligáveis.
6. Permissões (`can.*`, `allowedStatusTargets`) e mensagens de erro novas em `errors.ts`.
7. Server Actions:
   - `src/features/students/actions.ts`: criar, editar, mudar status, arquivar, observação, foto (enviar e remover), responsável (criar e vincular, vincular existente, desvincular, editar);
   - `src/features/academy/actions.ts`: configurações e salvar professor.
8. Componentes:
   - `ui/native-select.tsx`;
   - `forms/select-field.tsx` (`SelectField`, `CheckboxField`);
   - `students/belt-chip.tsx`, `students/status-badge.tsx`;
   - `students/student-form.tsx`: cadastro e edição com React Hook Form; aviso de menor de idade; seletor de grau limitado pela faixa.
9. Páginas: `app/app/[academySlug]/layout.tsx` (menu novo) e `app/app/[academySlug]/students/page.tsx` (lista).
10. Ajustes de marca: ponto médio removido da equipe e do título da aba (agora `%s | BeltFlow`).

### Verificação no momento da pausa
- `npm run test:db`: 116 de 116 verdes.
- Typecheck: limpo, depois de `next typegen`.
- Lint: **1 aviso** em `src/components/students/student-form.tsx`. O `watch()` do React Hook Form aparece dentro do `onSubmit` (regra `react-hooks/incompatible-library`). Correção: trocar por `form.getValues("status")`.
- Build e E2E **não** foram rodados depois das mudanças da Sprint 02.

### Falta, nesta ordem
1. Corrigir o aviso de lint acima.
2. Páginas:
   - `students/new`: usa `StudentForm` com `createStudentAction.bind(null, slug)`; `notFound()` se não `can.editStudents`.
   - `students/[studentId]`: ficha com:
     - foto ou iniciais, matrícula, idade e status;
     - mudar status com `allowedStatusTargets` e motivo;
     - arquivar e desarquivar (dono e admin);
     - responsáveis: vincular existente e criar+vincular (dono e admin), desvincular, editar;
     - observações (esconder para o financeiro);
     - histórico de eventos (com `formatDateTimeBR` no fuso da academia);
     - registro de ciência (versão e data).
   - `students/[studentId]/edit`: `StudentForm` em modo edição.
   - `guardians/[guardianId]/edit?from=…`: editar responsável.
   - `instructors`: lista, cadastro e edição (com `<details>`), ligação a um membro (`listLinkableMembers`), ativo ou inativo.
   - `settings`: nome, fuso, telefone, cidade e UF; só dono e admin, senão 404.
   - Início da academia: incluir o card "Alunos ativos" e o atalho "Cadastrar aluno".
3. Testes unitários (Vitest):
   - `validations/students.ts`;
   - `domain.ts` (`ageOn`, `isMinor`, `todayIn`, `maxDegree`, `formatPhoneBR`, `normalizeSearch`);
   - `can.*` e `allowedStatusTargets`, espelhando o SQL.
4. E2E (Playwright, logins `demo.*`):
   - o professor cadastra um menor como experimental;
   - o dono vincula o responsável e ativa;
   - o financeiro não vê observações nem foto;
   - a busca sem acento funciona;
   - as telas cabem em 375 px.
5. Revisão de segurança:
   - fotos (caminho, tipo, tamanho, remoção da antiga);
   - mensagens de erro;
   - nenhuma chave secreta.
6. Documentação:
   - `DATABASE.md`, `SECURITY.md` e `DECISIONS.md` (D-S2-1..9 e o ajuste do financeiro);
   - `CHANGELOG` (0.3.0);
   - relatório `docs/sprints/SPRINT_02.md`;
   - `CLAUDE.md` e esta memória.
7. Rodar `npm run check`, `npm run test:db` e `npm run test:e2e`, depois commitar e **pedir autorização** para o push e o PR para `develop`.

### Armadilhas já descobertas (não repetir)
- **Funções criadas depois do `revoke execute on all functions`:** numa migration, toda função criada depois desse comando precisa de `revoke execute ... from public, anon` explícito. Os privilégios padrão não cobriram a `private.photo_academy`, e o teste `01_rls_baseline` pegou.
- **E-mails do seed:** não podem repetir os dos testes pgTAP. Os testes usam `dono@`, `admin@`, `professor@`; o seed usa `demo.*@`.
- **Rotas novas:** é preciso rodar `next typegen` antes do `tsc` (o script `typecheck` já faz isso).
- **Padrão de formulário com React Hook Form:**
  - o `<form>` tem `action={formAction}` (do `useActionState`);
  - no `onSubmit`: `preventDefault()`, depois `form.handleSubmit(() => startTransition(() => formAction(new FormData(formRef.current))))`;
  - o servidor sempre revalida.
- **`<select>` nativo** (`NativeSelect`): abre o seletor do celular e funciona com FormData.
- **Fuso da academia:** em `academy_settings.timezone`. Idade e "hoje" usam esse fuso (`todayIn`).

## 11. Pendências e riscos do projeto
- **Fundador:**
  - D10: entrevista com o mestre. Pode mudar status, faixas e a regra do menor, e bloqueia a graduação (Sprint 04) e o baseline OaaS.
  - Busca no INPI e disponibilidade de domínio.
  - Orçamento dos planos pagos (D8).
  - Revisão jurídica: LGPD, dados de menores e o texto de ciência (D-S2-9).
- **Infraestrutura:**
  - Criar `beltflow-dev` no Supabase (região São Paulo) e o projeto na Vercel (`docs/DEPLOYMENT.md`).
  - SMTP próprio.
  - CSP.
  - Rate limiting das ações.
  - Proteção de branches.
  - Repositório privado antes do piloto.
- **Marca:**
  - Fotografia real com autorização de imagem.
  - Prova de bordado do patch.
  - CMYK e Pantone na gráfica.
  - Mockups no Photoshop.
- **Prazo:** a janela do roadmap 01–07/01 cobre as Sprints 02 e 03.

## 12. Histórico de atualizações desta memória
- **18/12/2026:** criação. A Sprint 01 e a identidade v3 estão mergeadas em `develop`. A regra de memória foi registrada no `CLAUDE.md`.
- **18/12/2026:** branch `docs/project-memory` publicada e PR #3 aberto. O CI do `develop` ficou verde depois do merge do #2.
- **18/12/2026:** PR #3 mergeado, depois de os 2 checks passarem. O registro ficou na branch local `chore/project-memory-sync`.
- **18/12/2026:** plano da Sprint 02 escrito e **aprovado como proposto**.
- **18/12/2026:** Sprint 02 implementada em parte e **pausada a pedido do fundador**: banco, testes, seed, servidor, menu, lista e formulário. Memória reescrita por completo, com o bloco "Onde paramos" e o passo a passo da seção 10. Commit local, sem push.
