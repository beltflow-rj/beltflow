# Sprint 04 — Plano: graduação

**Status:** **Aprovado pelo fundador em 18/12/2026**, junto com a Sprint 03. D-S4-0 respondida: começar com o padrão IBJJF editável; as regras do fundador prevalecem quando chegarem. Nenhum código escrito ainda. Versão revisada em 18/12/2026, depois de três revisões (regras do projeto, domínio e escopo).
**Começa quando:** o fundador aprovar a Sprint 03 e este plano e responder à D-S4-0 (seção 11). O commit final da Sprint 03 é condição técnica, não autorização: o CLAUDE.md e o ROADMAP mandam parar para aprovação entre uma sprint e outra.
**Base:** o commit final da Sprint 03 na `feature/sprint-03-classes` (D-S4-15). A branch nova, `feature/sprint-04-graduation`, passa para cima de `develop` (rebase) quando a Sprint 03 for integrada. Push e PR só com autorização.
**Janela:** o roadmap reserva 08–12/01/2027, dividida com as mensalidades (Sprint 05). O prazo dado ao fundador é o MVP em código entre o fim de dezembro e a primeira semana de janeiro (PROJECT_MEMORY), o que aperta as Sprints 04, 05 e 06. A linha de corte está na seção 10.
**Aceite do roadmap:** "adulto/infantil, graus, critérios, histórico, aprovação autorizada, sem promoção automática".
## Resumo para o fundador (uma página)
- **O que muda para a academia:** uma tela "Graduação" mostra quem está pronto para ser avaliado para o próximo grau ou a próxima faixa, com o motivo de cada critério (idade, tempo de faixa e aulas, da frequência da Sprint 03). O mestre aprova com uma confirmação, e o histórico guarda quem aprovou, quando e por quê. O app só calcula e mostra: nunca promove ninguém sozinho, e nenhuma IA participa.
- **Regras:** o padrão vem do Sistema Geral de Graduação da IBJJF/CBJJ (v3.3, junho de 2026), com fontes na pesquisa. A regra oficial (idades, tempos mínimos, passagem para o adulto aos 16) não se edita; os critérios da academia (tempo entre graus, número de aulas) o dono ajusta. Cada passo mostra as duas situações, e aprovar fora de qualquer uma pede justificativa e deixa um selo.
- **Quem aprova:** o dono e os professores que o dono marcar com "Aprova graduações", todos com ficha de professor e faixa. Ninguém gradua a si mesmo. O histórico não se edita: um engano se corrige anulando o passo mais recente, com motivo.
- **O que preciso de você antes de começar:**
  1. aprovar a Sprint 03 e este plano;
  2. responder à D-S4-0 (recomendo começar já, com o padrão IBJJF editável);
  3. mandar as suas regras de graduação, que prevalecem sobre a pesquisa;
  4. o material jurídico sobre histórico de menores, quando tiver.
- **Decisões principais** (todas na seção 11, com alternativas): D-S4-1 quem aprova; D-S4-4 padrão IBJJF copiado para cada academia; D-S4-6 aprovar fora dos critérios com justificativa e selo; D-S4-7 confirmar a faixa atual de cada aluno antes da primeira graduação; D-S4-13 o financeiro vê só a faixa atual.
- **Tamanho e prazo:** é uma sprint maior que a 03 (4 tabelas, 7 funções no banco, 4 telas novas e ajustes na ficha, na equipe, na lista de alunos e no início). Se apertar, a seção 10 diz o que sai primeiro; testes, a passagem aos 16 e os dois selos não saem.
- **Fora daqui:** certificado em PDF (Sprint 06), portal do aluno (Sprint 07), avisos automáticos (Sprint 08), cerimônia em lote e importação de planilha (depois da entrevista com o mestre).

**Pesquisa:** `docs/sprints/sprint-04/research-graduation.md`. Os códigos F1.1, F3.4 etc. citados aqui são fatos de lá, com fonte. O que não tem código é proposta. As regras de graduação do fundador, quando chegarem, prevalecem sobre a pesquisa e sobre as recomendações deste plano (D-S4-0).

## 1. Objetivo
O mestre abre uma tela e vê quem está pronto para ser avaliado para o próximo grau ou a próxima faixa, com o motivo de cada critério: idade, tempo de faixa e aulas, que vêm da frequência da Sprint 03. Ele aprova com uma confirmação, e o histórico guarda quem aprovou, quando e por quê. O sistema só calcula e mostra: nunca promove ninguém, e nenhuma IA participa. As regras oficiais da IBJJF/CBJJ (idades, tempos mínimos com as reduções e passagem aos 16) ficam separadas dos critérios da casa, que o dono ajusta, e cada passo mostra as duas situações.

Para o OaaS, a sprint entrega a base do sinal "Elegibilidade → Solicitar revisão do mestre" (OUTCOMES): a elegibilidade calculada e as aprovações registradas. O sinal registrado (ação, responsável, status, resultado e evidência) e o indicador "Avaliações realizadas" chegam com os avisos (Sprint 08), porque uma avaliação que não vira aprovação ainda não fica registrada; o aluno vê a própria faixa no portal (Sprint 07). O que já dá para medir é **graduações aprovadas por mês, dentro e fora dos critérios** (anuladas fora), contadas no histórico por uma consulta documentada e testada. Nada aqui alega causalidade com a retenção.

## 2. Fora do escopo (e onde entra)
| Item | Onde |
|---|---|
| Certificado em PDF, com a cópia dos dados da graduação, e verificação pública | Sprint 06 |
| Sistema infantil mensal (11 graus, graus coloridos) e graus desenhados na ponteira do `BeltChip` | Sprint 06, junto com o certificado; o `declared_degree` passa a ir até 11 nessa hora |
| Taxa de exame e cobrança ligada à graduação | Sprint 05 |
| Portal do aluno e do responsável (faixa, grau, tempo, frequência) | Sprint 07 |
| Sinal OaaS registrado, avisos automáticos de "pronto para avaliação" e indicação pelo professor com aviso ao mestre | Sprint 08 (Intelligence) |
| Avaliação técnica com notas, currículo e exame (`evaluation_criteria`, `technical_evaluations`) | Sprint 09 (evolução) |
| Cerimônia em lote (aprovar vários de uma vez) | Depois (PRD) |
| Ponto de partida em lote e importação de planilha com o histórico dos alunos | Antes do piloto, depois da D10 (D-S2-8 e D-S4-17) |
| Registro na federação, data de registro, diploma e integração com IBJJF ou CBJJ | Fora do MVP (PRD); a data de registro depende da D10 (seção 10) |
| Elegibilidade da preta em diante (graus da preta e troca para as vermelhas), que depende de atividade comprovada na federação (F5.5 a F5.7) | Depois da D10; aqui só o registro (regra 13) |
| Exclusão a pedido do titular (LGPD), inclusive dos textos do histórico de graduação | Fluxo próprio antes do piloto (SECURITY.md; regra 14) |

## 3. Modelo de dados (migration nova, versionada)
Migration `20261221000100_graduation.sql`. A migration da Sprint 03 não é editada, e os carimbos `20261220…` ficam para as correções dela.

| Tabela | Campos principais | Observações |
|---|---|---|
| `belt_systems` (trilhas) | `id`, `academy_id`, `track` (`kids`, `adults`), `template_version` (`ibjjf-3.3-2026-06`), `reviewed_by`, `reviewed_at` | **Uma por academia e trilha**, criada com a academia e copiada do padrão (auditoria A9 do `DATABASE.md`). `reviewed_at` nulo = "padrão a confirmar"; o aviso é por trilha |
| `belt_levels` (faixas da trilha e critérios da academia) | `id`, `academy_id`, `system_id`, `belt` (`belt_color`), `position`, `active`, `max_degrees` (0–10), `min_months_in_belt`, `degree_min_months`, `belt_min_classes`, `degree_min_classes`, `require_all_degrees` | **Uma linha por faixa**, não por grau; única por trilha e faixa e por trilha e posição. **Só critérios da academia:** idades, tempos mínimos oficiais, reduções e passagem aos 16 não ficam aqui e não se editam (vêm de `private.official_rules`, pela `template_version`). Faixas e ordem vêm do padrão (nada fora do `belt_color`); o dono liga, desliga e muda os números. Número nulo = não se aplica |
| `graduations` (histórico) | `id`, `academy_id`, `student_id`, `level_id`, `degree`, `kind` (`starting_point`, `promotion`, `track_change`), `graduated_on`, `belt_since` e `prior_kids_belt` (só no ponto de partida), `within_official`, `within_academy`, `official_exceptions`, `criteria_snapshot` (jsonb), `justification`, `notes`, `approved_by`, `approved_at`, `approver_name`, `approver_belt`, `approver_degree`, `voided_by`, `voided_at`, `void_reason`, `voider_name` | **Imutável:** o banco recusa UPDATE e DELETE, inclusive de função privilegiada, de trigger aninhado e de ação de FK (o guard não tem a exceção de `pg_trigger_depth` do `forbid_change`), menos a anulação (uma vez, com motivo). **Um passo ativo por aluno, faixa e grau** (índice único parcial) e um ponto de partida ativo por aluno. Fora da regra ou do critério só com justificativa (CHECK). Aluno com `on delete restrict`. `approved_by` e `voided_by` sem FK, com a cópia do nome ao lado: a conta de quem aprovou pode ser apagada sem mexer no histórico, e o trigger do aprovador confere quem é na hora da gravação |
| `student_ranks` (faixa atual) | `student_id` (PK), `id` (identifica a linha na auditoria, como em `attendance`), `academy_id`, `graduation_id`, `level_id`, `track`, `belt`, `degree`, `belt_since`, `last_graduated_on` | **Fonte única da faixa atual**, derivada do histórico e regravada só por `private.refresh_student_rank`, na mesma transação de cada RPC de graduação. Sem linha = faixa não confirmada (ou todo o histórico anulado) |

