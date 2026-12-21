# Sprint 10c — Ajustes antes do piloto (relatório)

> **Status:** concluída localmente em 21/12/2026 na `feature/sprint-10c-pre-pilot`, sem push, esperando a autorização do fundador para o PR. A branch também leva os commits de documentação da `docs/post-10a-sync` (lista única de decisões, confirmação geral e o plano da 10c).
>
> **Plano:** `docs/sprints/SPRINT_10C_PLAN.md`, aprovado pelo fundador em 21/12/2026 com todas as recomendações (D-10c-1 a D-10c-4).
>
> **Origem:** recomendações A1, A5, A6 e A7 da lista `docs/PENDING_DECISIONS.md`, aceitas no "Confirmo todas".

## 1. O que mudou para quem usa

| # | Entrega | Onde |
|---|---|---|
| A1 | **Matrícula com data retroativa.** Dono e admin escolhem "A partir de" ao matricular, até 30 dias para trás e nunca antes da matrícula do aluno na academia. Na página da turma, a data vale para todos os "Matricular" da lista: a tela diz "Os próximos alunos entram na turma a partir de…" e oferece "Voltar para hoje". A mensagem de sucesso traz a data. O professor continua matriculando a partir de hoje, sem o campo. Nas chamadas já fechadas do período, o aluno aparece sem marcação; nenhuma falta é gravada sozinha. | Página da turma e ficha do aluno |
| A5 | **Um Beltinho só no Início do portal.** Saiu o Beltinho em Guarda do cartão da mensalidade. | Portal |
| A6 | **Atalho "Ver mensalidades"** no destaque da Visão geral do financeiro, ao lado de "Ver o aviso", sublinhado e não laranja. Registrar um pagamento volta a 4 toques. | Visão geral do financeiro |
| A7 | **Controles de 44 px.** Um teste novo mede todo controle tocável de cada papel, em 375 e 1280 px. A base (`Button`, `Input`, `Select`) ganhou área de toque de 44 px, e o logotipo, o aceite do formulário do site e o cartão da quarentena foram corrigidos. | App, portal, plataforma, entrada e site |

## 2. Banco

- **Migration `20261231000300_enrollment_backdate.sql`:** `enroll_student(p_class_id, p_student_id, p_starts_on date default null)`. Sem data, ou com hoje, tudo igual. Com data anterior: só dono e admin (`enrollment_backdate_forbidden`), até 30 dias e nunca no futuro (`enrollment_start_out_of_range`), nunca antes de `students.enrolled_on` (`enrollment_before_student`), nunca até o último dia de uma matrícula anterior na mesma turma (`enrollment_overlaps_previous`). A versão de dois argumentos foi trocada; as chamadas de dois argumentos continuam valendo pelo `default null`. Só o `authenticated` executa.
- **Migration `20261231000400_enrollment_backdate_review.sql`** (revisão de segurança): o caminho retroativo trava as matrículas do aluno na turma (`FOR UPDATE`) antes de conferir a sobreposição, para não correr com um "Remover da turma" simultâneo.
- Nenhuma tabela nova. `docs/DATABASE.md` atualizado.

## 3. Revisões

### Segurança (A1, revisor independente)
Nenhum achado alto ou médio.
| Achado | Severidade | Decisão |
|---|---|---|
| Corrida entre "Remover da turma" e a matrícula retroativa podia deixar duas matrículas sobrepostas (nenhum número mudava, só o invariante) | Baixo | **Corrigido** (migration `000400`, pgTAP 47, sabotagem S624) |
| Página aberta antes da meia-noite matriculava no dia anterior sem querer | Baixo | **Corrigido:** data não mudada (igual ao "hoje" da página) vale hoje |
| Ordem de publicação: o app novo antes da migration quebraria a matrícula de dono e admin | Info | Registrado para a 10b: aplicar as migrations antes do app. Com a correção anterior, o app só manda a data quando ela foi mudada |
| Avulso marcado antes da matrícula retroativa continua com o selo "Avulso" | Info | Aceito: não entra em conta nenhuma; some na próxima marcação |
| `update_student` pode mover `enrolled_on` para depois de uma matrícula na turma | Info | Aceito: já era assim antes da 10c |
| A ação recusa qualquer data do professor, até a de hoje | Info | Aceito: o professor nunca vê o campo |

