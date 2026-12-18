# BeltFlow — Memória do projeto

> **Para que serve:** é o ponto de retomada. Num chat novo ou depois de um `/clear`, leia este arquivo e o `CLAUDE.md` antes de qualquer coisa.
> **Regra do fundador:** toda vez que algo for construído, mudado ou atualizado, este arquivo é atualizado no fim da tarefa.
> **Última atualização:** 18/12/2026. A memória foi criada depois do merge dos PRs #1 e #2.

---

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

## 3. Ambiente local (máquina do fundador, Windows 11)
- **Repositório:** `C:\Users\lucas\beltflow`, remoto `https://github.com/vertionstack-art/beltflow`.
  - Está **público** por decisão do fundador (D11). Tornar privado antes do piloto com dados reais.
- **Ferramentas:** Node 24.15 com npm, Docker 29 (obrigatório para o Supabase local), GitHub CLI.
  - Adobe Illustrator 2027 e Photoshop 2027 instalados, automatizáveis por COM e ExtendScript.
- **Contas do GitHub CLI:**
  - Ativa: `vertionstack-art` (dona do repositório, permissão de admin).
  - `telesouttax` também está logada, mas só tem leitura no repositório.
- **Supabase local** nas portas **55321 a 55329** (API 55321, banco 55322, Studio 55323, Mailpit 55324).
  - Já existe outro stack do fundador ("vertion_*") nas portas 54321 e 54322. **Não mexer nele.**
- **`.env.local`** existe, é ignorado pelo Git e contém só as chaves padrão do Supabase local.
- **Login de teste local:** `superadmin@beltflow.test` / `BeltFlow2026`. Existe só no seed sintético local.
- **Retomar:**
  1. `npm install`
  2. `npm run db:start`
  3. `npm run db:reset`
  4. `npm run dev`
- **Verificar:** `npm run check`, `npm run test:db`, `npm run test:e2e`.

## 4. Estado do Git e do GitHub
| Branch | Conteúdo | Situação |
|---|---|---|
| `main` | só o kit de planejamento (commit `539f8f4`) | branch padrão do repositório; sem proteção configurada ainda |
| `develop` | Sprint 01 + identidade v3 + memória do projeto (último merge `331457c`) | integração |
| `feature/sprint-01-foundation` | Sprint 01 | **PR #1 mergeado** em 18/12/2026 (`36c6169`) |
| `feature/brand-identity-v3` | identidade v3 | **PR #2 mergeado** em 18/12/2026 (`87f94ac`) |
| `feature/brand-identity-v2` | identidade v2 descartada | só local, nunca publicada (histórico) |
| `docs/project-memory` | esta memória e a regra no CLAUDE.md | **PR #3 mergeado** em 18/12/2026 (`331457c`), CI verde |
| `chore/project-memory-sync` | atualizações desta memória depois do PR #3 | local; incorporada à branch da Sprint 02 |
| `feature/sprint-02-students` | plano da Sprint 02 (e depois a implementação) | local, sem push; **plano aguardando aprovação** |

- **CI** (`.github/workflows/ci.yml`): dois jobs.
  - `app`: lint, typecheck, unit e build.
  - `database`: Supabase local, migrations, pgTAP e `db lint`.
  - Passou nos PRs #1 e #2.
  - Depois do merge do #1, o CI do `develop` foi cancelado porque o push do merge do #2 o substituiu (concorrência do workflow). O CI do merge do #2 no `develop` **passou** (todos os jobs verdes).
- **PRs:** #1, #2 e #3 mergeados. Não há PR aberto.
- **Pendências no GitHub:**
  - Proteção de `main` e `develop` (exigir PR e CI verde).
  - Dependabot e Secret scanning.
  - Decidir quando promover `develop` para `main`.

## 5. Arquitetura implementada (Sprint 01)
- **Stack:** Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 5 strict, Tailwind 4, shadcn/ui (radix-nova), Zod 4, Supabase (`@supabase/ssr` 0.12, Postgres 17), Vitest 5, Playwright 1.66.
- **Particularidades do Next 16:**
  - usa `src/proxy.ts` (não `middleware`);
  - `cacheComponents` desligado (ADR-0003);
  - docs da versão instalada em `node_modules/next/dist/docs/`.
