# Sprint 04 — Graduação: relatório
**Data:** 19/12/2026. **Branch:** `feature/sprint-04-graduation`, em cima de `develop` (`c49f0b6`, merge da Sprint 03). **Status:** **aprovada pelo fundador em 19/12/2026**, com push e PR para `develop` autorizados (merge só com nova autorização). As telas usam o visual atual do app; a versão 2 do design (a partir das referências novas do fundador) troca a aparência do app inteiro depois.

## Objetivo
O mestre abre uma tela e vê quem está pronto para ser avaliado para o próximo grau ou a próxima faixa, com o motivo de cada critério (idade, tempo de faixa e aulas, da frequência da Sprint 03). Ele aprova com uma confirmação, e o histórico guarda quem aprovou, quando e por quê. O app só calcula e mostra: nunca promove ninguém, e nenhuma IA participa. Plano aprovado: `docs/sprints/SPRINT_04_PLAN.md` (D-S4-0: padrão IBJJF v3.3 editável; as regras do fundador prevalecem quando chegarem).

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| A1 | Toda academia tem as trilhas no padrão, "a confirmar" até o dono salvar | ✅ | pgTAP 18 (academia nova, carga duas vezes, transição); E2E numa academia criada pelo teste |
| A2 | Elegibilidade com todos os passos e critérios, calculada só no banco, igual à tabela 5A | ✅ | pgTAP 18 (E1 a E18 e todas as reduções) |
| A3 | Nenhum caminho grava graduação sem aprovador; matriz de papéis nos dois lados; ninguém gradua a si mesmo | ✅ | pgTAP 17 e 19, sabotagens S13 a S28, db-mirror |
| A4 | No celular, o aprovador confirma a faixa e aprova o próximo passo com confirmação | ✅ | E2E no projeto mobile (375 px) |
| A5 | Fora da regra ou do critério só com justificativa, selos separados, cópia dos critérios e do aprovador, avisos do aprovador | ✅ | pgTAP 18; E2E (justificativa antes da confirmação, data passada, avisos) |
| A6 | Histórico imutável; só a anulação do passo mais recente, por quem pode | ✅ | pgTAP 19 (UPDATE/DELETE diretos, trigger aninhado, FK); sabotagens |
| A7 | Duas operações ao mesmo tempo no mesmo aluno gravam uma só | ✅ | E2E com dois clientes em paralelo (confirmar × confirmar, aprovar × aprovar, anular × aprovar) |
| A8 | Faixa atual igual na lista, no cabeçalho e na ficha, e igual ao recálculo; declarada trava | ✅ | pgTAP 18 (recálculo, inclusive no seed); E2E |
| A9 | Isolamento entre academias nas 4 tabelas e 7 RPCs | ✅ | pgTAP 16 |
| A10 | Financeiro vê só a faixa atual | ✅ | pgTAP 17; E2E |
| A11 | Datas e idade do ano no fuso da academia | ✅ | pgTAP 18 (virada do ano, E16) |
| A12 | Elegibilidade de 500 alunos e 20 mil presenças em menos de 300 ms | ✅ | ~190 ms (`docs/sprints/sprint-04/perf-eligibility.sql`) |
| A13 | Lint, tipos, testes, build; revisão de segurança; documentação | ✅ local / ⏳ CI | seção abaixo; o CI roda no push |

## Testes executados
Verificação completa em 19/12/2026, na `feature/sprint-04-graduation`:

| Verificação | Resultado |
|---|---|
| `npm run check` | lint sem problemas, tipos ok, **1399 testes unitários** em 44 arquivos (eram 1329 antes das telas), build ok |
| `npm run test:db` | **966 asserções pgTAP** em 20 arquivos (446 novas nos arquivos 16 a 19 e nos ajustes de 11 e 17), PASS |
| `npx supabase db lint --schema public,private --level warning --fail-on error` | nenhum erro nem aviso |
| `node scripts/db-mirror-mutations.mjs` | 99 mutações (47 novas), 0 escaparam |
| `node scripts/pgtap-sabotage.mjs` | 28 sabotagens (16 novas), todas pegas, schema intacto |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `npx playwright test` (duas vezes seguidas, sem `db:reset`) | **83 passaram e 1 pulado** em cada rodada (o de concorrência roda só no computador); 26 testes novos da graduação, no computador e no celular |
| Desempenho (A12) | elegibilidade de 500 alunos e 20 mil presenças em ~190 ms (meta: 300 ms) |