### UX (revisor independente)
Nenhum achado alto.
| Achado | Severidade | Decisão |
|---|---|---|
| A data escolhida na busca da turma continuava valendo sem aviso | Médio | **Corrigido:** linha "Os próximos alunos entram na turma a partir de…" com "Voltar para hoje" |
| O atalho do financeiro só sublinhava no hover | Médio | **Corrigido:** sublinhado sempre, alinhado, e o rótulo virou "Ver mensalidades" (o mesmo nome da ação sem aviso) |
| Mensagem de sucesso presumia gênero | Médio/baixo | **Corrigido:** "Matrícula feita a partir de dd/mm/aaaa." |
| Texto de ajuda dizia "30 dias" quando o limite era a matrícula do aluno na academia | Baixo | **Corrigido** |
| Campo de data apagado matriculava hoje sem aviso | Baixo | **Corrigido:** campo apagado volta para hoje à vista |
| `enrollment_before_student` não dizia onde ver a data | Baixo | **Corrigido:** "(está na ficha dele)" |
| Frase da página da turma redundante | Baixo | **Corrigido** |
| Área de toque invisível de botões compactos pode sobrepor vizinhos muito próximos | Baixo | Registrado no `button.tsx` (12 px lado a lado, 8 px empilhados); nenhuma tela usa esses tamanhos hoje |
| Caixa de aceite do site com 24 px dentro de um rótulo de 44 px | Baixo | Aceito para o piloto (o rótulo inteiro responde ao toque) |
| As capturas "antes" da A7 foram feitas depois das mudanças da A1, A5 e A6, e 7 dos 9 pares são iguais | Info | Verdade: a base já tinha 44 px quase em todo lugar, e a A7 foi sobretudo preventiva. Capturas novas das telas da A1, A5 e A6 na seção 5 |

## 4. Verificação

Rodada final, depois da última mudança de código (21/12/2026):

| Verificação | Resultado |
|---|---|
| `npm run check` (lint, tipos, unitários, build) | verde: 3.608 testes em 141 arquivos; lint com os 2 avisos de sempre, fora do app |
| `npm run test:db` | 3.253 asserções em 48 arquivos (46 e 47 novos) |
| Sabotagens (`scripts/pgtap-sabotage.mjs`) | 624, todas pegas, schema intacto (S615 a S624 novas) |
| Mutações (`scripts/db-mirror-mutations.mjs`) | 283, nenhuma escapou (M80 a M83 novas; S22 reapontada para a `enroll_student` em vigor) |
| `supabase db lint` | só o erro já aceito de `extensions.apply_pg_net_grants` |
| E2E (`npx playwright test`, desktop e celular) | 1ª rodada: 223 passaram, 1 falhou, 17 pulados. A falha era uma corrida antiga do teste "Não contatar pelo app" (08a): recarregava antes de o servidor gravar. Corrigida no teste (espera a confirmação); passou 3 vezes seguidas. 2ª rodada completa: **224 passaram, 17 pulados, nenhuma falha** |
| Revisões | segurança (A1) e UX (A1, A5, A6 e A7), independentes; achados na seção 3 |

## 5. Capturas

Em `docs/sprints/sprint-10/captures-10c/`, feitas com o app de produção local e o seed:
- **A1, A5 e A6** (script `capture-10c.mjs`, em 375 e 1440 px): `10c-a6-financeiro-destaque-*` (o "Ver mensalidades" sublinhado embaixo da pílula "Ver o aviso"), `10c-a1-turma-a-partir-de-*` (o campo com uma data 7 dias atrás e a linha "Os próximos alunos entram na turma a partir de…" com "Voltar para hoje"), `10c-a5-portal-inicio-*` e `10c-a5-portal-mensalidade-*` (um Beltinho só; o cartão da mensalidade sem ele). O navegador automático mostra o campo de data como mm/dd/aaaa; num navegador em português, o formato é dd/mm/aaaa.
- **A7** (agente da frente, em 375 px, modo dev, por isso o "N" no canto): `antes-*` e `depois-*` de 9 telas. Só login e quarentena mudam de fato; nas outras a base já tinha 44 px.

## 6. Arquivos principais

- Banco: `supabase/migrations/20261231000300_enrollment_backdate.sql`, `20261231000400_enrollment_backdate_review.sql`; pgTAP `46_enrollment_backdate.sql` e `47_enrollment_backdate_review.sql`; sabotagens S615 a S624 (`scripts/pgtap-sabotage.mjs`); mutações M80 a M83 e S22 reapontada (`scripts/db-mirror-mutations.mjs`).
- App: `src/components/classes/enroll-start-field.tsx` (novo), `enroll-search.tsx`, `src/app/app/[academySlug]/students/[studentId]/classes-section.tsx`, as páginas da turma e da ficha, `src/features/classes/actions.ts`, `src/lib/validations/classes.ts`, `src/lib/classes/domain.ts` (`ENROLLMENT_BACKDATE_DAYS`, `enrollmentStartRange`), `src/lib/permissions/roles.ts` (`can.backdateEnrollments`), `src/lib/errors.ts`; `src/components/portal/home.tsx`; `src/app/app/[academySlug]/home-highlight.ts` e `page.tsx`; `src/components/ui/button.tsx`, `input.tsx`, `select.tsx`, `src/components/brand/logo.tsx`, `src/components/site/lead-form.tsx` e a quarentena.
- Testes: `tests/e2e/tap-targets.spec.ts` (novo), `classes.spec.ts`, `portal.spec.ts`, `finance-mobile.spec.ts`; unitários `enrollment-backdate.test.ts` (novo), `home-highlight`, `db-mirror`, permissões.

## 7. Riscos e próximos passos

- **10b:** aplicar as migrations antes de publicar o app (achado informativo da revisão de segurança).
- O teste dos 44 px não abre diálogos, folhas e menus suspensos (só o menu do celular), nem as páginas de convite (precisam de token).
- Próximo: o PR desta sprint, com a autorização do fundador; depois, a 10b uma semana antes do piloto.