- **Tabelas antigas.** Nenhuma coluna nova; mudam só funções, mais o CHECK da D-S4-18, se aprovado:
  - `update_student` é substituída com a mesma assinatura para (a) travar a faixa declarada desde a primeira confirmação, mesmo que todo o histórico seja anulado depois (`belt_already_confirmed`), e (b) recusar data de nascimento posterior à data mais antiga do histórico ativo (`birth_date_after_graduation`);
  - `academy_memberships.permissions` já aceita `graduation.approve` (D6), e `change_member_role`, `remove_member` e `accept_invitation` já apagam a marca de quem deixa de ser professor.
- **Escrita:** só por RPC `SECURITY DEFINER` com `search_path = ''` e `require_role` com lista literal. Toda RPC confere que cada id recebido (aluno, faixa, trilha, graduação, vínculo) é da academia, senão `not_found`, e devolve só chaves traduzidas (uma violação de unicidade, 23505, vira a chave do caso, nunca erro bruto). As que mexem no histórico ou na faixa declarada (as três de aprovação e `update_student`) travam a linha do aluno (`for update`) antes das regras e conferem tudo de novo depois da trava; as outras travam a própria linha (trilha ou vínculo).
  - `save_belt_system(system_id, levels)`: dono; JSON estrito só com os critérios da academia e exatamente as faixas da trilha, como em `save_class`; a primeira faixa fica ativa; marca a trilha como revisada;
  - `set_graduation_approver(membership_id, allowed)`: dono; liga ou desliga a marca de um professor ativo (vínculo `active` com papel `instructor`); idempotente; a mudança vai para o `audit_logs` pela auditoria que `academy_memberships` já tem;
  - `confirm_starting_belt(student_id, level_id, degree, belt_since, degree_since, prior_kids_belt, notes, justification)`: aprovador; ponto de partida, só para aluno sem histórico ativo (regra 4); quem perde uma corrida leva `belt_already_confirmed`;
  - `approve_graduation(student_id, level_id, degree, graduated_on, official_exceptions, notes, justification)`: aprovador; recalcula as duas situações na data escolhida e grava a cópia do aprovador e dos critérios; quem perde uma corrida pelo mesmo passo leva `graduation_not_forward`;
  - `void_graduation(graduation_id, reason)`: só o passo ativo mais recente do aluno, pelo dono ou por quem o aprovou (D-S4-12); a corrida com uma aprovação leva `graduation_not_latest`;
  - nas três RPCs de aprovação, `cannot_graduate_self` quando o aluno é o próprio aprovador (`students.profile_id = auth.uid()`).
- **Leitura calculada**, também por função `SECURITY DEFINER` com `search_path = ''` e `require_role` com lista literal:
  - `graduation_eligibility(academy_id, student_id, on_date)`: `require_role(academy_id, array['owner','admin','instructor'])`, e o financeiro leva `forbidden`. Com `student_id`, exige `students.academy_id = academy_id` (senão `not_found`) e devolve o aluno mesmo fora das listas, com o motivo; sem ele, todos os alunos das listas (regra 3). `on_date` nulo = hoje no fuso da academia. Devolve, por aluno e passo, a faixa atual, o destino, cada critério (exigido, alcançado, situação e origem: IBJJF ou academia), as reduções aplicadas e os avisos;
  - `student_belts(academy_id)`: os quatro papéis; devolve só aluno, trilha, faixa e grau atuais (D-S4-13). A lista de alunos e o cabeçalho da ficha leem por ela;
  - o cálculo mora num núcleo só (`private.step_criteria`), usado também pela aprovação: uma regra, no banco, como a frequência desde o `88c5ed6`. O TypeScript não recalcula nada.
- **Auxiliares (`private`)**, todas `SECURITY DEFINER` com `search_path = ''`, inclusive as dos triggers: `has_permission`; `graduation_age`; `official_rules` (regras oficiais por `template_version`); `step_criteria`; `refresh_student_rank`; `graduations_guard` (imutabilidade, que compara a linha sem as colunas da anulação); `graduations_approver_guard` (regra 1); e `seed_graduation_template` (trigger `academies_init_graduation` e carga das academias existentes pela mesma função, idempotente).
- **Aprovador:** vínculo `active` na academia da linha, com papel `owner`, ou `instructor` com a marca, e ficha de professor ativa com faixa ligada ao vínculo (`instructors.membership_id`, D-S4-14). Professor ativo é vínculo `active` com papel `instructor`; a ficha é exigência de quem aprova, não da marca. A cópia (`approver_name`, `approver_belt`, `approver_degree`) vem dessa ficha na hora da aprovação, e a identidade de fato é `approved_by`.
- **Isolamento:** `unique (academy_id, id)` e FKs compostas `(academy_id, ...)` para trilha, faixa, aluno e graduação. RLS só de SELECT nas quatro tabelas, só para dono, admin e professor (D-S4-13). Nenhum INSERT, UPDATE ou DELETE para `authenticated`; grants explícitos; `revoke` de `public` e `anon` em toda função nova.
- **CHECKs com nome** (o db-mirror exige), por exemplo `belt_levels_degree_range`, `graduations_void_consistency`, `graduations_justification_when_outside`, `graduations_start_dates`, `graduations_notes_length`, `graduations_official_exceptions_values` e `graduations_prior_kids_belt`.
- **Índices:** além dos únicos, os da contagem de aulas (presença por aluno) e do histórico (aluno e data), conferidos pela medição de desempenho (A12).
- **Datas:** `graduated_on` e `belt_since` são datas locais no fuso da academia, e o "hoje" vem de `private.today_in`. `approved_at` e `voided_at` são `timestamptz`. O passo mais recente é o de maior `graduated_on` e, no mesmo dia, o de maior `approved_at`.
- **Auditoria:** as quatro tabelas entram no `audit_row`, todas com `entity_id`. O versionamento dos critérios segue a D-S4-16.
- **Enums novos:** `belt_track` e `graduation_kind` (tipos regenerados).
- **Erros novos** (mensagens em `src/lib/errors.ts`): `belt_not_confirmed`, `belt_already_confirmed`, `student_not_graduable`, `graduation_not_forward`, `graduation_date_invalid`, `justification_required`, `degree_out_of_range`, `belt_level_inactive`, `graduation_not_latest`, `graduation_voided`, `void_reason_required`, `void_not_own`, `cannot_graduate_self`, `approver_profile_required`, `approver_must_be_instructor`, `invalid_official_exception`, `birth_date_after_graduation` e `invalid_belt_rules`. O `reason_required` continua só do cancelamento de aula.
- **Seed sintético**, gravado pelas RPCs com o JWT do aprovador sintético, como os pgTAP fazem (se não der, INSERT com o aprovador sintético, que passa pelo trigger, e `refresh_student_rank` para cada aluno):
  - login `demo.aprovador@beltflow.test`, professor com a marca, ligado à "Professora Convidada (teste)", faixa preta com 1 grau (caso do aviso na promoção à preta); o `demo.professor@` continua sem a marca; o dono já tem ficha ("Mestre Demo (teste)", preta com 4 graus);
  - a maioria dos alunos com faixa confirmada e datas no passado, cobrindo as listas (prontos, próximos, sem critério definido e a confirmar);
  - casos da tabela 5A: um aluno de 16 anos no ano na trilha infantil, um ex-azul juvenil, um marrom pronto para a preta (para o aviso do aprovador), um afastado, uma graduação anulada e um aluno com aulas anteriores à primeira chamada (dados parciais).

