# Sprint 19b — contrato entre o banco e as telas

> Migrations `20270101002200_no_class_days.sql`, `20270101002300_absence_rules.sql`, `20270101002400_days_reads.sql` e `20270101002500_invitation_account.sql`. Nada é apagado. A versão que está no ar continua funcionando com este banco (no fim, "Versão antiga").

Todas as funções são `SECURITY DEFINER`, só para `authenticated`. "Hoje" é sempre o dia da academia. Além das chaves abaixo, todas podem devolver `not_authenticated` e `forbidden`; as que gravam, também `academy_suspended`.

## 1. Dias sem aula
**Tabelas** (só leitura; a equipe toda lê, também na academia suspensa):
- `no_class_periods`: `id`, `academy_id`, `starts_on`, `ends_on` (os dois dias contam), `audience` (`all` ou `classes`), `reason` (nulo ou 3 a 80 caracteres), `created_by`, `created_at`.
- `no_class_period_classes`: `academy_id`, `period_id`, `class_id`. Só tem linha quando `audience = 'classes'`.

| Função | Quem | Devolve | Erros |
|---|---|---|---|
| `add_no_class_days(p_academy_id, p_starts_on, p_ends_on, p_class_ids uuid[] = null, p_reason text = null)` | dono, administrador | `uuid`. Turmas nulas ou vazias: a academia toda. O mesmo registro de novo devolve o id que já existe | `no_class_dates` (vazia, fim antes do começo, mais de 60 dias, começo há mais de 60 dias ou fim a mais de 365 dias), `no_class_class_invalid` (repetida, arquivada ou de fora), `no_class_reason`, `no_class_limit` (100 registros que ainda não terminaram) |
| `remove_no_class_days(p_academy_id, p_id)` | dono, administrador | nada. O registro sai; o Histórico guarda | `no_class_not_found` |

Não há edição: desfazer e registrar de novo.

**A regra:** a turma está sem aula no dia coberto por um registro da academia toda ou dela, **menos** se nesse dia já existe aula dela que não foi cancelada. A chamada aberta ou fechada vale mais: nada dela muda nem some.

**O que a tela faz:**
- Agenda e "Aulas sem chamada": ler as duas tabelas (períodos que cruzam as datas da tela) e tirar o horário da grade que está coberto e não tem aula. O horário com aula aparece como hoje.
- `open_session` não mudou: ainda dá para abrir uma chamada num dia sem aula. A tela deve avisar antes.
- Ao registrar, se já houver aula aberta nesses dias, dizer que ela continua valendo.
- Avisar que o motivo é só da equipe.

## 2. Ausência combinada
**Tabela** `student_planned_absences`: `id`, `academy_id`, `student_id` (um registro por aluno), `away_until` (o último dia fora), `created_by`, `created_at`, `updated_at`. Leem: dono, administrador e professor. O financeiro não lê.

| Função | Quem | Devolve | Erros |
|---|---|---|---|
| `set_planned_absence(p_student_id, p_away_until date)` | dono, administrador, professor | nada. Com uma já registrada, troca a data | `not_found`, `planned_absence_date` (de hoje a 180 dias), `planned_absence_student` (arquivado, inativo ou cancelado) |
| `clear_planned_absence(p_student_id)` | os mesmos | nada. Sem registro, não é erro | `not_found` |

Está valendo enquanto `away_until >= hoje` **e o aluno não treinou depois do dia em que foi combinada ou trocada** (`updated_at`). O treino acaba com ela, sem apagar nada: corrigida a presença, volta a valer. A tela não lê a tabela: usa `planned_absences_on(p_academy_id, p_on, p_student_id = null)` (os três papéis), que devolve `student_id`, `away_until` e `returned_on`, o dia em que ele voltou. Combinar a mesma data de novo, depois de voltar, vale como combinação nova. A linha antiga fica até alguém trocar ou tirar. Não há campo de texto, de propósito. A tela precisa dizer: não muda a situação, a turma, as faltas nem a cobrança.

## 3. Avisos de sumiço
- **"Sem treinar" e "Possível abandono":** o prazo não conta o dia em que **todas** as turmas do aluno estavam sem aula. Quem não tem turma só para com registro da academia toda. Registrar um recesso depois fecha os avisos que não cabem mais e devolve "Possível abandono" para "Sem treinar" quando for o caso.
- **Ausência combinada:** o aviso aberto fecha na hora. Depois da volta, o prazo começa do `away_until`; se ele voltou antes e sumiu, conta do último treino.
- **Motivos novos de fechamento** (`alerts.close_reason`, `alert_events.reason`): `planned_absence` ("a ausência foi combinada") e `no_class_days` ("não houve aula nesses dias"). Precisam entrar em `CLOSE_REASON_TEXT` (`src/components/actions/history.tsx`).
- **`details` do aviso** (`list_alerts`, `get_alert`): `days` continua sendo dias corridos, porque a frase é "não treina há N dias". Entrou `no_class_days`, quantos deles não tiveram aula na última conferência; só vem quando há algum. A mensagem pronta pode usar `days - no_class_days`.
- **"Ainda não vieram":** trocar a consulta de `src/lib/data/never-came.ts` por `never_came_students(p_academy_id)`: dono e administrador. Devolve `student_id`, `full_name`, `class_names text[]`, `first_absence_on`, `counted_days` (7 ou mais, já sem os dias sem aula). Para o botão do WhatsApp, o contato sai das mesmas leituras que a tela já usa na ficha.