## Evidências visuais
Capturas em `docs/sprints/sprint-04/` (script `capture.mjs`, só leitura, dados fictícios): `d01` Graduação do dono, `d02`/`d03` critérios adulto e infantil, `d04` ficha com histórico e graduação anulada, `d05` Equipe com o aprovador, `d06` início com o card da graduação; no celular, `m01` Graduação do aprovador, `m02` aprovar a marrom (redução III b), `m03` aviso do aprovador na promoção à preta, `m04` confirmar faixa atual, `m05` professor sem a marca e `m06` lista de alunos do financeiro.

## O que foi entregue
- **Banco:** 4 tabelas (`belt_systems`, `belt_levels`, `graduations`, `student_ranks`), regras oficiais da IBJJF numa tabela privada, `private.step_criteria` (um núcleo só para a lista e a aprovação), 7 RPCs, histórico imutável, trigger do aprovador, CHECK de permissões só para professor, `update_student` que trava a faixa declarada. Migrations `20261221000100` (esquema), `000200` (desempenho), `000300` (ordem do histórico), `000400` (tipos explícitos) e `000500` (ficha de quem aprova).
- **Telas:** Graduação (cinco listas), aprovar, confirmar faixa atual, seção Graduação na ficha com anular, critérios (dono edita, sugestões IBJJF), interruptor "Aprova graduações" na Equipe, faixa atual na lista de alunos e no cabeçalho, card no início, item no menu.
- **Seed:** login `demo.aprovador@beltflow.test` e os casos 31 a 34 (passagem aos 16, ex-azul juvenil, marrom pronto para a preta, graduação anulada).

## Revisões
- **Testes do banco por agentes independentes** (contrato `docs/sprints/sprint-04/contract-db.md`): nenhuma divergência entre o código e o plano nos 18 exemplos. Um achado: graduações com a mesma data e o mesmo instante (mesma transação, como no seed) ordenadas ao acaso. Corrigido (`000300`) com teste.
- **Desempenho:** a primeira versão levava 4,3 s; ~190 ms depois de `000200`.
- **Segurança (revisor independente):** 1 achado médio, nenhum alto. S4-SEC-01: o admin podia editar a ficha de quem aprova e mudar o nome e a faixa copiados no histórico. Corrigido (`000500`): só o dono altera a ficha de quem aprova. Decisão para o fundador confirmar.
- **UX e marca (revisor independente):** 2 achados altos, 10 médios e 12 baixos, todos aplicados. Os altos: a confirmação abria sem justificativa e sem dizer qual selo ia sair; os critérios na aprovação e na ficha não mostravam o que estava cumprido.

## Decisões para o fundador confirmar
- S4-SEC-01 (ficha de quem aprova só o dono altera): **confirmada pelo fundador em 19/12/2026**.
- Escolhas de tela feitas sem ele: um botão "Avaliar" por aluno (a página de aprovação escolhe o passo); o filtro de trilha usa a faixa declarada para quem está "a confirmar"; na passagem aos 16, só os destinos da passagem.

## Riscos e pendências
- As regras de graduação do fundador ainda não chegaram: quando chegarem, o padrão é ajustado (a maior parte só como dado).
- `cannot_graduate_self` só tem efeito quando `students.profile_id` for preenchido (portal, Sprint 07).
- LGPD: a exclusão a pedido do titular vai precisar tratar o histórico imutável e as cópias no `audit_logs`.
- Entrevista com o mestre (D10) pode mudar quem aprova e os critérios.

## Próximos passos
1. Aprovação do fundador, push e PR para `develop`.
2. Defesa no banco contra a inversão de marcações da chamada (plano em `docs/sprints/ATTENDANCE_ORDERING_PLAN.md`).
3. Versão 2 do design quando as referências chegarem.
4. Plano da Sprint 05 (mensalidades e painel).
