# Sprint 07a — Portais do aluno e do responsável: contrato entre as frentes

**A especificação** é `docs/sprints/SPRINT_07_PLAN.md`. Ela foi aprovada pelo fundador em 19/12/2026, com todas as decisões da seção 11 como recomendadas. Para a 07a valem:
- as seções 3 (3.1 a 3.4) e 5 ("07a");
- a seção 6 (as linhas da 07a);
- as seções 7 e 8 ("07a");
- a seção 9, com P1 a P10, G1 e G2.

**Branch:** `feature/sprint-07a-portals`, na pasta principal. Ela é a `feature/design-v2`, que fica em cima da 06a, com a 06b mergeada localmente.
**Visual:** o design v2 claro (`docs/design/DESIGN_V2.md` e as peças de `src/components/app/**`). O portal segue a referência `ref-v2-04` (pílulas no topo).

## Nomes fixados (todas as frentes usam estes)
- **Migration:** `supabase/migrations/20261226000100_portal.sql`. Se precisar, há mais migrations a seguir, `000200` e assim por diante.
- **Tabela e colunas:**
  - a tabela nova `portal_invitations`;
  - as colunas novas `student_guardians.verified_by` e `verified_at`;
  - os índices únicos parciais em `students.profile_id` e `guardians.profile_id`.
- **Função de acesso:** `private.portal_can_see_student(p_academy_id, p_student_id)`.
- **RPCs da equipe:**
  - `create_portal_invitation(p_academy_id, p_kind, p_target_id)` → `{invitation_id, token}`. O token é devolvido uma vez só;
  - `revoke_portal_invitation(p_invitation_id)`;
  - `revoke_portal_access(p_academy_id, p_kind, p_target_id)`;
  - `verify_guardian_link(p_student_id, p_guardian_id)`.
- **RPCs do convite:** `get_portal_invitation_preview(p_token)` e `accept_portal_invitation(p_token, p_terms_version)`.
- **RPCs do portal (leitura):**
  - `portal_contexts()`;
  - `portal_overview(p_academy_slug, p_student_id)`;
  - `portal_graduations(...)`;
  - `portal_attendance(p_academy_slug, p_student_id, p_from, p_to)`;
  - `portal_invoices(...)`;
  - `portal_certificates(...)`;
  - `portal_certificate_snapshot(p_academy_slug, p_certificate_id)`;
  - `portal_schedule(...)`.
  - O portal recebe o **slug**, e a RPC resolve a academia.
- **Chaves de erro:** as da seção 7, item 9, traduzidas em `src/lib/errors.ts`.
- **Permissões TS:**
  - `can.managePortalAccess` (dono e admin);
  - `can.seePortalAccess` (dono, admin e professor);
  - `can.verifyGuardianLink` (dono e admin).
  - O portal **não** usa a matriz da equipe: usa `requirePortal(slug)` em `src/lib/auth/portal.ts`.
- **Rotas:**
  - `/portal` e `/portal/[academySlug]` (Início);
  - `/portal/[academySlug]/{graduacao,frequencia,mensalidades,certificados,horarios}`;
  - a rota do PDF `/portal/[academySlug]/certificados/[certificateId]/pdf`;
  - `/invite/portal/[token]`.
  - O responsável escolhe o filho por `?aluno=<id>`, conferido no banco.
- **Seed:**
  - `demo.aluno@beltflow.test`;
  - `demo.responsavel@beltflow.test`;
  - os outros casos da seção 5 do plano.
  - As idades são calculadas a partir de `current_date`, e a senha é `BeltFlow2026`.

## Frentes e donos de arquivos
| Frente | Arquivos | Observações |
|---|---|---|
| **BANCO** | `supabase/**`, `scripts/pgtap-sabotage.mjs`, `scripts/db-mirror-mutations.mjs`, `src/types/database.ts`, `docs/DATABASE.md` | **Única que roda `db:reset`, `test:db` e os scripts do banco.** Commit cedo da migration e dos tipos, porque as outras frentes dependem deles. Precisa pôr as tabelas novas no mapa de campos do histórico (06b), com o teste estático |
| **APP** | `src/lib/auth/portal.ts`, `src/lib/data/portal.ts`, `src/lib/data/portal-access.ts` (o lado da equipe), `src/features/portal/**` (actions do convite, do aceite, da revogação e da conferência), a rota do PDF do portal, `src/lib/permissions/roles.ts`, `tests/unit/db-mirror.test.ts`, `src/lib/errors.ts`, `proxy.ts` (barrar anônimos em `/portal`), `tests/unit/portal-*.test.ts` | Escreve contra os nomes acima, antes de os tipos chegarem |
| **TELAS-PORTAL** | `src/app/portal/**`, `src/app/invite/portal/**`, `src/components/portal/**` | Pílulas no topo, Beltinho, mobile primeiro. Usa as funções da APP pelos nomes do contrato. O redirecionamento depois do login (quem só tem portal vai para `/portal`) fica com a APP, em `src/lib/auth/*` e na página `/app` |
| **TELAS-EQUIPE** | `src/components/portal-access/**`; a seção "Acesso ao portal" na ficha do aluno e na do responsável; o filtro "Acesso ao portal" na lista de alunos; a tela do histórico de alterações da 06b (`src/app/app/[academySlug]/settings/history/**` e `src/components/audit/**`) passada para o visual v2 | Mudanças pontuais nas páginas de alunos e responsáveis |
| **COORDENADOR** | Integração, `npm run check`, E2E (`tests/e2e/portal*.spec.ts`, escritos por uma frente E2E depois), revisões, relatório `docs/sprints/SPRINT_07A.md`, CHANGELOG, DECISIONS e memória | |

**Regras comuns:**
- Ninguém roda build, E2E nem servidor, fora o coordenador. O BANCO é o único que usa o banco.
- Commits pequenos em inglês, terminando em "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>", só com `git add <seus arquivos>`.
- Não fazer push.
