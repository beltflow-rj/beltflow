# Revisão geral antes do piloto: contrato das correções (lote 1)

> 22/12/2026. Branch local `fix/pre-pilot-fixes`. Origem: ensaio do primeiro dia do piloto no navegador e revisores independentes que leram o sistema integrado. Cada item já foi conferido no código pelo coordenador.

## Regras para todas as frentes

- Pasta de trabalho: `C:\Users\lucas\beltflow-fix` (cópia de trabalho da branch `fix/pre-pilot-fixes`). **Não toque em `C:\Users\lucas\beltflow`** nem em outra cópia. Outras frentes editam a mesma pasta ao mesmo tempo: mexa **só** nos arquivos da sua frente.
- **Só o coordenador altera:** `src/lib/errors.ts`, `src/types/database.ts`, `src/lib/permissions/roles.ts`, `tests/unit/db-mirror.test.ts`, `tests/unit/audit-map.test.ts`, `supabase/tests/database/40_academy_write_guard.sql`, `scripts/pgtap-sabotage.mjs`, `tests/e2e/**` e tudo em `docs/`. Os tipos e as mensagens novas já estão lá. Se precisar de outra mudança nesses arquivos, devolva o trecho pronto no retorno.
- **Banco:** nunca use o banco `postgres` (é o do app), nunca rode `supabase db reset`, `supabase test db`, `test:e2e` nem suba servidor. Use um clone só seu:
  `bash "<S>/banco/testar.sh" <nome> -m <sua migration> -t <seu teste>` (`<S>` = `C:/Users/lucas/AppData/Local/Temp/claude/s/855376267564/scratchpad`; leia o cabeçalho do arquivo). `--todos` roda a suíte inteira (uns 15 s): rode no fim. Apague o clone com `--apagar` quando terminar.
- **Migration:** um arquivo novo, com o nome dado na frente. Nunca edite migration existente. Cabeçalho explicando o porquê, no estilo de `20270101000100_service_key_least_privilege.sql`. Não destrutiva. Função recriada parte do **corpo em vigor** (veja `<S>/revisao/schema-final.sql`, dump do schema final; confira com `pg_get_functiondef` no clone), mudando só o necessário.
- **Permissões:** função nova em `public` não nasce mais executável por ninguém. Termine com `revoke execute on function ... from public, anon;` e `grant execute on function ... to authenticated;` só das funções da sua migration (nunca `revoke ... on all functions`). `create or replace` mantém os grants; `drop` + `create` perde.
- `SECURITY DEFINER` com `search_path = ''`, papel conferido por `private.require_role` (ou `private.require_platform_admin` na plataforma), erro como `raise exception '<chave>'`.
- **pgTAP:** um arquivo novo, com o nome dado. Cubra o caso feliz, os papéis que não podem, a outra academia, a anon e o caso que falhava antes. Teste que passa sem a migration não prova nada: rode sem ela e confirme que falha.
- **Sabotagens:** escreva `<S>/revisao/sabotagens/<frente>.mjs` no formato de `exemplo.mjs` (mesma pasta), na faixa de números da frente, e rode `node "<S>/banco/sabotar.mjs" <clone> <fragmento>`. Uma por regra que importa. Todas têm de sair "PEGA".
- **App:** siga as convenções do `CLAUDE.md` e os textos em português do Brasil da marca (skill `beltflow-brand`, `references/voice.md`): frase curta, sem rótulo em caixa-alta, sem ponto médio como separador. Nada de botão inerte. Toque de pelo menos 44 px no celular. `can.*` para mostrar ou esconder.
- **Testes unitários:** atualize os que a mudança afeta e escreva os novos. Rode os seus com `npx vitest run <arquivos>`, mais `npx eslint <seus arquivos>` e `npx prettier --check <seus arquivos>`. `npx tsc --noEmit` mostra erro de arquivo de outra frente em andamento: olhe só os seus.
- Não faça commit, push, nem mude de branch. Não apague nada que você não criou.
- Se o contrato estiver errado ou impossível, não improvise: faça o que der, e diga no retorno.

## Frente A: `cobranca` (assinatura da BeltFlow)

**Arquivos:** `supabase/migrations/20270101000200_platform_billing_review.sql`, `supabase/tests/database/49_platform_billing_review.sql`, `src/lib/billing/**`, `src/features/billing/**`, `src/components/billing/**`, `src/app/platform/**` (menos `messages/`), `src/lib/data/platform-billing*.ts` ou o DAL equivalente, `tests/unit/billing-*.test.ts`. Sabotagens S640 a S669.