- **Tenant na URL:** `/app/[academySlug]`. O `requireAcademy(slug)` resolve a academia no servidor; sem vínculo, a página dá 404 (ADR-0001).
- **Escrita sensível** só por funções SQL `SECURITY DEFINER` com `search_path=''` (ADR-0002). O cliente nunca envia `academy_id`.
- **Rotas:**
  - `/` landing; `/login`, `/signup`, `/forgot-password`, `/update-password`;
  - `/auth/confirm` (links de e-mail);
  - `/app` (minhas academias), `/app/[slug]`, `/app/[slug]/team`;
  - `/invite/[token]`, `/platform` (Super Admin), `/account`.
- **Código-chave:**
  - Server Actions em `src/features/*/actions.ts`;
  - DAL em `src/lib/auth/session.ts` e `src/lib/data/academies.ts`;
  - permissões em `src/lib/permissions/roles.ts`;
  - validações Zod em `src/lib/validations/schemas.ts`;
  - erros do banco traduzidos em `src/lib/errors.ts`.
- **Cabeçalhos de segurança:** em `next.config.ts`. CSP ainda pendente.

## 6. Banco de dados
- **Migration:** `supabase/migrations/20261218000100_foundation.sql`.
- **Tabelas:** `profiles`, `academies`, `academy_memberships` (papéis owner/admin/instructor/financial; `permissions[]`), `academy_invitations` (token só como hash SHA-256, 7 dias, preso ao e-mail confirmado), `platform_admins`, `audit_logs`.
- **Regras de acesso:**
  - RLS em todas as tabelas.
  - `anon` sem nenhum privilégio.
  - `authenticated` sem INSERT e DELETE direto.
  - Privilégios padrão revogados para tabelas futuras.
- **RPCs:** `create_academy` (só Super Admin; cria a academia e o convite do dono), `create_invitation`, `revoke_invitation`, `get_invitation_preview`, `accept_invitation`, `change_member_role`, `remove_member`, `is_platform_admin`.
- **Matriz de papéis:** owner gerencia admin, instructor e financial; admin gerencia instructor e financial. Ninguém promove a owner nem altera o owner.
- **Testes:** 56 asserções pgTAP em `supabase/tests/database/00–05`. Um teste de sabotagem provou que eles pegam vazamento.
- **Seed:** sintético (`supabase/seed.sql`), só o Super Admin de teste.
- **Configuração local** (`supabase/config.jsonc`): confirmação de e-mail obrigatória, senha com 10 ou mais caracteres e letras e números, redirects em `/auth/confirm**`, `auto_expose_new_tables=false`.
- **Detalhes:** `docs/DATABASE.md` e `docs/SECURITY.md`.

## 7. Identidade visual v3 (oficial)
- **Direção aprovada:** rota **"Fluxo"** com o tema **"Tatame azul"**.
  - A v2 ("f" com nó de faixa) e o pacote original recebido foram descartados.
  - O processo foi refeito do zero com as 21 referências do fundador e 6 skills.
- **Logotipo:** "beltflow" sempre em minúsculas, em **lettering próprio**, sem fonte.
  - O "fl" é um traço contínuo e a barra do "f" cruza por cima da haste.
  - O **símbolo** é o "fl".
- **Cores:**
  - azul tatame `#1B3A6B` (marca) e azul claro `#8FB3EE` (modo escuro);
  - tinta `#0E1726`, noite `#0B1424`, névoa `#F4F6F9`, cinza de texto `#4A5568`.
- **Graduação:** as faixas (branca, azul, roxa, marrom e preta com tarja vermelha) são um sistema funcional, sempre com contorno.
- **Tipografia:** **Manrope** como família única da interface.
- **Grafismo:** a "linha de fluxo".
- **Onde está:**
  - `brand/BRAND.md`: ponto de entrada da marca.
  - Manual: `brand/exports/beltflow-manual-de-marca-v3.pdf`.
  - SVGs: `brand/logo/`.
  - `.ai` e PDF do Illustrator: `brand/exports/ai/` e `brand/exports/pdf/`.
  - PNG: `brand/exports/png/`.
  - Templates: `brand/templates/`. Tokens: `brand/tokens/beltflow-tokens.json`.
  - Estratégia: `brand/strategy/BRIEF.md` e `brand/strategy/DESIGN_PHILOSOPHY.md`.
  - Prancha de conceitos: `brand/concepts/`.
