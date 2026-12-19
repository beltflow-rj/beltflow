# Etapa própria — Defesa no banco contra a inversão de marcações da chamada

**Status:** decisão do fundador em 18/12/2026: **opção A, antes do piloto, numa etapa própria depois da Sprint 04**. **Implementada em 19/12/2026** na `feature/attendance-ordering` (migration `20261222000100`, pgTAP 20, sabotagens S29 a S31, fila do navegador com id de aba e seq, fila que não trava na requisição presa, fila guardada ao recarregar e rota própria para as marcações). Duas mudanças em relação a este plano: `record_attendance` manteve o retorno (uma marcação velha ignorada só não conta), e as marcações passaram a ir por uma rota própria em vez de Server Action (`docs/DECISIONS.md`). Revisão de segurança feita (SEC-AO-01 a 03). Relatório: `docs/sprints/ATTENDANCE_ORDERING.md`.
**Base:** `develop` depois do merge da Sprint 04 (ou a `feature/sprint-04-graduation`, se a Sprint 04 ainda não tiver entrado). Branch: `feature/attendance-ordering`.

## 1. O problema (casos que sobraram da Sprint 03)
A chamada grava cada toque numa fila da aba, e o último toque vence **dentro da aba**. Dois casos raros ainda podem deixar uma marcação errada sem aviso:
1. **Resposta perdida com o servidor processando fora de ordem (ROLL3-02, ROLL3-03):** a aba manda "Falta" e não recebe resposta (conexão caiu); depois manda "Presente", que chega e grava; a requisição antiga, que ainda estava no ar, chega por último e grava "Falta". A fila hoje espera a requisição presa justamente para evitar isso, o que trava a chamada quando a conexão fica presa por minutos.
2. **Outra conta na mesma aba (ROLL3-06, UX3-01):** alguém sai e outra pessoa entra na mesma aba sem recarregar; marcações da fila da conta anterior ainda podem chegar.

## 2. A defesa (opção A)
- Cada aba tem um **id de aba** (UUID gerado ao abrir a chamada e guardado no `sessionStorage`) e um **contador** que só cresce. Cada marcação enviada leva `(tab_id, seq)`.
- O banco guarda, por aula e aluno, a última marcação aplicada de cada aba: tabela `attendance_mark_clock (session_id, student_id, tab_id, seq, applied_by, applied_at)`, com chave `(session_id, student_id, tab_id)`.
- `record_attendance` aceita `tab_id` e `seq` por marcação (opcionais, para compatibilidade durante a troca) e **ignora** a marcação cujo `seq` é menor ou igual ao último aplicado da mesma aba para aquele aluno. A marcação ignorada não é erro: a resposta diz quais foram ignoradas, e a tela não reverte nada.
- Uma marcação de **outra conta** com o mesmo `tab_id` é recusada (`tab_owner_changed`): o relógio guarda `applied_by`, e a aba precisa recarregar. Isso fecha o caso 2.
- O retrato da página (a lista da chamada que o servidor manda) passa a trazer, por aluno, o `seq` mais alto aplicado desta aba, para a aba recomeçar o contador acima dele depois de recarregar.
- Com a ordem garantida no banco, **a fila deixa de esperar a requisição presa**: pode mandar a próxima marcação, porque a antiga, se chegar depois, é ignorada. E a fila pode ir para o `sessionStorage`: recarregar não perde o que estava na fila.
- Entre abas ou aparelhos diferentes continua valendo a ordem de chegada (último que chega vence), como hoje; a tela já avisa quando o retrato do servidor difere do que a aba mostrava.

## 3. Banco (migration nova)
- Tabela `public.attendance_mark_clock` com RLS sem acesso direto (só a RPC escreve e lê), FK composta para a aula e o aluno (`on delete cascade` com a aula), CHECK `seq > 0`, auditoria não necessária (é técnica; o `attendance` já é auditado). Limpeza: apagar os relógios de aulas com mais de 60 dias numa rotina futura (não nesta etapa).
- `record_attendance(p_session_id, p_entries)`: as marcações aceitam `tab_id` (UUID) e `seq` (inteiro positivo) opcionais; sem eles, o comportamento atual. Devolve um JSON `{ "applied": n, "ignored": [student_id...] }` em vez do inteiro (mudança de retorno: a Server Action e os tipos mudam juntos).
- Nova leitura `attendance_tab_clock(p_session_id, p_tab_id)` para o retrato da página.
- pgTAP: marcação mais velha da mesma aba ignorada; mais nova aplicada; outra aba aplica; outra conta com o mesmo `tab_id` recusada; desmarcar (status nulo) também respeita o relógio; compatibilidade sem `tab_id`; isolamento entre academias; sabotagens (ignorar o relógio, aceitar `seq` igual).

## 4. App
- `roll-store.ts`/`roll-state.ts`: id de aba e contador no `sessionStorage`; `seq` em cada envio; a fila deixa de bloquear na requisição presa (continua mostrando "Sem confirmação" até a resposta); marcação ignorada pelo banco não reverte a tela; fila persistida no `sessionStorage` e retomada ao recarregar, com o aviso que já existe.
- `recordAttendanceAction`: repassa `tab_id` e `seq`, valida com Zod e devolve as ignoradas.
- O teste de modelo da chamada (`tests/unit/attendance-roll-model.test.ts`) ganha os casos novos: resposta antiga chegando depois, troca de conta, recarregar com fila.

## 5. Critérios de aceitação
| # | Critério | Prova |
|---|---|---|
| O1 | Uma marcação antiga da mesma aba que chega depois de uma nova nunca sobrescreve a nova | pgTAP e E2E com a resposta segurada pelo teste |
| O2 | Uma conexão presa não trava a chamada: as marcações seguintes gravam | E2E (a requisição presa de 22 s da Sprint 03, agora sem fila parada) |
| O3 | Recarregar a aba não perde o que estava na fila | E2E |
| O4 | Outra conta na mesma aba não grava marcações da conta anterior | pgTAP e E2E |
| O5 | Nada muda para quem usa a chamada em condições normais (os 58+ E2E e o teste de modelo seguem verdes) | suítes |
| O6 | Lint, tipos, unitários, pgTAP, E2E, build, sabotagens e mutações verdes; revisão de segurança e de UX | saída dos comandos e relatório |

## 6. Riscos
- É a parte mais delicada do app (a fila da chamada). Mitigação: o teste de modelo permanente da Sprint 03 roda primeiro, e cada mudança na fila vem com a prova por mutação, como nas três revisões da Sprint 03.
- Mudança do retorno de `record_attendance`: a Server Action, o db-mirror e os tipos mudam no mesmo commit.
- Prazo: a etapa disputa tempo com as Sprints 05 e 06. Estimativa: um dia de trabalho com as revisões.