## 4. Chamada
- **Prazo do professor: 72 horas** depois do fim da aula, em abrir, marcar, fechar, reabrir, cancelar e trocar o professor. O dono e o administrador continuam sem prazo. `CORRECTION_WINDOW_HOURS` e os textos já mudaram nesta parte, porque um teste compara os dois lados.
- **Aula experimental do dia:** `class_day_trials(p_class_id, p_on date)`: dono, administrador e professor. Devolve `visitor_name` e `age` (pode vir vazia, em adulto). Só interessados com a experimental marcada para **aquela turma e aquele dia**, de hoje a 3 dias atrás; fora disso, vem vazio. Do menor sai só o primeiro nome dele, nunca o do responsável. Quem já virou aluno sai daqui e aparece na chamada. Sem turma escolhida no agendamento, não aparece: a tela de Interessados deve pedir a turma. Erro: `not_found`.

## 5. Portal
`portal_overview` tem duas colunas novas no fim: `no_class_from` e `no_class_until`. Vêm preenchidas quando a próxima aula da grade do aluno cai num dia em que todas as turmas dele estão sem aula. `next_class_*` já pula esses dias, também com recessos seguidos e folga entre eles; a procura vai até 18 semanas, e aí vem nulo. Com folga entre os recessos, `no_class_until` é o último dia parado antes da próxima aula.
- Texto sugerido: "Sem aula de 24/12 a 01/01. Próximo treino: 04/01". Se `no_class_from` é hoje: "Sem aula até 01/01".
- **O motivo não aparece à família**, nem quais outras turmas pararam.
- **Com quem falar para pagar:** `academy_phone`, também no fim do `portal_overview`. É o telefone de Configurações (`academy_settings.phone`), só números com DDD, de 10 a 13. Sem telefone cadastrado, vem **nulo**: a tela mostra "Fale com a academia", sem botão. Só para quem tem vínculo válido no portal daquela academia; nada mais das Configurações sai.

## 5b. Convite da equipe e do portal
`get_invitation_preview` e `get_portal_invitation_preview` têm `wrong_account` no fim:
- **verdadeiro:** a conta conectada é outra. Oferecer "Sair e entrar com o e-mail do convite", com o `email_hint` mascarado;
- **falso:** é a conta certa (maiúsculas não importam);
- **nulo:** a conta ainda não confirmou o e-mail. Seguir o caminho de hoje.

O e-mail inteiro do convite continua sem sair. Quem não está conectado continua recebendo `not_authenticated`. Quem recusa a conta errada continua sendo o aceite.

## 6. Exportação
`export_academy_data` traz `no_class_periods` e `student_planned_absences`, e o ZIP já tem os dois arquivos (`src/lib/export/academy.ts`).

## 7. Resultados
`academy_results` e `academy_results_rows` têm a mesma forma. Mudou a conta:
- **Novas matrículas:** não conta a ficha arquivada em até 7 dias depois do cadastro sem nenhuma presença nem pagamento, nem quem saiu e voltou no mesmo dia (ou voltou e saiu no mesmo dia).
- **Retenção (as saídas):** a mesma ficha também não conta como saída. Quem ficou mais de 7 dias continua contando no mês em que contou. Sair e voltar no mesmo dia já não contava.

## 8. "Sua semana": de onde sai cada número
| Número | De onde | Quem |
|---|---|---|
| Aulas dadas | `class_sessions` com `status = 'closed'` e `session_date` no período (contagem) | dono, administrador, professor |
| Presença | `attendance` dessas aulas: presentes ÷ (presentes + faltas), duas contagens | os mesmos |
| Quem faltou a todas | **função nova** `absent_all_sessions(p_academy_id, p_from, p_to)`: `student_id`, `full_name`, `class_names text[]`, `absences`, `away_until` (preenchido se a ausência está combinada e ele não tinha voltado). Até 31 dias; erro `invalid_period` | os mesmos |
| Quanto entrou | os pagamentos do período, sem os estornados, como no Caixa (19a) | dono e administrador (o financeiro vê no Caixa) |
| Pendências | "Aulas sem chamada" (a leitura da Frequência) e `alert_counts` | cada papel vê os seus tipos |

O professor não recebe dinheiro: a RLS de `payments` e `invoices` já recusa, e a função nova não devolve valor nenhum.

## Permissões na tela (`src/lib/permissions/roles.ts`)
`manageNoClassDays` (dono, administrador), `managePlannedAbsence`, `seeDayTrials` e `seeAbsentAll` (dono, administrador, professor). `seeNeverCame` já existia.

## Versão antiga com o banco novo
- O professor continua vendo 48 horas na tela antiga; o banco aceita 72. Nada que ela oferece passa a ser recusado.
- `portal_overview` só ganhou colunas no fim. Os motivos novos de fechamento caem no texto padrão ("a situação mudou").
- A tela antiga ainda mostra o dia sem aula em "Aulas sem chamada": some quando a tela nova entrar.
- Voltar a versão do app não pede voltar o banco.