- **Regenerar:** `python brand/scripts/build_v3.py` (geometria em `lettering.py` e `concepts.py`). Para o Illustrator, `brand/scripts/illustrator_export.jsx` via COM no PowerShell.
- **Skill do projeto `beltflow-brand`** (`.claude/skills/beltflow-brand/`). **Use antes de qualquer trabalho visual ou de texto.** Nunca redesenhe o logotipo: use `src/components/brand/logo.tsx`.
- **No app:**
  - tema claro e escuro em `src/app/globals.css`;
  - `favicon.ico`, `icon.svg`, `apple-icon.png`, `manifest.ts`;
  - landing nova em `src/app/page.tsx`.
- **Referências de terceiros:** `brand/references/` é **ignorado pelo Git** (local apenas; tem o moodboard).

## 8. Decisões (resumo, detalhes em `docs/DECISIONS.md`)
- **Do planejamento:**
  - D1: repositório `beltflow`.
  - D3: npm.
  - D4: login por e-mail e senha.
  - D5: no piloto, a academia é criada pelo Super Admin, com convite para o dono.
  - D6: uma membership por academia, com `permissions[]`.
  - D7: Supabase local com Docker.
  - D8: planos pagos (GitHub Pro, Vercel Pro, Supabase Pro) antes do piloto com dados reais.
  - D9: convites na Sprint 01.
  - D10: entrevista com o mestre (pendente).
  - D11: repositório público por enquanto.
- **ADRs:**
  - 0001: tenant na URL.
  - 0002: escrita só por RPC.
  - 0003: `cacheComponents` desligado.
  - 0004: TypeScript 5.
  - 0005: convite por link copiável (sem SMTP).
  - 0006: contraste. Era da identidade antiga; foi superado pela ADR-0008.
  - 0007: portas 5532x.
  - 0008: identidade v3.

## 9. O que já existe para o usuário final
- Cadastro com confirmação de e-mail, login, logout e recuperação de senha.
- O Super Admin cria a academia e gera o convite do dono.
- O dono aceita, convida a equipe e gerencia papéis e remoções.
- Auditoria de todas as mudanças.
- **Ainda não existe:** alunos, turmas, presença, graduação, financeiro, certificados, portais, site, CRM, Intelligence.

## 10. Pendências e riscos
- **Fundador:**
  - D10: entrevista com o mestre. Bloqueia as regras de graduação (Sprint 04) e o baseline OaaS.
  - Busca no INPI e disponibilidade de domínio.
  - Orçamento dos planos pagos (D8).
  - Revisão jurídica: LGPD e dados de menores.
- **Infraestrutura:**
  - Criar `beltflow-dev` no Supabase (região São Paulo) e o projeto na Vercel, seguindo `docs/DEPLOYMENT.md`.
  - SMTP próprio (Resend) antes do piloto.
  - CSP.
  - Rate limiting das ações.
  - Proteção de branches.
  - Repositório privado antes do piloto.
- **Marca:**
  - Fotografia real da academia piloto, com autorização de imagem.
  - Prova de bordado do patch em 50 e 80 mm.
  - CMYK e Pantone na prova de cor da gráfica.
  - Mockups no Photoshop dependem de fotos aprovadas.

## 11. Próximo passo
**Planejamento da Sprint 02 pronto e aguardando aprovação:** `docs/sprints/SPRINT_02_PLAN.md`. Ele tem o modelo de dados, as permissões, as regras, as telas, os critérios, os testes e 9 decisões (D-S2-1 a D-S2-9) com recomendação. Não implementar antes da aprovação.

**Sprint 02:** configurações da academia (fuso horário), alunos, professores e responsáveis. Segue o mesmo padrão: RLS, testes pgTAP negativos entre academias, Zod, e React Hook Form onde houver formulário complexo.

Antes de começar, apresentar plano e critérios de aceitação e **esperar aprovação**.

## 12. Histórico de atualizações desta memória
- **18/12/2026:** criação. A Sprint 01 e a identidade v3 estão mergeadas em `develop`. A regra de memória foi registrada no `CLAUDE.md`.
- **18/12/2026:** branch `docs/project-memory` publicada e PR #3 aberto. O CI do `develop` ficou verde depois do merge do #2.
- **18/12/2026:** PR #3 mergeado, depois de os 2 checks passarem. Esta atualização fica na branch local `chore/project-memory-sync`.
- **18/12/2026:** plano da Sprint 02 escrito (`docs/sprints/SPRINT_02_PLAN.md`) na branch `feature/sprint-02-students`. Aguarda aprovação.