## 4. Permissões (proposta, espelhada em SQL e TS com testes)
| Ação | Dono | Admin | Professor | Financeiro |
|---|---|---|---|---|
| Ver faixa, grau e trilha atuais do aluno | ✅ | ✅ | ✅ | ✅ só por `student_belts` (D-S4-13) |
| Ver elegibilidade, histórico com datas e critérios | ✅ | ✅ | ✅ | ❌ (D-S4-13) |
| Editar os critérios da academia | ✅ | ❌ | ❌ | ❌ (D-S4-2) |
| Ligar "Aprova graduações" de um professor | ✅ | ❌ | ❌ | ❌ (D-S4-2) |
| Desligar a marca | ✅ | Só indiretamente, trocando o papel ou removendo o professor, como desde a Sprint 01 (aceito: reduz privilégio, não eleva) | ❌ | ❌ |
| Confirmar a faixa atual (ponto de partida) | ✅ | ❌ | ✅ só com a marca (D-S4-1) | ❌ |
| Aprovar graduação (grau, faixa ou passagem para o adulto) | ✅ | ❌ | ✅ só com a marca (D-S4-1) | ❌ |
| Anular graduação, com motivo | ✅ qualquer passo mais recente | ❌ | ✅ só com a marca e só o que ele aprovou (D-S4-12) | ❌ |
| Mudar a faixa declarada no cadastro, até a primeira confirmação | ✅ | ✅ | ✅ | ❌ |
| Aprovar, confirmar ou anular a própria graduação | ❌ | ❌ | ❌ | ❌ |

- **Quem aprova:** o dono ou o professor com a marca, sempre com ficha de professor ativa com faixa (D-S4-14).
- **Espelho:** `can.seeCurrentBelt`, `can.seeGraduation`, `can.manageGraduationRules`, `can.grantGraduationApproval` e `can.graduationApproverRole` (só o portão do papel, dono e professor, com um nome que não parece a decisão), mais as decisões finais `canApproveGraduation(role, permissions)` e `canVoidGraduation(role, permissions, approvedBy, userId)`. É o mesmo par de `can.takeAttendance` e `canEditSession`. Um teste estático falha se `can.graduationApproverRole` aparecer fora de `roles.ts` e do db-mirror.
- **Banco:** nas três RPCs de aprovação, o professor sem a marca leva `forbidden` (`if v_role = 'instructor' and not private.has_permission(...)`). O db-mirror ganha um leitor para essa linha, como o da janela de 48 h.
- **App:** `requireAcademy` já traz `membership.permissions`; a tela decide com `canApproveGraduation` e `canVoidGraduation`, e o banco confere de novo. As Server Actions conferem contra a academia da URL todo id que recebem: aluno, faixa, graduação, trilha (`save_belt_system`) e vínculo (`set_graduation_approver`).

## 5. Regras de negócio
1. **Elegibilidade não é aprovação.** O banco calcula e a tela mostra. Um registro no histórico só nasce de `confirm_starting_belt` ou `approve_graduation`, chamadas por um aprovador, e guarda quem aprovou, quando, a data e a observação. Nenhum trigger, rotina, importação ou IA grava graduação, e não há escrita em lote nesta sprint (D-S4-17). O banco garante isso em três camadas:
   - as RPCs;
   - o trigger `graduations_approver_guard`, que recusa todo INSERT, até do seed e de SQL direto, sem `approved_by`, com `approved_by` diferente de `auth.uid()` quando há sessão, ou de quem não é aprovador ativo na academia da linha naquele momento; na anulação, confere `voided_by` do mesmo jeito;
   - o db-mirror, que confere que só `confirm_starting_belt` e `approve_graduation` inserem em `graduations`, só `void_graduation` atualiza e só `refresh_student_rank` escreve em `student_ranks`.
2. **Ninguém gradua a si mesmo.** As três RPCs recusam com `cannot_graduate_self` quando o aluno está ligado ao login de quem aprova (`students.profile_id = auth.uid()`). Hoje `profile_id` fica nulo até o portal (Sprint 07); a regra já vale para quando for preenchido. Quem gradua o professor ou o dono que também treina como aluno é pergunta para o mestre (seção 12, pergunta 2).
3. **Quem entra nas listas e quem pode ser graduado.**
   - Ativos e experimentais não arquivados entram nas listas; afastados (`on_leave`) entram com o aviso "Afastado" (o tempo continua contando; congelar pede migration, seção 10).
   - Inativos, cancelados e arquivados ficam fora das listas e de "Faixa a confirmar", e as RPCs recusam com `student_not_graduable`; a ficha mostra o motivo.
   - Um cartão por aluno, com todos os passos dele (por exemplo, o próximo grau e a próxima faixa). O aluno entra na lista do melhor estado entre os passos: passagem para o adulto, pronto, próximo e sem critério definido, nessa ordem. As contagens, na tela e no card do início, são de alunos.
4. **Ponto de partida.** A faixa declarada (D-S2-6) não vira histórico sozinha. O aprovador confirma faixa, grau, "na faixa desde", "último grau em" e, se houver, a faixa infantil anterior (usada nas reduções oficiais), com a declarada já preenchida (D-S4-7); grau declarado acima do limite da faixa vem vazio, com aviso. Pede justificativa e grava o selo:
   - "Fora da regra da IBJJF": faixa fora da idade oficial na data da confirmação, como criança (menos de 16 no ano) na trilha adulta ou 8 anos na laranja, que começa aos 10. Quem já fez 16 e ainda está na infantil não leva selo, porque a passagem aparece em seguida;
   - "Fora do critério da academia": faixa acima da declarada, ou aluno que já teve qualquer histórico, ativo ou anulado.

   Até a confirmação, o aluno fica em "Faixa a confirmar", fora da elegibilidade. A declarada trava na primeira confirmação e não destrava mais. Anular o ponto de partida devolve o aluno a "Faixa a confirmar" e apaga a linha dele em `student_ranks`, mas reconfirmar pede justificativa: isso fecha o atalho "anular tudo e reconfirmar mais alto" (pgTAP e sabotagem).
5. **Próximos passos.** Para cada aluno com faixa confirmada, o banco calcula o próximo grau (se ainda há grau na faixa) e a próxima faixa ativa da trilha; pular grau ou faixa é possível, com justificativa (regra 8). Dois casos especiais:
   - **Passagem para o adulto** (art. 2.2.3; F3.4 e F3.9): na trilha infantil, a partir de 1º de janeiro do ano em que o aluno faz 16 (idade do ano 16 ou mais, inclusive quem já passou disso e continua na infantil), o único passo é a passagem:
     - confere só a idade do ano e o destino da tabela oficial; ignora tempo, aulas e "todos os graus", que o documento não pede;
     - destinos: branca continua branca (mudança de trilha sem promoção, `kind = 'track_change'`, e o tempo de branca continua contando); grupos cinza, amarelo e laranja vão para a azul; grupo verde vai para a azul ou a roxa, as duas dentro da regra;
     - fica sempre "pronto", numa lista própria ("Passagem para o adulto"), mesmo sem critério da academia;
     - chega com grau 0 por padrão, editável, porque o documento não fala de grau;
     - só sai "Fora da regra da IBJJF" se o destino não for o da tabela;
     - aplicar a regra às faixas listradas do grupo (cinza e branca, verde e preta etc.) é leitura do quadro de idades, porque o artigo cita só as cores (F3.10);
     - nunca acontece sozinha no aniversário: precisa de aprovação.
   - **Da preta em diante** só há registro, sem passo calculado (regra 13).
6. **Critérios de cada passo**, calculados na data da graduação (na lista, na data de hoje):
   - **de qual faixa vem cada um:** a idade vem da faixa de destino ("Idade mínima para receber esta faixa"); o tempo, as aulas e "todos os graus" vêm da faixa atual ("Tempo mínimo nesta faixa antes da próxima"). Da branca para a azul, os 24 meses da azul não contam: valem para sair da azul;
   - **idade do ano:** ano da data da graduação menos ano de nascimento (F3.3). Uma graduação lançada em 05/01/2027 com data de 20/12/2026 usa 2026;
   - **tempo**, em meses completos: para grau, desde a última graduação; para faixa, desde a entrada na faixa atual. Conta da graduação na academia; a IBJJF conta do registro na federação (F4.8, D-S4-8), e a tela diz isso;
   - **aulas:** presenças em aulas não canceladas; a avulsa conta, falta e justificada não. Para grau (`degree_min_classes`), desde a última graduação; para faixa (`belt_min_classes`), desde a entrada na faixa. A contagem aparece sempre, mesmo sem critério;
   - **dados parciais:** se o período começa antes da primeira chamada registrada na academia, o critério de aulas mostra a contagem com "dados parciais" e não conta na situação (nem cumpre, nem bloqueia). Vale a primeira chamada da academia, não a da turma do aluno, porque antes dela o app não tem frequência de ninguém, e o aluno pode ter mudado de turma;
   - **todos os graus** antes da próxima faixa, quando a faixa atual exige.