**A1. A academia do piloto não consegue ficar em "Piloto".** `create_academy` cria "Em teste" (14 dias, Belt Start, 50 alunos) e nenhuma função leva a "Piloto". No ensaio, logo depois de importar 111 alunos, a faixa "Acima do limite do plano" apareceu em todas as telas do mestre.
- Nova `public.start_academy_pilot(p_academy_id uuid, p_until date, p_reason text) returns void`:
  1. `private.require_platform_admin()`; `v_reason := private.platform_reason(p_reason)`;
  2. `p_until` nulo vale (sem data); senão, finito e entre hoje (`private.platform_today()`) e hoje + 1 ano, ou `platform_pilot_until_invalid`;
  3. travas na ordem de sempre: faturas em aberto (`for update`, em ordem de `id`), depois `private.platform_lock_subscription`;
  4. a partir de `trial` ou `active`: só se não houver fatura com situação diferente de `cancelled` (`platform_pilot_has_invoices`); chama `private.platform_set_status(p_academy_id, 'pilot', v_reason)` **antes** e depois grava `pilot_until = p_until, trial_ends_on = null, billing_starts_on = null` (o CHECK `platform_subscriptions_trial` exige a data enquanto é `trial`);
  5. já em `pilot`: muda só `pilot_until`; se nada mudou, não grava nem cria evento; evento `status_change` com textos do tipo `Piloto até AAAA-MM-DD` ou `Piloto sem data` (confira como `describeEventValue` mostra, e que `reactivate_academy` não se confunde com ele);
  6. `suspended` ou `cancelled`: `platform_status_transition_invalid`.
- Tela da assinatura (`/platform/academies/[slug]/subscription`): ação "Colocar em piloto" em `trial` e `active`; "Mudar a data do piloto" em `pilot`, ao lado de "Encerrar piloto". Campos: fim do piloto (opcional) e motivo. Texto curto dizendo o que muda: sem cobrança e sem limite de alunos durante o piloto (confira que é verdade em `academy_billing_banner` e no resto do código antes de escrever).
- Confira o que a academia vê com `pilot_until` preenchido, vazio e **já passado**, e o que a lista da plataforma mostra. Piloto com a data passada precisa aparecer para a equipe BeltFlow como algo a resolver; se hoje não aparece, mostre (texto simples, sem mudar a situação sozinho).

**A2. Estender o teste para o mês seguinte deixa duas faturas cheias.** `extend_trial` só move o vencimento da fatura que vence no dia seguinte ao fim antigo. Se a extensão empurra o início da cobrança para outro mês, a fatura do mês antigo continua em aberto e a do mês novo também é gerada.
- Fatura em aberto, sem pagamento válido, com `period` anterior ao mês do novo início da cobrança: cancelar, com `cancel_reason` que cite a extensão e o motivo, e evento `invoice_cancelled` igual ao de `cancel_platform_invoice`.
- Fatura do mesmo mês do novo início: continua movendo o vencimento, como hoje.
- `due_day`: se ainda é o padrão antigo (`least(dia de (fim antigo + 1), 28)`), passa a ser o do novo fim. Se foi escolhido à mão, não muda.
- A tela que confirma a extensão diz isso em uma frase.

**A3. Reenvio do pagamento grava em dobro.** `record_payment` (mensalidade) ganhou `p_request_id` na `20261223000400_payment_request_id.sql`; `record_platform_payment` ficou sem. Repita o mesmo desenho: coluna `request_id uuid` em `platform_payments`, índice único parcial `(invoice_id, request_id)`, `p_request_id uuid default null` como último parâmetro (exige `drop` + `create` com revoke/grant), a trava da fatura antes da consulta, e devolver o pagamento já gravado quando o id se repete. O gatilho de imutável da tabela passa a cobrir a coluna. No formulário, o id nasce por tentativa, como em `src/components/finance/student/use-attempt-action.ts`.

## Frente B: `plano-aluno` (anular a ligação errada)

**Arquivos:** `supabase/migrations/20270101000300_void_subscription.sql`, `supabase/tests/database/50_void_subscription.sql`, `src/lib/data/finance.ts`, `src/lib/finance/**`, `src/features/finance/**`, `src/components/finance/**`, `src/lib/validations/finance.ts`, `src/app/app/[academySlug]/finance/**`, `src/app/app/[academySlug]/students/[studentId]/finance-section.tsx`, `src/lib/audit/**`, `tests/unit/finance-*.test.ts` e `tests/unit/audit-*.test.ts` (menos `audit-map.test.ts`). Sabotagens S670 a S689.

