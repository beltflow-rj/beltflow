# Sprint 01 — Fundação · Relatório
**Período:** 18/12/2026 · **Branch:** `feature/sprint-01-foundation` (local, sem push) · **Status:** concluída localmente, aguardando aprovação do fundador.

## Objetivo
Login, criação de academia, papéis e isolamento entre academias comprovado por testes.

## Critérios de aceitação
| Critério | Status | Evidência |
|---|---|---|
| Cadastro, confirmação de e-mail (local), login e logout | ✅ | E2E `foundation.spec.ts` (e-mail real via Mailpit) |
| Criação de academia com dono em transação | ✅ (ajustado por D5) | `create_academy` + `accept_invitation`; pgTAP 04, E2E |
| Usuário A não lê nem escreve dados de B, mesmo com UUIDs | ✅ | pgTAP `02_tenant_isolation.sql` |
| Anônimo sem acesso a tabelas privadas | ✅ | pgTAP 01 e 02; E2E redirect |
| Membro não altera o próprio papel; admin não transfere/eleva | ✅ | pgTAP `03_roles.sql` |
| Membro removido perde acesso imediatamente | ✅ | pgTAP 03 |
| `academy_id` do cliente ignorado/rejeitado | ✅ | pgTAP 02 (`forbidden`); ações usam `requireAcademy` |
| RLS em 100% das tabelas | ✅ | pgTAP 01; `supabase db lint` sem erros |
| Lint, typecheck, testes, build | ✅ local / ⏳ CI | `npm run check`; CI criado mas **não executado** (sem push) |
| Responsivo 375px+ e desktop | ✅ | E2E `responsive.spec.ts` (Pixel 7) + inspeção visual |
| Nenhum segredo no repositório; `.env.example` atualizado | ✅ | varredura de segredos; `.env.local` ignorado |
| Documentação e relatório | ✅ | este arquivo + docs atualizados |

## Testes executados (resultado final)
- `npm run lint` — 0 problemas · `npm run typecheck` — ok · `npm run build` — ok (13 rotas)
- `npm run test` — **44/44** (schemas Zod, open redirect, matriz de papéis)
- `npm run test:db` — **56/56** asserções pgTAP em 6 arquivos
- `npm run test:e2e` — **6/6** (desktop + celular)
- Teste de sabotagem: policy de academias trocada por `using (true)` + grant para `anon` → 6 falhas detectadas; restaurado → verde.
- `npm audit --omit=dev` — 0 vulnerabilidades · `supabase db lint` (public, private) — sem erros.

## Arquivos principais
- Banco: `supabase/migrations/20261218000100_foundation.sql`, `supabase/seed.sql`, `supabase/tests/database/00–05`, `supabase/config.jsonc`
- App: `src/proxy.ts`, `src/lib/{env,errors,forms}.ts`, `src/lib/supabase/*`, `src/lib/auth/session.ts`, `src/lib/data/academies.ts`, `src/lib/permissions/roles.ts`, `src/lib/validations/schemas.ts`, `src/features/*/actions.ts`, `src/app/**`, `src/components/{app,brand,forms}/*`, `src/components/copy-field.tsx`
- Qualidade: `vitest.config.mts`, `playwright.config.ts`, `tests/unit/*`, `tests/e2e/*`, `.github/workflows/ci.yml`, `eslint.config.mjs`, `.prettierrc.json`
- Docs: `CLAUDE.md`, `README.md`, `docs/{DECISIONS,DATABASE,SECURITY,ARCHITECTURE,DEPLOYMENT,DESIGN_SYSTEM,ROADMAP,CHANGELOG}.md`

## Dependências adicionadas
Produção: `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `server-only`, `radix-ui`, `lucide-react`, `class-variance-authority`, `cn` (utilitário oficial do shadcn — verificado), `tw-animate-css`, `shadcn` (CSS base).
Desenvolvimento: `supabase` (CLI), `vitest`, `@playwright/test`, `prettier`, `prettier-plugin-tailwindcss`, `@types/node@24`.
Adiado de propósito: React Hook Form (Sprint 02, formulários complexos), Recharts (Sprint 05).

## Problemas encontrados e como foram resolvidos
1. Portas 54321/54322 ocupadas por outro stack Supabase da máquina → BeltFlow usa 55320–55329 (ADR-0007). Nenhum container existente foi tocado.
2. `create-next-app` ativou Cache Components → desativado (ADR-0003).
3. Conflito `@types/node` 20 × Vitest 5 → tipos alinhados ao Node 24.
4. Links de confirmação com `?next=` não casavam com a allow-list exata → padrão `.../auth/confirm**`.
5. Papel padrão do convite era "Financeiro" (último da lista) — detectado pelo E2E → padrão "Professor".
6. Lacuna: tabelas futuras no Supabase remoto nasceriam expostas → `alter default privileges` na migration + teste.

## Riscos identificados
- **Push bloqueado:** conta local sem permissão de escrita no GitHub (D2). CI nunca rodou no GitHub.
- **Repositório público (D11):** cuidado redobrado com segredos e dados; tornar privado antes do piloto.
- Sem SMTP próprio: produção não envia e-mails de confirmação em volume (limite do Supabase).
- CSP e rate limiting de ações ainda não implementados.
- Cronograma: Sprint 02 cai na semana de Natal.
- Entrevista com o mestre (D10) bloqueia as regras de graduação (Sprint 04).

## Fora do escopo / não feito
- Push, PR, merge e deploy (dependem de autorização e do acesso ao GitHub).
- Projetos Supabase/Vercel remotos (passo a passo em `docs/DEPLOYMENT.md`).
- Transferência de propriedade da academia; suspensão de academia bloqueando acesso; alternância manual de tema.

## Próximos passos
1. Fundador: dar permissão de escrita no GitHub; aprovar o push de `main`/`develop`/feature e abrir o PR para `develop`.
2. Fundador: criar `beltflow-dev` no Supabase e o projeto na Vercel (sem dados reais) seguindo `DEPLOYMENT.md`.
3. Sprint 02 (após aprovação): configurações da academia (timezone), alunos, professores, responsáveis, com o mesmo padrão de RLS + pgTAP.