7. **Duas situações por passo** (D-S4-6):
   - **Regra da IBJJF** (oficial, do template versionado, sem edição): idade do ano para a faixa de destino (F2.2, F3.1); tempo mínimo da faixa atual com as reduções (F4.2 a F4.5); a passagem aos 16; no infantil, nenhum tempo mínimo (F4.1). A isenção do juvenil (16 e 17 anos: branca e azul sem mínimo; roxa só vai à marrom aos 18, F3.5) vale só para a regra oficial, nunca para os critérios da academia.
   - **Critério da academia:** o que o dono salvou (tempo na faixa, tempo entre graus, aulas e "todos os graus") e a ordem dos passos.
   - **Reduções oficiais calculadas, "conforme o histórico do BeltFlow"** (a IBJJF olha o próprio cadastro):
     - a faixa foi obtida como juvenil quando o ano da entrada nela (data da graduação, ou "na faixa desde" do ponto de partida) menos o ano de nascimento dá 16 ou 17;
     - a passagem pela trilha infantil sai do histórico ou da "faixa infantil anterior" do ponto de partida;
     - azul para roxa, aos 18 ou mais: 12 meses para ex-cinza, amarela ou laranja (art. 3.1.3 II b); sem mínimo para ex-verde (II c) ou ex-azul juvenil (II d);
     - roxa para marrom: 12 meses para ex-azul juvenil (III b); sem mínimo para ex-laranja ou verde que também foi azul juvenil (III c), ou para ex-roxa juvenil (III d).
   - **Exceção oficial declarada** (`official_exceptions`), para o que o histórico não prova: campeão mundial adulto na faixa atual (II e, III e, IV b; e, na marrom, a preta aos 18, art. 2.1.2), e faixa infantil ou juvenil de antes do app. É uma lista fechada, e o banco confere se o item vale para o passo (`invalid_official_exception`). A exceção fica na cópia dos critérios, com quem declarou, e tira só o selo da IBJJF.
   - **Situação do passo:**
     - "pronto para avaliação": regra da IBJJF cumprida e todo critério da academia cumprido, com pelo menos um critério de tempo ou de aulas maior que zero (oficial depois das reduções, ou da academia); a passagem para o adulto é sempre pronta;
     - "próximo": idade e graus em ordem, e cada critério de tempo e de aulas com pelo menos 75% cumprido (18 de 24 meses, por exemplo);
     - "sem critério definido": nenhum critério de tempo nem de aulas maior que zero; no padrão, a branca adulta, os graus do adulto e a azul juvenil. Fica no grupo "Sem critério definido" da tela, nunca escondido;
     - "ainda não": o resto (por exemplo, falta idade); aparece só na ficha.
8. **Fora dos critérios.** Aprovar um passo que não cumpre a regra da IBJJF, que não cumpre um critério da academia ou que não é o próximo (pular grau ou faixa) exige justificativa de 10 a 500 caracteres e uma confirmação a mais. O registro guarda as duas situações e a cópia dos critérios, e cada selo aparece separado: "Fora da regra da IBJJF" e "Fora do critério da academia". Pular uma faixa no adulto sai fora da regra da IBJJF, porque a ordem e os mínimos de cada faixa são oficiais (F1.1, F4.2); no infantil, que não tem mínimo (F4.1), e ao pular grau, sai só fora do critério da academia. A tela consulta a elegibilidade na data escolhida antes de enviar; se o banco ainda pedir justificativa (`justification_required`), o formulário abre o campo sem perder o que foi digitado.
9. **Só para a frente, em ordem.** O destino fica acima da faixa atual, na mesma trilha ou na passagem para o adulto. A data vai da última graduação até hoje, no fuso da academia, nunca antes do nascimento (D-S4-11). Não há rebaixamento: anular devolve à faixa anterior, e só o dono ou quem aprovou anula (regra 10).
10. **Histórico imutável.** Nada é editado nem apagado. Corrigir é anular o passo mais recente (motivo, quem, quando) e registrar o certo (D-S4-12). O professor com a marca anula só o que ele aprovou; o dono anula qualquer passo. Duas aprovações do mesmo passo ao mesmo tempo gravam uma só.
11. **Faixa atual numa fonte só** (`student_ranks`): a lista de alunos, o cabeçalho e a ficha mostram essa faixa. Sem ela, mostram a declarada com o rótulo "declarada".
12. **Data de nascimento depois do histórico.** `update_student` recusa data de nascimento posterior à data mais antiga do histórico ativo ("na faixa desde" do ponto de partida). Corrigir a data muda a idade do ano e a elegibilidade dali em diante, mas não o histórico, que guarda a idade usada na cópia dos critérios. O formulário avisa isso quando o aluno tem histórico, e a mudança fica no `audit_logs`.
13. **Faixa preta em diante.** O app registra a faixa e os graus aprovados, sem "pronto" nem "próximo". Os graus da preta têm tempos mínimos e dependem de atividade comprovada na federação (F5.5 a F5.7); a troca de faixa tem prazos obrigatórios (31, 7 e 10 anos, F4.7), que dependem da mesma atividade. A ficha mostra o tempo na faixa e a idade como informação, com a nota "a federação confere os anos de atividade".
14. **Menores e privacidade.** Observação e justificativa avisam para não registrar dados de saúde, e as duas têm limite de tamanho (CHECK com nome). O financeiro vê só faixa, grau e trilha atuais. Nada sai do app: sem mensagem e sem página pública. A exclusão a pedido do titular vai exigir uma migration no guard: uma função própria e auditada que apaga os textos (observação, justificativa e motivo), desenhada com o fluxo da LGPD antes do piloto e com o material jurídico do fundador.
15. **Avisos**, cada um com um caso no pgTAP ou no Vitest:
    - "Afastado": status `on_leave`;
    - "Dados parciais": regra 6;
    - "Redução oficial aplicada", com o item do artigo, "conforme o histórico do BeltFlow": regra 7;
    - do aprovador, na aprovação e na confirmação: abaixo da preta (a IBJJF pede faixa preta filiado para aprovar a filiação, F6.1) e promoção à preta por quem tem menos de 2 graus (F6.2), contando vermelha e preta, vermelha e branca e vermelha como 7º, 8º e 9º graus. O texto diz "registrado no BeltFlow", nunca "certificado". Ficha sem faixa não é aviso, é erro (`approver_profile_required`, D-S4-14).

### 5A. Tabela de regras com exemplos
Aprovada junto com o plano e copiada para o contrato do banco (`docs/sprints/sprint-04/`). Data de referência: 18/12/2026; academia no padrão, sem critério de aulas, salvo quando a linha diz outra coisa.

| # | Entrada | Passo | Situação e motivo |
|---|---|---|---|
| E1 | Infantil, laranja há 2 meses, com 1 grau; nasceu em 2010 | Passagem: azul, grau 0 | Pronto e dentro da regra: só idade e destino contam |
| E2 | Infantil, verde e preta; nasceu em 2010 | Passagem: azul ou roxa | Pronto; os dois destinos dentro da regra |
| E3 | Infantil, branca com 2 graus; nasceu em 2009 (17 no ano) | Passagem: branca adulta | Pronto; mudança de trilha, sem promoção |
| E4 | Como E1, aprovado para roxa | Roxa | Fora da regra da IBJJF (destino fora da tabela): justificativa |
| E5 | Infantil, cinza com 3 graus há 12 meses; 8 anos | Cinza e preta | Pronto pelo critério da academia (trimestral); idade do grupo dentro da regra |
| E6 | Infantil, cinza e preta com 3 graus há 12 meses; 6 anos | Amarela e branca | Ainda não: o grupo amarelo começa aos 7 |
| E7 | Adulto, branca há 3 anos; 25 anos | Azul | Sem critério definido: a branca não tem mínimo oficial, e a academia não definiu |
| E8 | Como E7, com "tempo nesta faixa: 12 meses" salvo pelo dono na branca | Azul | Pronto: o critério vem da branca; os 24 meses da azul valem para sair dela |
| E9 | Adulto, azul há 26 meses; 30 anos; sem histórico infantil nem juvenil | Roxa | Pronto: 24 meses oficiais cumpridos |
| E10 | Como E9, com 19 meses | Roxa | Próximo: 19 de 24 meses (79%) |
| E11 | Adulto, 28 anos; azul desde 06/2025, já adulto; faixa infantil anterior: laranja | Roxa | Pronto: 12 meses pela redução II b, conforme o histórico (sem ela, 18 de 24, próximo) |
| E12 | Nasceu em 2007; azul desde 03/2024 (17 no ano); roxa desde 10/2025 | Marrom | Pronto: 14 de 12 meses pela redução III b (sem ela, 14 de 18, próximo) |
| E13 | Nasceu em 2008; roxa desde 11/2025 (17 no ano) | Marrom | Sem critério definido: a redução III d zera o mínimo; aprovada, fica dentro da regra (sem a redução, sairia o selo) |
| E14 | Nasceu em 2009; roxa (17 no ano) | Marrom | Ainda não: marrom a partir dos 18, e a roxa juvenil só vai à marrom no adulto |
| E15 | Nasceu em 2008 (18 no ano); marrom desde 01/2026 | Preta | Ainda não (19 anos e 12 meses na marrom); com a exceção declarada "campeão mundial adulto na marrom" (arts. 2.1.2 e 3.1.3 IV b), dentro da regra |
| E16 | Nasceu em 2011, infantil; graduação lançada em 05/01/2027 com data de 20/12/2026 | Próxima faixa infantil | Idade do ano 15 (2026 − 2011): vale o passo infantil, não a passagem |
| E17 | A academia exige 40 aulas na faixa; o aluno entrou nela antes da primeira chamada da academia | Próxima faixa | A contagem aparece com "dados parciais" e não conta; a situação sai dos outros critérios |
| E18 | Duas graduações do aluno no mesmo dia | — | A mais recente, para anular, é a de maior `approved_at` |