**O defeito:** plano, bolsa, desconto ou vencimento ligado errado ao aluno não tem conserto no mês em que começou. `subscribe_student` recusa nova ligação com início igual ou anterior ao da aberta (`subscription_overlap`), e encerrar não resolve: `ends_on >= starts_on` mantém o mês ocupado. A mensalidade sai com o valor errado, ou não sai.

**A correção:** anular a ligação.
- `student_subscriptions` ganha `voided_at timestamptz`, `voided_by uuid references public.profiles (id) on delete set null` e `void_reason text`, com CHECKs nomeados: os dois primeiros sinais juntos (`voided_at` e `void_reason` nulos ou preenchidos juntos; `voided_by` pode ficar nulo se a conta for apagada) e motivo de 3 a 300 caracteres, aparado.
- `public.void_subscription(p_subscription_id uuid, p_reason text) returns void`: dono e financeiro (`private.require_role`); trava a linha; já anulada: `subscription_voided`; qualquer mensalidade dela com situação diferente de `cancelled`: `subscription_void_has_invoices`; motivo fora de 3 a 300: `reason_required`. Vale para ligação aberta e para já encerrada. Não reabre a ligação anterior.
- Ligação anulada não existe para as regras: `subscribe_student` (a aberta e a sobreposição), `end_subscription` (`subscription_voided`), `generate_invoices`, a verificação de plano em uso ao arquivar plano, o índice único `student_subscriptions_open_unique` (recriar com `and voided_at is null`) e **toda** leitura do app que decide algo por ela: a prévia da geração (`previewGeneration`), alunos sem plano, contagem de alunos por plano, a ficha do aluno. Procure `student_subscriptions` em todo o schema e em `src/`, e liste no retorno cada lugar e o que decidiu.
- Trave a corrida com a geração: anular enquanto `generate_invoices` roda não pode deixar mensalidade de ligação anulada. Siga a ordem de travas que já existe (`20261223000200_finance_review_fixes.sql`) e explique no cabeçalho.
- Histórico de alterações: as três colunas entram em `private.audit_field_map` (o motivo **não** mostra o valor, como os outros motivos; `voided_by` como as outras colunas de autor) e `private.audit_action_text` diz "anulou a ligação de um aluno com um plano".
- Tela (ficha do aluno, seção do financeiro): ação "Anular ligação", com motivo e confirmação, no plano atual e nos encerrados sem mensalidade. Com mensalidade não cancelada, em vez do botão, uma frase dizendo qual mês precisa ser cancelado antes. No histórico de planos do aluno, a anulada aparece como "Anulada" com o motivo. Quando a troca de plano já encerrou o anterior, a confirmação avisa que ele continua encerrado e que é preciso ligar o aluno de novo.
- Os textos de "Ligar a um plano" e de "Trocar de plano" que citam a regra de datas passam a indicar a saída ("anule a ligação errada").

## Frente C: `resultados` (Resultados e importação)

**Arquivos:** `supabase/migrations/20270101000400_enrollment_dates.sql`, `supabase/tests/database/51_enrollment_dates.sql`, `src/lib/data/results.ts`, `src/lib/data/dashboard.ts`, `src/lib/actions/metrics.ts`, `src/components/results/**`, `src/app/app/[academySlug]/results/**`, `src/lib/import/**`, `src/features/students/import-*`, `src/components/import/**`, `src/app/app/[academySlug]/students/import/**`, `src/lib/data/student-import.ts`, e os testes unitários deles (`results-*`, `import-*`, `student-import*`, `actions-metrics*`, `dashboard*`). Sabotagens S690 a S719.

**C1. Todo aluno importado conta como matrícula nova no mês da importação.** No ensaio: 99 alunos antigos importados viraram "Novas matrículas 99". Em `private.results_rows`, `new_enrollments` usa a data do evento; passa a ser:
- evento de criação já como `active` (`from_status is null`): conta na data `students.enrolled_on`;
- primeira ativação de quem **nasceu** `inactive` (menor importado sem responsável; nunca foi `active`, nem `experimental`): também conta em `enrolled_on`;
- `experimental` que vira `active`, e volta de `inactive` ou `cancelled` de quem já foi `active`: continuam na data do evento;
- volta de `on_leave`: continua não contando.
- Cada aluno conta no máximo uma vez por mês, com a data que valeu. `enrolled_on` no futuro não conta antes do dia.
- Não mude as outras sete métricas. A lista de prova e o cartão continuam batendo.
- O texto da métrica no app explica a regra em uma frase. Compare com "Novas matrículas" do painel (`dashboard.ts`, que usa `enrolled_on`): se continuarem diferentes, diga no retorno em que casos.
- Na prévia da importação, quando houver linha **sem** data de matrícula, avise quantas são, que elas entram com a data de hoje e contam como matrícula nova deste mês.

