# Sprint 03 — Plano: turmas, horários, sessões e frequência

**Status:** **aprovado como proposto** pelo fundador em 18/12/2026. As decisões D-S3-1 a D-S3-10 estão em `docs/DECISIONS.md`. A implementação acontece na branch `feature/sprint-03-classes`.
**Base:** `develop`, que já tem a Sprint 02 (PR #4, merge `d197d48`, 18/12/2026). A branch nova (`feature/sprint-03-classes`) sai de `develop`.
**Janela do roadmap:** 01–07/01/2027, junto com a Sprint 02, que já foi integrada.
**Aceite do roadmap:** "chamada mobile, registro único por aluno/sessão, histórico".

## 1. Objetivo
O professor abre a chamada do treino pelo celular e registra presença, falta ou falta justificada em segundos. A academia mantém turmas e horários semanais, sabe quem está matriculado em cada turma e acompanha a frequência de cada aluno. É a base dos alertas de ausência do OaaS ("7 dias sem treino", "15 dias sem treino").

## 2. Fora do escopo (e onde entra)
| Item | Onde |
|---|---|
| Check-in pelo próprio aluno (QR, app) | Fora do MVP (PRD). Portal do aluno na Sprint 07 |
| Alertas automáticos de ausência e avisos ao responsável | Intelligence (Sprint 08). Aqui só os dados e a métrica |
| Mensalidade ligada à turma ou ao plano | Sprint 05 |
| Graduação e elegibilidade por frequência | Sprint 04 (usa a frequência desta sprint) |
| Funcionamento offline da chamada | Avaliar depois da entrevista com o mestre (D10: conexão no tatame) |
| Múltiplas unidades | Fora do MVP |

## 3. Modelo de dados (migration nova, versionada)
| Tabela | Campos principais | Observações |
|---|---|---|
| `classes` (turmas) | `id`, `academy_id`, `name`, `audience` (`kids`, `adults`, `all`), `min_age`, `max_age`, `default_instructor_id`, `capacity` (opcional), `active`, `archived_at` | `unique (academy_id, id)`; professor padrão por FK composta com `instructors` |
| `class_schedules` (grade semanal) | `academy_id`, `class_id`, `weekday` (0–6), `starts_at` (hora local), `duration_minutes`, `active` | Único por turma, dia e hora; horário local da academia |
| `class_enrollments` (aluno na turma) | `academy_id`, `class_id`, `student_id`, `starts_on`, `ends_on`, `enrolled_by` | FKs compostas; um vínculo aberto por aluno e turma; o histórico fica |
| `class_sessions` (aula que aconteceu) | `id`, `academy_id`, `class_id`, `schedule_id` (nulo para aula extra), `session_date` (data local), `starts_at` (timestamptz), `instructor_id`, `status` (`open`, `closed`, `cancelled`), `opened_by`, `closed_at`, `cancel_reason` | **Única por turma e início** (sem sessão duplicada); criada sob demanda ao abrir a chamada |
| `attendance` (presença) | `academy_id`, `session_id`, `student_id`, `status` (`present`, `absent`, `excused`), `drop_in` (avulso), `recorded_by`, `recorded_at` | **PK `(session_id, student_id)`: registro único por aluno e sessão**, garantido no banco |

- **Escrita:** só por RPC, como nas sprints anteriores:
  - `save_class` e `save_schedule`;
  - `enroll_student` e `unenroll_student`;
  - `open_session`: idempotente; devolve a sessão do dia se ela já existir;
  - `record_attendance`: aceita um aluno ou a turma inteira de uma vez;
  - `close_session` e `cancel_session`.
- **Datas:** a data da aula e o "hoje" vêm do fuso da academia (`academy_settings.timezone`, Sprint 02). O início é gravado como `timestamptz`.
- **Auditoria:** todas as tabelas novas entram no `audit_row`. Mudar uma presença depois de a sessão fechar gera o rastro de quem mudou e quando.

## 4. Permissões (proposta, espelhada em SQL e TS com testes)
| Ação | Dono | Admin | Professor | Financeiro |
|---|---|---|---|---|
| Ver turmas, grade e sessões | ✅ | ✅ | ✅ | ✅ |
| Criar e editar turma e grade | ✅ | ✅ | ❌ | ❌ |
| Matricular e desmatricular aluno na turma | ✅ | ✅ | ✅ (D-S3-2) | ❌ |
| Abrir chamada, registrar presença e fechar | ✅ | ✅ | ✅ | ❌ |
| Corrigir presença de sessão fechada | ✅ | ✅ | ✅ só até 48 h (D-S3-4) | ❌ |
| Cancelar sessão (chuva, feriado) | ✅ | ✅ | ✅ (com motivo) | ❌ |
| Ver frequência do aluno | ✅ | ✅ | ✅ | ✅ (só o número, sem detalhes) |

## 5. Regras de negócio
1. Um registro por aluno e sessão (PK). Marcar de novo atualiza o mesmo registro, nunca duplica, inclusive com dois celulares ao mesmo tempo.
2. Não há chamada em sessão cancelada nem em sessão futura (data maior que "hoje" no fuso da academia).
3. A lista da chamada traz os alunos matriculados na turma com status `active` ou `experimental` e não arquivados. Aluno `on_leave` aparece à parte, recolhido. Também é possível incluir um aluno **avulso** (`drop_in`), sem matrícula na turma.
4. **Frequência** (OUTCOMES): presenças ÷ sessões realizadas em que o aluno estava matriculado e elegível. Sessões canceladas não contam. A falta justificada sai do denominador (D-S3-3).
5. Turma com faixa etária: matricular alguém fora da faixa só gera aviso (D-S3-6).
6. A chamada mostra quem é menor de idade; nenhuma mensagem sai do app nesta sprint.

## 6. Telas (mobile primeiro, skill `beltflow-brand`)
- **Chamada de hoje:** é o coração da sprint.
  - A lista mostra as aulas de hoje no fuso da academia. Tocar abre a chamada.
  - A chamada traz a lista da turma com botões grandes (Presente, Falta, Justificada), "Marcar todos presentes", busca para incluir um avulso e "Fechar chamada".
  - Cada toque grava na hora, com confirmação visual, ícone e texto.
  - Meta da voz da marca: "Chamada em dez segundos".
- **Turmas:** lista; cadastro e edição com a grade semanal (dia, hora e duração); professor padrão; público e faixa etária.
- **Turma:** alunos matriculados (adicionar e remover), grade e últimas sessões com contagem de presença.
- **Ficha do aluno** (Sprint 02): seção "Frequência" (percentual dos últimos 30 dias e lista das últimas aulas) e "Turmas".
- **Início:** card "Chamadas de hoje" com acesso direto, e o menu ganha "Turmas".

## 7. Critérios de aceitação
- [ ] Dono e admin criam turmas com grade semanal. Professor e financeiro consultam.
- [ ] Dono, admin e professor matriculam e desmatriculam alunos na turma, e o histórico de matrícula fica guardado.
- [ ] Pelo celular (375 px), o professor abre a chamada de hoje e registra a turma inteira com "Marcar todos presentes" e ajustes, sem SQL e sem recarregar a página.
- [ ] Registro único por aluno e sessão, provado no banco, inclusive com gravações simultâneas.
- [ ] Sem chamada em sessão cancelada ou futura. A janela de correção do professor é respeitada.
- [ ] Histórico por aluno e por turma, com a frequência calculada conforme o OUTCOMES (testes com casos de borda).
- [ ] Isolamento entre academias em todas as tabelas novas (pgTAP, por UUID conhecido) e a matriz de papéis da seção 4 nos dois lados (SQL e TS).
- [ ] Datas e horários sempre no fuso da academia.
- [ ] Lint, typecheck, unitários, pgTAP, E2E e build verdes. Revisão de segurança. Documentação, relatório e memória atualizados.

## 8. Testes planejados
- **pgTAP:**
  - negativos entre academias nas 5 tabelas;
  - matriz de papéis;
  - unicidade da presença e da sessão (inclusive concorrência);
  - sessão cancelada e sessão futura;
  - janela de correção;
  - FKs compostas;
  - sabotagem.
- **Vitest:** cálculo de frequência (justificada, cancelada, matrícula no meio do período, avulso), geração do "hoje" e do dia da semana no fuso, `can.*` novos e schemas.
- **Playwright:**
  - professor faz a chamada no celular;
  - dois registros seguidos não duplicam;
  - financeiro só consulta;
  - frequência aparece na ficha;
  - 375 px.

## 9. Ordem de execução
1. Migration (tabelas, RLS, RPCs) e pgTAP, começando pelos testes negativos.
2. Tipos, DAL, Server Actions com Zod e cálculo de frequência com testes.
3. Telas, na ordem: chamada, turmas, turma, ficha e início.
4. E2E, revisão de segurança em lentes, documentação e relatório.

## 10. Riscos
- **A entrevista com o mestre (D10) ainda não aconteceu.** Como ele faz a chamada hoje, quantas turmas tem e como é a conexão no tatame podem mudar a tela de chamada e pedir modo offline.
- **Conexão ruim no tatame:** cada toque grava na hora. Se a gravação falhar, a tela mostra claramente o que não foi salvo e permite tentar de novo. O offline completo fica para depois.
- **Prazo:** cabe na janela 01–07/01, porque a Sprint 02 adiantou.

## 11. Decisões para o fundador (com recomendação)
| ID | Pergunta | Recomendação |
|---|---|---|
| D-S3-1 | O professor continua vendo todos os alunos (D-S2-1) ou só os das turmas dele? | **Manter todos** na lista geral; a chamada mostra só a turma. Reavaliar no piloto |
| D-S3-2 | O professor pode matricular aluno na turma? | **Sim** (é ele quem conhece a turma); o dono e o admin também |
| D-S3-3 | A falta justificada conta na frequência? | **Não entra no denominador** (não pesa contra o aluno) |
| D-S3-4 | Até quando o professor corrige a chamada? | **Até 48 h depois da aula**; depois, só dono ou admin, com auditoria |
| D-S3-5 | Sessões criadas automaticamente pela grade (rotina agendada) ou abertas na hora? | **Na hora**, ao tocar em "Abrir chamada" (sem rotina de servidor), mais "aula extra" manual |
| D-S3-6 | Faixa etária da turma bloqueia a matrícula? | **Só aviso** |
| D-S3-7 | Check-in do próprio aluno (QR) agora? | **Não** (fora do MVP, PRD) |
| D-S3-8 | Capacidade máxima da turma? | **Campo opcional, só informativo** |
| D-S3-9 | Mais de um professor por aula? | **Um responsável por aula**, que pode ser trocado; assistentes depois |
| D-S3-10 | O financeiro vê o detalhe de presenças? | **Só o percentual** por aluno (minimização) |