### Padrão copiado para cada academia (D-S4-4)
**Trilha infantil** (até 15 anos, idade do ano):
- as 13 faixas na ordem oficial (F2.1), todas ligadas;
- regra oficial, sem edição: idades por grupo (F2.2): branca até 15; grupo cinza de 4 a 15; amarelo de 7 a 15; laranja de 10 a 15; verde de 13 a 15; nenhum tempo mínimo (F4.1); passagem aos 16 (regra 5);
- critério da academia, preenchido com a sugestão oficial opcional (D-S4-5):
  - branca e cinza e branca pelo item 1.4 do Anexo I (F5.10): 1 mês entre graus, 6 meses na faixa e 5 graus. O texto não diz quantos graus; 5 é a leitura do quadro (um grau por mês do 2º ao 6º, como no sistema mensal, em que 12 meses dão 11 graus), marcado como escolha do BeltFlow e pergunta 6 da seção 12;
  - as outras 11 pelo sistema trimestral (F5.9): 3 graus, 3 meses entre graus e 12 meses na faixa;
  - todas exigem todos os graus antes da próxima faixa; aulas vazias.

**Trilha adulta** (16 anos ou mais):
| Faixa | Idade mínima para receber (oficial, F3.1) | Tempo mínimo nesta faixa antes da próxima (oficial, F3.5 e F4.2 a F4.5) | Graus (oficial, F5.1 e F5.4) |
|---|---|---|---|
| Branca | Qualquer (a trilha adulta começa aos 16) | Sem mínimo | Até 4 |
| Azul | 16 | Aos 16 e 17: sem mínimo. Aos 18 ou mais: 24 meses; 12 para ex-cinza, amarela ou laranja; nenhum para ex-verde, ex-azul juvenil ou campeão mundial adulto na azul | Até 4 |
| Roxa | 16 | Só vai à marrom aos 18. Aos 18 ou mais: 18 meses; 12 para ex-azul juvenil; nenhum para ex-laranja ou verde e azul juvenil, ex-roxa juvenil ou campeão mundial adulto na roxa | Até 4 |
| Marrom | 18 | 12 meses; nenhum para campeão mundial adulto na marrom | Até 4 |
| Preta | 19 (18 só para campeão mundial adulto na marrom, como exceção declarada) | Prazo obrigatório de 31 anos, só informativo (regra 13) | Até 6, só registro |
| Vermelha e preta (7º grau) | 49 | Prazo obrigatório de 7 anos, só informativo | — |
| Vermelha e branca (8º grau) | 56 | Prazo obrigatório de 10 anos, só informativo | — |
| Vermelha (9º grau) | 66 | — | — |

- Critério da academia no adulto, vazio no padrão: tempo na faixa acima do oficial, tempo entre graus, aulas e "exige todos os graus". Sem eles, a branca, os graus e a azul juvenil ficam em "Sem critério definido" até o dono definir.

**O que é o quê:**
- **regra oficial** (template `ibjjf-3.3-2026-06`, sem edição): ordem das faixas, idades, tempos mínimos do adulto com as reduções, número de graus, passagem aos 16 e prazos da preta em diante (só informativos);
- **sugestão oficial opcional**, que entra como critério da academia: os sistemas de graus infantis do Anexo I (trimestral e quadrimestral nesta sprint) e o item 1.4;
- **critério da academia:** o que o dono salva; no adulto, vazio no padrão.

Na tela de critérios, cada campo mostra o tipo e, ao lado, a regra oficial e a sugestão, separadas; as escolhas do BeltFlow (contar da graduação na academia, os 5 graus do item 1.4) aparecem marcadas.

## 6. Telas (mobile primeiro, skill `beltflow-brand`)
- **Graduação:** é o coração da sprint.
  - Cinco listas: "Passagem para o adulto", "Prontos para avaliação", "Próximos", "Sem critério definido" e "Faixa a confirmar", com filtro de trilha e busca. Cada contagem é de alunos.
  - Cartão por aluno: faixa atual (`BeltChip`), os passos ("3º grau", "Faixa roxa", "Passagem para o adulto") e cada critério com ícone, texto e origem ("Tempo nesta faixa: 26 de 24 meses (IBJJF)", "Aulas: 31 de 40 (academia)", "Idade no ano: 17, mínimo 16"), mais os avisos da regra 15.
  - Para o aprovador, "Avaliar" abre a aprovação; para os outros, "Ver aluno". Não há "Promover", seleção em lote, "Emitir certificado" nem "Indicar".
  - Enquanto uma trilha não for revisada: "Padrão baseado no Sistema de Graduação da IBJJF (v3.3, jun/2026), com escolhas do BeltFlow marcadas. A confirmar pelo mestre.", com o link para os critérios.
  - Voz da marca: "12 alunos prontos para avaliação.", nunca "promovido automaticamente".
- **Aprovar graduação** (página do aluno, só para aprovadores):
  - resumo: faixa e desde quando, última graduação, idade no ano e aulas;
  - destino já no próximo passo (dá para escolher outro à frente; na passagem do grupo verde, azul ou roxa), grau (na passagem, 0 por padrão), data (padrão: hoje; ao mudar, a tela recalcula a situação nessa data) e observação;
  - "Exceção oficial declarada", só com os itens que valem para o passo;
  - fora da regra ou do critério, a justificativa, com o selo que vai sair;
  - os avisos do aprovador (regra 15); se o aluno é o próprio aprovador, a tela diz que outra pessoa precisa aprovar;
  - "Aprovar graduação" abre a confirmação ("{Nome} passa de Azul, 4º grau, para Roxa em 18/12/2026."), com o mesmo nome no botão final.
- **Confirmar faixa atual:** faixa e grau preenchidos com a declarada, "Na faixa desde", "Último grau em" (dica: "Sem o dia exato, use o primeiro dia do mês.") e "Faixa infantil anterior (opcional)". A tela explica que é o ponto de partida do histórico, não uma graduação, e avisa quando a confirmação vai pedir justificativa (idade, acima da declarada ou reconfirmação).
- **Ficha do aluno:** seção "Graduação" depois de "Frequência", que falha sozinha (`loadSection`).
  - Faixa atual, passos com os critérios e o histórico: data, faixa e grau, quem aprovou, os selos separados com a justificativa, as exceções declaradas e as anuladas riscadas, com o motivo.
  - Da preta em diante: tempo na faixa e idade como informação, com a nota da regra 13.
  - Para o aprovador: "Aprovar graduação", "Confirmar faixa atual" ou "Anular" (só a mais recente e só quando `canVoidGraduation` deixa, com motivo e confirmação).
  - O financeiro vê só a faixa atual em "Dados do aluno".
  - Depois da primeira confirmação, a edição do aluno troca a faixa declarada por "Faixa atual: Azul, 2º grau. Muda só por graduação aprovada."; com histórico, a data de nascimento ganha o aviso da regra 12.
- **Critérios de graduação:** abas Infantil e Adulto; no celular, um cartão por faixa.
  - Cada faixa mostra a regra da IBJJF só para leitura e os critérios da academia para editar, com a sugestão oficial ao lado quando houver. Os rótulos são "Idade mínima para receber esta faixa" e "Tempo mínimo nesta faixa antes da próxima".
  - O dono edita (React Hook Form com lista de campos, como a turma); admin e professor só leem.
  - No infantil, "Usar a sugestão da IBJJF: trimestral ou quadrimestral" preenche os campos sem salvar, com o item 1.4 na branca e na cinza e branca. "Salvar critérios" grava a trilha inteira.
- **Equipe:** nos professores ativos, o selo "Aprova graduações" e, só para o dono, o interruptor, com confirmação ao ligar. Sem ficha de professor com faixa, o selo avisa que ele ainda não consegue aprovar (D-S4-14).
- **Lista de alunos e cabeçalho da ficha:** faixa atual, por `student_belts`; sem ela, a declarada com o rótulo "declarada".
- **Início:** card "Graduação" para dono, admin e professor: "12 alunos prontos para avaliação.", "3 na passagem para o adulto.", "40 sem critério definido." (com o link para os critérios) e "5 com faixa a confirmar.". O menu ganha "Graduação" depois de "Turmas" (8 itens, com rolagem lateral no celular), fora do alcance do financeiro.