**C2. Data de matrícula no futuro passa na importação**, embora a mensagem `import_enrolled_on_invalid` diga que não. Recuse no banco (`import_students`, com o "hoje" da academia) e na prévia do app. Confira `create_student`, `update_student` e `convert_lead`: se aceitarem futuro, só relate, sem mudar.

**C3. A lista de prova da Frequência corta em 1.000 linhas sem aviso** (`src/lib/data/results.ts`, `academy_results_rows` sem paginação; o PostgREST limita a 1.000). Use `fetchAllRows` com `{ count: "exact" }` e `.range()`, como `src/lib/data/graduation.ts:88-104`. A contagem e o total passam a ser sobre todas as linhas, e a tela mostra a lista em páginas (use o componente de paginação que o app já tem), porque 3.250 linhas viram 5,6 MB de HTML.

**C4. Planilha grande demais mostra erro de rede.** Em `student-import-flow.tsx`, confira `file.size` contra `IMPORT_FILE_MAX_BYTES` antes de enviar e mostre `IMPORT_FILE_TOO_LARGE`.

**C5. Texto com o mês repetido.** `src/lib/actions/metrics.ts` monta "Nenhum registro de vencido no mês no mês." e "de interessados do mês no mês". Reescreva para ficar certo em todas as métricas, e teste todas.

**C6. Colunas comuns que a importação não reconhece:** "Nasc.", "Dt. nasc.", "Data nasc.", "Cel. responsável", "Celular do responsável", "Fone do responsável", "Tel. mãe", "Celular da mãe" e parecidas. Acrescente apelidos sem criar ambiguidade (um cabeçalho nunca pode servir a dois campos) e teste.

## Frente D: `detalhes` (telas e exportação)

**Arquivos:** `src/lib/export/**`, `src/components/onboarding/**`, `src/lib/data/onboarding.ts`, `src/app/app/[academySlug]/students/[studentId]/confirm-step.tsx` e `guardians-section.tsx`, `src/components/leads/spam-controls.tsx`, `src/components/**/show-on-site-toggle.tsx` (onde estiver), a tela de modelo do certificado (`settings-editor.tsx`), `src/lib/data/support.ts`, `src/app/platform/messages/**`, `src/app/invite/**`, e os testes unitários deles. Sem migration.

- **D1. Hora dos arquivos do ZIP** (`src/lib/export/zip.ts`, `dosDateTime`): usa o relógio do servidor (UTC na Vercel), 3 horas à frente do LEIAME. Use o fuso da academia que a exportação já conhece, ou `America/Sao_Paulo`, sem depender do fuso do processo. Teste com horário perto da meia-noite.
- **D2. CSV sem linhas sai vazio**: passa a sair com o cabeçalho.
- **D3. Primeiros passos:** o passo "Telefone e cidade" também exige a UF (`public.academy_onboarding`): o texto passa a dizer. E "Cadastrar o primeiro aluno" leva a `/students/new` embora a dica fale da planilha: ofereça os dois caminhos.
- **D4. "Desvincular" some na academia suspensa.** O banco permite de propósito (`private.require_privacy_role`, decisão BD-B7), mas `ConfirmStep` não repassa `allowWhenReadOnly`. Dê a prop ao `ConfirmStep` (padrão `false`) e ligue só no "Desvincular".
- **D5. O inverso:** "Descartar todos" da quarentena aparece na suspensa e o banco sempre recusa. Tire `allowWhenReadOnly` dali. O interruptor de mostrar a turma no site e "Salvar modelo" do certificado usam botão próprio e só avisam depois: mostre `ReadOnlyNotice` como os outros formulários.
- **D6. Mensagem de suporte com `page_path` nulo** derruba a caixa inteira da BeltFlow (`src/lib/data/support.ts`): aceite nulo e trate como `/`.
- **D7. Convite aberto sem conta:** o botão principal é "Entrar", mas quem chega por convite quase sempre precisa criar a conta. Troque a ordem de destaque: "Criar conta" principal, "Já tenho conta" secundário. Vale para o convite da equipe e o do portal. Confira em `tests/e2e/**` os nomes usados e liste no retorno os que mudariam (não edite os E2E).
