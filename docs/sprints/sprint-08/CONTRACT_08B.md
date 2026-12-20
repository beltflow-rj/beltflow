# Contrato da Sprint 08b — Campeonatos

Fonte do comportamento: `docs/sprints/SPRINT_08_PLAN.md`, seções 4, 5 (08b), 6, 7 e 9 (C1 a C5, G1 a G3). Todas as decisões foram aprovadas com a recomendação: catálogo da BeltFlow e eventos locais da academia (D-S8-9), resultados no portal sem peso medido (D-S8-10), inscrição e pagamento nunca no MVP (D-S8-11). Este contrato fixa **nomes, assinaturas e donos de arquivos**. Se algo aqui contradisser o plano, vale o plano; avise o coordenador.

Branch: `feature/sprint-08b-championships`, a partir da `feature/sprint-08a-actions`. Cada frente faz `git add` só dos próprios arquivos, em commits pequenos terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push. **Só a frente BANCO usa o banco local** até o coordenador liberar.

## 1. Banco (frente BANCO)
Migration nova: `supabase/migrations/20261229000100_championships.sql`. Seed sintético em `supabase/seed.sql`, só com **campeonatos fictícios** e nomes de organizador genéricos ou da lista.

### Tabelas
| Tabela | Colunas |
|---|---|
| `championships` | `id`, `academy_id` null (nulo = catálogo BeltFlow), `name` (3–120), `organizer` (lista), `organizer_state` (UF, só com `state_federation`), `city` (até 80), `state` (UF), `starts_on`, `ends_on` (≥ `starts_on`), `registration_deadline` null (≤ `ends_on`), `official_url` (CHECK `^https://`, até 300, sem espaço nem caractere de controle), `status` (lista), `checked_at` timestamptz, `notes` null (até 300), `created_by`, `created_at`, `updated_at`, `archived_at` null |
| `competition_entries` | `id`, `academy_id`, `championship_id`, `student_id`, `belt` (`belt_color`), `age_division` (lista), `weight_division` (texto até 40), `is_open_class` boolean default false, `status` (lista), `created_by`, `created_at`, `updated_at`. Único `(championship_id, student_id, age_division, weight_division, is_open_class)`. FK composta com `academy_id` para o aluno; o campeonato tem que ser do catálogo ou da mesma academia |
| `competition_results` | `id`, `academy_id`, `entry_id` (único: um resultado por inscrição), `placement` (lista), `recorded_by`, `recorded_at`, `notes` null (até 300) |

Listas como **texto com CHECK nomeado**:
- `organizer`: `ibjjf`, `cbjj`, `cbjje`, `ajp`, `state_federation`, `other`.
- `championships.status`: `announced`, `registration_open`, `registration_closed`, `finished`, `cancelled`.
- `age_division`: `kids`, `infant`, `juvenile`, `adult`, `master_1` a `master_7`. Use rótulos neutros no app; o regulamento de cada evento manda.
- `competition_entries.status`: `interested`, `registered`, `confirmed`, `withdrew`.
- `placement`: `gold`, `silver`, `bronze`, `participated`, `disqualified`, `no_show`.

Nada de peso medido em lugar nenhum (C3): `weight_division` é só o nome da categoria ("Leve", "Médio"), recusando dígitos seguidos de "kg".

### Funções públicas (`SECURITY DEFINER`, `search_path = ''`)
| Função | Quem | Faz |
|---|---|---|
| `list_championships(p_academy_id uuid, p_from date default null, p_state text default null, p_organizer text default null, p_include_past boolean default false) → table` | membro (todos os papéis menos financeiro) | Catálogo + eventos da academia, sem arquivados, próximos primeiro. Colunas: os campos da tabela, `is_academy_event`, `athletes_count`, `stale` (`checked_at` há mais de 30 dias) |
| `get_championship(p_academy_id uuid, p_championship_id uuid) → table` | idem | `not_found` para evento de outra academia |
| `save_academy_championship(p_academy_id uuid, p_championship_id uuid, p_payload jsonb) → uuid` | dono, admin | Cria (id nulo) ou edita evento **da academia**; `checked_at` = agora; recusa editar o do catálogo |
| `archive_academy_championship(p_academy_id uuid, p_championship_id uuid) → void` | dono, admin | Só evento da academia; com resultados, arquiva (nunca apaga) |
| `platform_save_championship(p_championship_id uuid, p_payload jsonb) → uuid` | só `platform_admins` | Catálogo BeltFlow, auditado com o ator (como `platform_save_academy_site`) |
| `platform_archive_championship(p_championship_id uuid) → void` | só `platform_admins` | — |
| `save_competition_entry(p_academy_id uuid, p_entry_id uuid, p_payload jsonb) → uuid` | dono, admin; professor só para alunos das turmas dele (a mesma regra da 08a: `classes.default_instructor_id` ↔ `instructors.membership_id`) | Cria ou edita a inscrição: aluno da academia, não arquivado; evento visível para a academia e não cancelado |
| `delete_competition_entry(p_academy_id uuid, p_entry_id uuid) → void` | idem | Só sem resultado |
| `record_competition_result(p_academy_id uuid, p_entry_id uuid, p_placement text, p_notes text default null) → void` | idem | Só depois de `starts_on`; `withdrew` não recebe resultado |
| `clear_competition_result(p_academy_id uuid, p_entry_id uuid) → void` | idem | — |
| `list_competition_entries(p_academy_id uuid, p_championship_id uuid) → table` | quem lista campeonatos | Inscrições da academia no evento, com o resultado e o nome do aluno |
| `student_competitions(p_academy_id uuid, p_student_id uuid) → table` | quem lista campeonatos | Histórico do aluno |
| `medal_board(p_academy_id uuid, p_year int) → table(championship_id, name, starts_on, gold, silver, bronze, participated)` | idem | Quadro de medalhas por evento no ano; o total sai da soma |
| `portal_competitions(p_slug text, p_student_id uuid) → table` | aluno adulto ou responsável legal conferido (`private.portal_can_see_student`) | Só eventos com resultado ou inscrição confirmada: nome, datas, cidade/UF, link oficial, faixa, divisão, absoluto e resultado. Nada de notas internas nem de outros alunos |