## 7. Critérios de aceitação
| # | Critério | Como se prova |
|---|---|---|
| A1 | Toda academia, nova ou existente, tem as trilhas infantil e adulta no padrão da seção 5, cada uma marcada "a confirmar"; o dono salva os critérios de uma trilha e o aviso dela some | pgTAP (academia nova; carga das existentes pela mesma função, chamada duas vezes; transição "a confirmar → revisada") e E2E numa academia criada pelo próprio teste |
| A2 | A elegibilidade mostra, para cada aluno das listas, todos os passos, com cada critério (exigido, alcançado, situação e origem) e as duas situações, calculada só no banco e igual à tabela 5A | pgTAP (tabela 5A inteira e os casos da seção 8) |
| A3 | Nenhum caminho grava graduação sem aprovador (RPCs, trigger do aprovador e checagem estática), a matriz da seção 4 vale nos dois lados, e ninguém gradua a si mesmo | pgTAP (papéis × RPC, professor com e sem a marca, INSERT direto, autograduação), sabotagem e db-mirror |
| A4 | No celular (375 px), o aprovador confirma a faixa atual de um aluno e aprova o próximo passo com confirmação, sem SQL | E2E no celular |
| A5 | Fora da regra da IBJJF ou do critério da academia só com justificativa, com os selos separados; o registro guarda quem, quando, a data, a observação, a justificativa, as exceções declaradas e a cópia dos critérios e do aprovador; o aprovador vê os avisos da faixa dele | pgTAP e E2E |
| A6 | Histórico imutável: UPDATE e DELETE recusados, inclusive por trigger aninhado e por ação de FK; só a anulação do passo mais recente, por quem pode (D-S4-12), com motivo e auditoria | pgTAP e sabotagem |
| A7 | Duas aprovações, duas confirmações, ou uma anulação e uma aprovação ao mesmo tempo no mesmo aluno gravam uma só, e a outra recebe uma chave conhecida | E2E com dois clientes em paralelo, pgTAP estrutural e db-mirror (`for update`) |
| A8 | A faixa atual é a mesma na lista, no cabeçalho e na ficha e bate com o recálculo do histórico, também nos dados do seed; a declarada trava na primeira confirmação, mesmo depois de anular tudo | pgTAP e E2E |
| A9 | Isolamento entre academias nas 4 tabelas e nas 7 RPCs novas, por UUID conhecido, com ids misturados e com membro de duas academias; FKs compostas por SQL direto; Super Admin e membro removido sem acesso | pgTAP |
| A10 | O financeiro vê só faixa, grau e trilha atuais (`student_belts`): nada das 4 tabelas, da elegibilidade, dos critérios ou das observações, no banco (coluna por coluna) e na tela | pgTAP e E2E |
| A11 | "Hoje", idade do ano (pela data da graduação, inclusive na virada do ano) e datas de graduação no fuso da academia | pgTAP |
| A12 | A elegibilidade de todos os alunos sai em menos de 300 ms com 500 alunos e 20 mil presenças sintéticas no banco local | Script de medição no repositório e resultado no relatório |
| A13 | Lint, typecheck, unitários, pgTAP, E2E (desktop e celular) e build verdes; mutações e sabotagens novas pegas. Revisão de segurança. Documentação, relatório e memória atualizados | Saída dos comandos e relatório |

## 8. Testes planejados
- **pgTAP** (arquivos 16 a 19, com a mesma divisão da Sprint 03):
  - `16_graduation_isolation`: RLS nas 4 tabelas; leitura e escrita cruzadas por UUID conhecido em todas as RPCs, com ids misturados (academia A com aluno, faixa, trilha, graduação ou vínculo da B), inclusive na elegibilidade e em `student_belts`; membro de duas academias com papéis diferentes; Super Admin sem leitura das tabelas, da elegibilidade e de `student_belts`; FKs compostas por SQL direto;
  - `17_graduation_roles`: a matriz da seção 4; marca ligada e desligada, inclusive pelo caminho indireto do admin; troca de papel e remoção apagam a marca; membro removido sem leitura e sem aprovar, mesmo tendo tido a marca; autograduação nas três RPCs; anulação só do que aprovou, e o dono anula qualquer passo; aprovador sem ficha com faixa; o que o financeiro lê, coluna por coluna (só `student_belts`); ligar e desligar a marca chegam ao `audit_logs`;
  - `18_graduation_rules`: a tabela 5A inteira; passagem (laranja com 1 grau e 2 meses pronto e dentro; verde para azul e verde para roxa dentro; branca como mudança de trilha; destino fora da tabela com selo; aluno de 17 ainda na infantil); reduções II b a d e III b a d, pelo histórico e pela faixa infantil anterior; exceção declarada válida e inválida; de qual faixa vem cada critério; idade do ano na virada do ano; meses completos; aulas (avulsa, justificada e cancelada; por grau e por faixa); dados parciais; 75%; faixa desligada; todos os graus; preta sem cálculo; população (status, arquivados, afastado); vários passos por aluno; os dois selos; passo à frente; datas; desempate no mesmo dia; ponto de partida (idade, acima da declarada, reconfirmação depois de anular, trava da declarada); anulação; cópia do aprovador igual à ficha na hora; `student_ranks` igual ao recálculo, também nos dados do seed; data de nascimento depois do histórico; segunda aprovação do mesmo passo com chave conhecida; transição "a confirmar → revisada"; carga das academias existentes (a função chamada duas vezes numa academia criada no teste); a consulta do indicador do OaaS;
  - `19_graduation_constraints`: CHECKs com nome; imutabilidade (UPDATE e DELETE diretos, por trigger aninhado e por ação de FK; apagar a conta de quem aprovou não muda o histórico); trigger do aprovador (INSERT sem aprovador, com aprovador sem a marca, de outra academia ou removido); índices únicos; auditoria com `entity_id` nas 4 tabelas; `on delete restrict`.
- **Concorrência (A7):** cada arquivo pgTAP é uma sessão só, dentro de `begin … rollback`, e o projeto não usa `dblink`, então duas conexões não cabem ali. A prova fica no Playwright, com duas chamadas paralelas da RPC por clientes autenticados (`supabaseAs` e `Promise.all`, como em `classes.spec.ts`): na aprovação, na confirmação e na anulação contra uma aprovação. O pgTAP cobre a parte estrutural (índice único parcial e chave conhecida na segunda chamada), e o db-mirror confere o `for update` em cada RPC de escrita.
- **Sabotagens** (`scripts/pgtap-sabotage.mjs`, com os arquivos 16 a 19):
  - tirar a checagem da marca; aceitar passo para trás; desligar o trigger de imutabilidade; devolver ao guard a exceção de `pg_trigger_depth`; desligar o trigger do aprovador;
  - abrir `graduations` ao financeiro; `graduations_select using (true)`; elegibilidade sem o filtro de academia; deixar o admin chamar `set_graduation_approver`; deixar o financeiro chamar a elegibilidade;
  - contar a justificada como presença; trocar a idade do ano pela exata; aplicar tempo e graus na passagem aos 16;
  - não recalcular a faixa atual na anulação; destravar a declarada ao anular o ponto de partida; deixar o professor anular o passo de outro aprovador.
- **db-mirror:**
  - RPCs novas no `RPC_PERMISSION` (inclusive `graduation_eligibility` e `student_belts`), e o leitor do portão da marca igual a `canApproveGraduation`;
  - policies das 4 tabelas: só SELECT, com os papéis de `can.seeGraduation`;
  - enums `belt_track` e `graduation_kind` iguais às listas do TypeScript;
  - regra oficial em SQL igual à constante do template no TypeScript, com a regra oficial e a sugestão separadas por campo, e a lista de permissões do membro igual à constante do TypeScript;
  - CHECKs com nome e chaves de erro com mensagem;
  - `for update` em cada RPC de escrita; só `confirm_starting_belt` e `approve_graduation` inserem em `graduations`, só `void_graduation` atualiza, e só `refresh_student_rank` escreve em `student_ranks`;
  - o `scripts/db-mirror-mutations.mjs` ganha as mutações da Sprint 04 (a constante `SQL` vira uma lista de migrations).
- **Vitest:** `can.*` novos, `canApproveGraduation` e `canVoidGraduation` (com e sem a marca; quem aprovou); conjunto exato de `can.*`; o teste estático do portão; Zod (JSON estrito dos critérios, aprovação, exceções, ponto de partida e anulação); textos dos critérios e dos avisos ("18 de 24 meses (IBJJF)", "dados parciais", "registrado no BeltFlow"); ações que conferem todo id contra a academia da URL antes da RPC ("Registro não encontrado.").
- **Playwright** (desktop e celular):
  - **numa academia criada pelo próprio E2E** (superadmin, `create_academy` e convite de dono, como em `foundation.spec.ts`): o dono muda um critério e a lista muda; o aviso da trilha some. Na Academia Demo, o E2E só lê critérios;
  - o dono liga "Aprova graduações" de um professor;
  - o aprovador confirma a faixa e aprova um passo no celular, com a confirmação;
  - fora da regra ou do critério pede justificativa; aprovação com data passada que muda a situação;
  - avisos do aprovador na tela (a Professora Convidada, com 1 grau, promovendo à preta);
  - concorrência (A7);
  - o professor sem a marca vê as listas sem os botões de aprovar e não abre a página de aprovação (404); o professor com a marca não vê "Anular" no passo aprovado pelo dono;
  - o financeiro não abre Graduação (404) e vê só a faixa atual;
  - anulação com motivo;
  - o card do início com os números do seed;
  - roda de novo sem `db:reset`: alunos e academia próprios do E2E, arquivados no fim e fora das listas;
  - 375 px.
- **Desempenho (A12):** um script de verificação em `docs/sprints/sprint-04/` gera 500 alunos e 20 mil presenças sintéticas no banco local e mede a elegibilidade de todos; o tempo e o plano da consulta vão para o relatório. Não vira teste de CI, porque o tempo varia de máquina para máquina.

## 9. Ordem de execução
Antes do passo 1: as entradas pendentes do fundador (seção 11). Se as regras dele chegarem, o padrão da seção 5 e a tabela 5A são reescritos com elas.
1. Migration (tabelas, RLS, RPCs, triggers, regras oficiais, padrão e `update_student`), seed e pgTAP, começando pelos testes negativos; tipos regenerados, db-mirror e os dois scripts. Contratos dos agentes em `docs/sprints/sprint-04/`, com a tabela 5A.
2. DAL, Server Actions com Zod e conferência de escopo, e `can.*` com testes.
3. Telas, na ordem: Graduação, aprovar, confirmar faixa atual, ficha, critérios, Equipe, lista de alunos, início e menu.
4. E2E, medição de desempenho, revisão de segurança em lentes, revisão de UX com a marca e documentação: `DATABASE.md` (as 4 tabelas e a D-S4-16), `SECURITY.md` (controles da Sprint 04 e a D-S4-14), `DECISIONS.md` (as D-S4 e a D10), `CHANGELOG.md`, `PROJECT_MEMORY.md` e o relatório.

## 10. Riscos
- **Regras do fundador e entrevista com o mestre (D10).** A D10 está registrada como bloqueio desta sprint, e o fundador disse que tem as regras de graduação. O plano pede a decisão (D-S4-0) e as regras antes do passo 1.
  - Muda só como dado, sem migration: critérios da academia, sistema infantil, quem tem a marca e o padrão adulto.
  - Pede migration: idade exata em vez da idade do ano (troca concentrada em `private.graduation_age`); data de registro na federação, que vem depois da graduação e, com o histórico imutável, pede um registro à parte (não cabe uma coluna em `graduations`); "professor dá grau, só o mestre troca faixa", com uma segunda marca no CHECK de `academy_memberships` (D-S4-18); indicação pelo professor; cerimônia em lote; congelar o tempo do afastado; sistema mensal (`declared_degree` até 11); outra federação como template.
- **Confundir elegibilidade com aprovação:** só "pronto para avaliação"; nenhum "Promover" na lista; confirmação em duas etapas; justificativa e selo fora da regra ou do critério.
- **Padrão que esconde passos:** a branca adulta, os graus do adulto e a azul juvenil não têm critério no padrão. Eles ficam visíveis em "Sem critério definido", com a contagem no início e o caminho para os critérios; o banco não inventa critério.
- **Ponto de partida no piloto:** confirmar a faixa de cada aluno é trabalho manual de um aprovador (D-S4-17). Mitigação nesta sprint: a lista "Faixa a confirmar" com a declarada já preenchida.
- **Pouca frequência registrada:** a chamada começou na Sprint 03. Por isso o critério de aulas vem vazio no padrão e mostra "dados parciais" no começo.
- **Reduções pelo histórico do app:** a IBJJF usa o próprio cadastro (F4.8); o app calcula pelo que conhece e diz isso. A exceção declarada cobre o que veio antes do app.
- **Regras oficiais divergentes:** pôster × texto na roxa juvenil (F3.6), inglês × português, outras federações (F6.10). O template guarda fonte e versão, e nada é "integração".
- **Cópia da faixa atual (`student_ranks`):** só uma função escreve; o pgTAP compara com o recálculo, também nos dados do seed, e uma sabotagem prova o teste.
- **Espelho:** a permissão além do papel pede um leitor novo no db-mirror (precedente: a janela de 48 h).
- **Base da branch e Sprint 03:**
  - a Sprint 03 está só local e ainda mexe em arquivos que a 04 também toca (`errors.ts`, `roles.ts`, `form-parts.tsx`, `classes-permissions.test.ts`);
  - ordem das migrations: `20261220…` para correções da 03 e `20261221…` para a 04;
  - confirmações pendentes da 03 que mudam a 04: matrícula retroativa, a defesa no banco contra a inversão de uma marcação atrasada, e como a avulsa, a justificada e o afastado contam.
- **E2E com histórico imutável:** alunos e academia próprios do E2E em cada execução.
- **Menores (LGPD):** a graduação de criança é dado de menor; fica com a equipe e longe do financeiro. A exclusão a pedido do titular vai ter de tratar o histórico (`on delete restrict` e o guard, regra 14), e o nome de quem aprovou continua guardado mesmo se a conta for apagada. Os dois pontos vão para o material jurídico do fundador.
- **Desempenho:** a elegibilidade é calculada a cada abertura da Graduação e do início. Orçamento: todos os alunos em menos de 300 ms com 500 alunos e 20 mil presenças sintéticas no banco local (A12), com os índices na migration.
- **Prazo e linha de corte:** se o prazo apertar, sai primeiro a lista "Próximos" (75%), depois os botões de sugestão do Anexo I (o padrão continua carregado), depois os avisos do aprovador e, por último, o cálculo automático das reduções, que vira só a exceção declarada, nunca justificativa com selo. Não se cortam testes, a passagem aos 16 nem os dois selos.

## 11. Decisões para o fundador (com recomendação)

### Entradas pendentes do fundador (antes do passo 1)
1. Aprovar a Sprint 03 e este plano.
2. Responder à D-S4-0.
3. Mandar as regras de graduação que ele tem (PROJECT_MEMORY, seção 0). Elas prevalecem sobre a pesquisa e sobre as recomendações abaixo. Se chegarem antes do passo 1, o padrão da seção 5 é reescrito com elas, e o que não couber no modelo entra na migration desta sprint (seção 10).
4. Mandar o material jurídico que ele tem, ou dizer quando vem: histórico imutável de menores (guarda e exclusão a pedido do titular), nome e faixa de quem aprovou depois que ele sai da academia ou apaga a conta, e o aviso sobre dados de saúde nas observações.
5. Depois da resposta, a D10 é atualizada no `DECISIONS.md`: liberada para a Sprint 04 com o padrão editável, ou mantida como bloqueio.

Todas as decisões abaixo têm um padrão seguro e reversível. As que dependem da D10 seguem a recomendação até a entrevista e mudam depois, quase sempre só como dado (seção 10). O número entre parênteses é a pergunta da seção 12.