- **Leitura direta:** `championships` do catálogo com SELECT para `authenticated`, só as colunas públicas; os da academia pela RLS do tenant. `competition_entries` e `competition_results` só pelas funções (sem SELECT direto), por causa do filtro do professor. Nenhum INSERT/UPDATE/DELETE direto.
- **Grant do `public_site`:** se a migration repetir `revoke execute on all functions in schema public from public, anon`, devolver `grant execute on function public.public_site(text) to anon`.
- **Auditoria:** `championships` (da academia), `competition_entries` e `competition_results` entram no mapa da 06b (`private.audit_entities`, `tests/unit/audit-map.test.ts`); o catálogo BeltFlow audita com o ator da plataforma.
- **Chaves de erro novas** (traduzidas pela frente APP): `championship_not_found`, `championship_invalid`, `championship_not_editable`, `championship_invalid_url`, `competition_entry_invalid`, `competition_entry_duplicate`, `competition_entry_has_result`, `competition_result_too_early`, `competition_result_invalid`. Use `not_found`/`forbidden` como nas outras funções.
- **Matriz espelhada:** `can.seeChampionships` (todos menos financeiro), `can.manageAcademyChampionships` (dono, admin), `can.manageCompetitionEntries` (dono, admin, professor com o filtro de turma) em `src/lib/permissions/roles.ts`, mais o SQL, o `tests/unit/db-mirror.test.ts` e mutações novas.
- **Testes:**
  - pgTAP `supabase/tests/database/36_championships.sql`: relógio fixo, papéis positivos e negativos, isolamento por UUID conhecido, catálogo × evento da academia, professor fora das turmas dele, portal (adulto, responsável conferido, não conferido, outra academia), nada de peso medido, URL sem `https://`.
  - Sabotagens novas no grupo `08b`; mutações novas.
- **Ao fim:** regenerar `src/types/database.ts`, seção 08b em `docs/DATABASE.md`.

## 2. App (frente APP)
| Arquivo | Conteúdo |
|---|---|
| `src/lib/permissions/roles.ts` | As três permissões acima, com os testes |
| `src/lib/data/championships.ts` | `listChampionships`, `getChampionship`, `listCompetitionEntries`, `studentCompetitions`, `medalBoard`, `listPlatformChampionships` |
| `src/lib/data/portal.ts` | `portalCompetitions` (acrescentar ao arquivo existente, sem mudar o resto) |
| `src/lib/championships/domain.ts` | Listas, rótulos em português ("IBJJF", "CBJJ", "CBJJE", "AJP Tour", "Federação estadual (UF)", "Outro"; divisões de idade; resultados "Ouro", "Prata", "Bronze", "Participou", "Desclassificado", "Não compareceu"), formatação de datas no fuso da academia, `isSafeOfficialUrl` |
| `src/features/championships/actions.ts` e `schemas.ts` | Server Actions com Zod para as funções de escrita (academia e plataforma); tenant por `requireAcademy(slug)`; plataforma pela checagem de `platform_admins` já existente |
| `src/lib/errors.ts` | As chaves novas |
| `tests/unit/championships-*.test.ts` | Esquemas (URL só `https://`, peso medido recusado), rótulos, permissões, DAL com cliente falso, ações sem `academy_id` do cliente |

## 3. Telas (frente TELAS)
| Arquivo | Conteúdo |
|---|---|
| `src/app/app/[academySlug]/championships/**` | Lista com filtros (UF, organizador, mês, "Passados"), aviso "Datas e regras podem mudar. Confira sempre no site oficial.", "Conferido em <data>" em destaque quando `stale`, "Novo evento da academia" (dono e admin); ficha do evento (link oficial em aba nova com `rel="noopener noreferrer"`, atletas, inscrever aluno, resultados); quadro de medalhas (`/championships/medals`) |
| `src/app/platform/championships/**` | Editor do catálogo BeltFlow (lista, novo, editar, arquivar) |
| `src/components/championships/**` | Cartão do evento, formulários, linha do atleta com resultado, quadro de medalhas |
| Menu | "Campeonatos" no grupo Ferramentas (quem `can.seeChampionships`) |
| Ficha do aluno | Seção "Campeonatos" com o histórico |
| `src/app/portal/**` | Seção "Campeonatos" no portal do aluno e do responsável (só os resultados e confirmados), usando o padrão das outras seções do portal |
| `tests/e2e/championships.spec.ts`, `championships-mobile.spec.ts` | Fluxos C1 a C5 que valem na tela, desktop e 375 px |

Visual v2 e a skill `beltflow-brand`: no máximo uma ação laranja por tela, pílulas, alvos de 44 px, nada de botão inerte, sem rolagem lateral em 375 px.

## 4. Coordenador
- **Verificação:** integração, check, `test:db`, sabotagens, mutações, `db lint`, E2E duas vezes no mesmo servidor.
- **Revisões e correções:** segurança (foco no catálogo da plataforma e no link externo), banco adversarial, UX com capturas em `docs/sprints/sprint-08/captures-08b/`, e a rodada de correções.
- **Fechamento:** relatório `docs/sprints/SPRINT_08B.md` e os documentos (CHANGELOG, ROADMAP, DECISIONS, SECURITY, DATA_INVENTORY, PROJECT_MEMORY, CLAUDE.md).