| ID | Pergunta | Alternativas | Recomendação e motivo | Depende da D10 |
|---|---|---|---|---|
| D-S4-0 | Começar a Sprint 04 antes da entrevista com o mestre (D10, hoje um bloqueio desta sprint) e das regras do fundador? | Esperar a D10; seguir só com o esquema, sem padrão | **Seguir com o padrão IBJJF como dado editável, com as regras do fundador se chegarem antes do passo 1.** Elas prevalecem sobre a pesquisa e as recomendações; o que é dado se ajusta depois sem migration, e o resto entra nesta migration (seção 10). Esperar atrasa as Sprints 04 a 06; sem padrão, toda academia começaria vazia (D-S4-4) | É sobre ela |
| D-S4-1 | Quem é o "mestre autorizado" que aprova? | Só o dono; também o admin; qualquer professor | **Dono e professores com "Aprova graduações"** (`graduation.approve`), com ficha de professor (D-S4-14). É o desenho da D6 e da SECURITY.md, e o código da Sprint 01 já tira a marca de quem deixa de ser professor; o admin cuida da operação, não da avaliação | Sim (2 e 13) |
| D-S4-2 | Quem liga a marca e quem edita os critérios? | Dono e admin; dono e aprovadores | **Só o dono**, com auditoria. Ligar a marca dá poder de aprovar (a SECURITY.md não deixa o admin elevar privilégios), e critério é decisão do mestre. O admin consegue tirar a marca indiretamente, trocando o papel ou removendo o professor, o que existe desde a Sprint 01 e fica aceito: reduzir privilégio não é elevar | Sim (2) |
| D-S4-3 | O professor sem a marca pode indicar aluno para avaliação? | Indicar, com registro e aviso; dar grau, mas não faixa | **Não nesta sprint:** ele vê elegibilidade e histórico. Indicar sem aviso seria um registro que ninguém lê, e "dá grau, não dá faixa" pede uma segunda marca (D-S4-18). Volta com os avisos (Sprint 08), se a D10 pedir | Sim (2) |
| D-S4-4 | De onde vêm faixas, regras e critérios? | Academia começa vazia; padrão fixo | **Padrão IBJJF/CBJJ v3.3 (junho/2026) copiado para cada academia** (auditoria A9 do `DATABASE.md`), marcado "a confirmar" por trilha até o dono salvar. A regra oficial fica no template versionado, sem edição; os critérios da academia são editáveis. A CBJJ publica o mesmo documento; vazio obrigaria a digitar tudo; fixo não serve a outras federações (F6.10) | Sim (1) |
| D-S4-5 | Qual sistema de graus infantil vem no padrão? | Mensal (11 graus); quadrimestral (2); sem graus | **Trimestral (3 graus, 3 meses), com o item 1.4 do Anexo I na branca e na cinza e branca (1 grau por mês, 6 meses; F5.10), e o quadrimestral a um toque.** Os sistemas são sugestões opcionais do mesmo anexo (F5.9). O mensal fica para a Sprint 06: os graus vermelhos e da cor da faixa seguinte pedem o `BeltChip` com graus, e o "7º grau" de uma criança não é o que o mestre amarra na faixa | Sim (6) |
| D-S4-6 | Pode aprovar quem não cumpre a regra ou o critério? | Bloquear; permitir sem registro; um selo só para os dois | **Pode, com justificativa obrigatória e dois selos separados:** "Fora da regra da IBJJF" e "Fora do critério da academia". A IBJJF deixa o tempo a critério do professor e só deixa de reconhecer (F4.9); bloquear tiraria a decisão do mestre; um selo só misturaria a regra oficial com a da casa, e uma graduação válida para a IBJJF sairia "fora" por um critério mais alto da academia (ou o contrário) | Sim (3) |
| D-S4-7 | Como a faixa declarada vira histórico? | Cópia automática; manter a declarada até a primeira graduação; planilha | **"Confirmar faixa atual" pelo aprovador**, com a declarada preenchida e as datas. A declarada trava na primeira confirmação, mesmo que tudo seja anulado; confirmar acima dela ou reconfirmar pede justificativa e selo. A cópia automática seria graduação sem aprovação e sem data | Sim (14) |
| D-S4-8 | O tempo de faixa conta de quando? | Do registro na federação, como a IBJJF (F4.8); guardar as duas datas | **Da graduação na academia, dito na tela** ("a IBJJF conta do registro na federação"). O app não fala com a federação (PRD) e nem todo aluno é filiado. A data de registro vem depois da graduação, e o histórico é imutável: se a D10 pedir, ela entra como registro à parte (seção 10) | Sim (4) |
| D-S4-9 | Qual idade vale nos critérios? | Idade exata; configurável | **Idade do ano (F3.3), pelo ano da data da graduação**; na lista, o ano de hoje. É a regra oficial; menor de idade e LGPD continuam com a idade exata. Uma chave de configuração agora seria um interruptor sem a segunda regra; a troca fica concentrada em `private.graduation_age` | Sim (5) |
| D-S4-10 | Como a frequência entra? | Percentual no período; não entrar | **Presenças em dois campos por faixa, vazios no padrão:** por grau (desde a última graduação) e por faixa (desde a entrada nela). Avulsa conta, justificada não; a contagem aparece sempre. Não é regra oficial; constância é critério comum nas academias (S14, S16, S17 e S19), e um número de aulas é fácil de conferir | Sim (8) |
| D-S4-11 | A data da graduação pode ser futura (cerimônia marcada)? | Sim, com a faixa atual mudando só na data | **Não:** registra no dia da graduação ou depois, com data entre a última graduação e hoje. A faixa atual não pode mudar antes de acontecer; o lote fica para depois | Sim (11) |
| D-S4-12 | Como corrigir um engano, e quem anula? | Editar com auditoria; qualquer aprovador anula qualquer passo; anular com prazo; rebaixar | **Anular só o passo mais recente**, com motivo de 10 a 300 caracteres, e registrar o certo. **O professor com a marca anula só o que ele aprovou; o dono anula qualquer um.** Anular devolve à faixa anterior; por isso, só quem aprovou ou o dono desfaz uma decisão. Prazo só se a D10 pedir | Sim (12) |
| D-S4-13 | O que o financeiro vê? | Também as duas datas da faixa atual (`student_ranks` aberta a todos); nada de graduação | **Só faixa, grau e trilha atuais, pela RPC `student_belts`;** as quatro tabelas ficam fora do alcance dele no banco. Permissão por coluna não separa papéis do app (SECURITY.md), e as datas, consultadas dia a dia, remontariam o histórico, como no achado da Sprint 03 sobre a frequência (D-S3-10) | Não |
| D-S4-14 | O que o app exige de quem aprova? | O dono aprova sem ficha, como diz hoje a SECURITY.md, só com aviso; bloquear pelas regras da IBJJF | **Ficha de professor ativa com faixa para qualquer aprovador, inclusive o dono** (`approver_profile_required`), e avisos que não bloqueiam: abaixo da preta e promoção à preta com menos de 2 graus registrados (regra 15). O histórico e o certificado (Sprint 06) precisam da faixa de quem aprovou; a regra da IBJJF vale para o registro na federação (F6.1, F6.2), por isso só aviso. Muda o texto da SECURITY.md | Sim (13) |
| D-S4-15 | De onde sai a branch? | `develop`, só depois do merge da Sprint 03 | **Do commit final da Sprint 03, depois de o fundador aprovar a Sprint 03 e este plano**, com rebase sobre `develop` quando ela entrar. A 04 usa a frequência e os arquivos da 03, e esperar o merge parado atrasa a janela. Push e PR só com autorização | Não |
| D-S4-16 | Como versionar os critérios? O `DATABASE.md` previa `belt_levels` por grau e `graduation_rules` com critérios versionados | Tabela `graduation_rules` com versões; uma linha por grau | **Uma linha por faixa com os critérios da academia; cada graduação guarda a cópia dos critérios que valiam (`criteria_snapshot`), e as mudanças ficam no `audit_logs`.** A cópia é a prova de cada decisão e não depende da guarda do `audit_logs`, que o fluxo da LGPD vai definir; uma tabela de versões só se a D10 pedir consulta de critérios antigos. O `DATABASE.md` é atualizado | Não |
| D-S4-17 | Como confirmar o ponto de partida de muitos alunos no piloto? | Em lote, por um aprovador, a partir de uma lista revisada (só ponto de partida, nunca promoção); importar para um rascunho que o admin prepara e o aprovador confirma um a um | **Um a um nesta sprint, pela lista "Faixa a confirmar" já preenchida; lote ou rascunho com a importação da planilha (D-S2-8), depois da D10.** O lote não promove ninguém, mas grava em massa histórico imutável, e o formato da planilha do mestre ainda é desconhecido | Sim (14) |
| D-S4-18 | Mexer em tabelas antigas? | Não mexer; fazer tudo agora | (a) **CHECK nomeado em `academy_memberships`** (`permissions = '{}' or role = 'instructor'`): **sim**, defesa em profundidade e não destrutivo; (b) **segunda marca** (`graduation.approve_degree`, "só grau") no CHECK de permissões: **só se as regras do fundador ou a D10 pedirem**, porque um valor que nada usa seria um interruptor sem função; (c) **`students.declared_degree` até 11:** na Sprint 06, com o sistema mensal | Em parte (2 e 6) |

## 12. Perguntas para a entrevista com o mestre (D10)
Cada resposta muda uma decisão ou um padrão deste plano.
1. A academia e os alunos são filiados à CBJJ/IBJJF ou a outra entidade (federação estadual, outra confederação)? Cada faixa nova é registrada? (D-S4-4, D-S4-8)
2. Quem dá grau e quem troca faixa: só o mestre ou outros professores? Os professores propõem e o mestre aprova? Quem gradua o professor ou o dono que também treina como aluno da casa? (D-S4-1 a D-S4-3, D-S4-18, regra 2)
3. Os mínimos oficiais devem bloquear, avisar ou só informar? Aceita graduar abaixo deles com justificativa registrada? (D-S4-6)
4. O tempo de faixa conta da graduação na academia ou do registro na federação? Vale guardar a data de registro? (D-S4-8)
5. Idade do ano, como a IBJJF, ou idade exata? (D-S4-9)
6. No infantil, usa as 13 faixas ou só as lisas? Qual sistema de graus: mensal, trimestral, quadrimestral ou outro? Os graus têm cores? Na branca e na cinza e branca, usa 1 grau por mês, e com quantos graus? (D-S4-5)
7. No adulto, usa os 4 graus? Qual o critério de cada grau? Exige todos os graus antes da faixa? O que pede para a azul? (padrão adulto)
8. A frequência conta? Número de aulas ou percentual; por grau, por faixa ou os dois? O afastamento congela o tempo? (D-S4-10)
9. O app deve calcular as reduções oficiais pelo próprio histórico (ex-faixa infantil, juvenil) e aceitar a declaração de campeão mundial? Na roxa juvenil para a marrom, valem os 2 anos do pôster ou a regra do texto (F3.6)? (regra 7)
10. Aos 16 anos, segue a passagem oficial para o adulto? Com que grau o aluno chega à faixa nova? Na branca, o tempo de faixa continua? Já fez diferente? (regra 5)
11. As graduações acontecem em cerimônia com data marcada, em lote? (D-S4-11)
12. Como corrige hoje uma graduação lançada por engano? Um professor pode desfazer a graduação dada por outro? Há prazo? (D-S4-12)
13. Quem assina a faixa preta? O mestre tem 2 graus certificados? O dono que não é professor deve aprovar? Quer controlar os graus de faixa preta dos professores? (D-S4-1, D-S4-14, regra 13)
14. Como valida a faixa de quem chega de outra academia? Existe planilha com as datas das faixas dos alunos atuais? Prefere confirmar um a um, em lote ou a partir de uma planilha revisada? (D-S4-7, D-S4-17)
