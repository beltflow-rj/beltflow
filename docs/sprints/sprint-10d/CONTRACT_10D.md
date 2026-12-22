# Contrato da Sprint 10d — turma, plano e faixa a partir da planilha

> 22/12/2026. Fonte do comportamento: `docs/sprints/SPRINT_10D_PLAN.md`, com **todas as recomendações** da seção 7. O fundador autorizou seguir sem perguntar ("siga todo o trabalho! sem me pedir permissão para nada"); as decisões ficam em `docs/DECISIONS.md` para ele confirmar. Este contrato fixa nomes, assinaturas e donos de arquivos. Onde ele muda o plano, a mudança está escrita aqui.

## 0. O que este contrato acrescenta ao plano

| # | Decisão | Por quê |
|---|---|---|
| D-10d-7 | **"Trancado" na planilha entra como "Afastado"**, na turma e **sem plano** | No ensaio, 8 das 120 linhas vinham "Trancado" e davam erro. O sistema já tem "Afastado" (na chamada, fica à parte e não leva falta), mas a mensalidade é cobrada enquanto houver plano (Sprint 05, regra 9): quem está parado não pode nascer cobrado. Quando voltar, liga-se o plano na ficha ou pela planilha |
| D-10d-8 | Reenviar a planilha também completa a **faixa declarada de quem não tem nenhuma**; as **datas** só entram quando a faixa da linha é a mesma da ficha | Esquecer a coluna "Faixa" é tão provável quanto esquecer "Turma". Uma data de roxa numa ficha azul seria pior que nenhuma |
| D-10d-9 | Trocar a faixa declarada na ficha **apaga as datas que vieram da planilha**; trocar só o grau apaga só a data do grau | As datas eram da faixa antiga |
| — | `confirm_starting_belts` não tem prévia (`p_commit` do plano sai) | A tela já mostra tudo antes, e um erro devolve o motivo de cada linha sem gravar nada |

## 1. Regras para todas as frentes

- Pasta: `C:\Users\lucas\beltflow-10d` (branch local `feature/sprint-10d-batch-enrollment`). **Não toque** em `C:\Users\lucas\beltflow`, `C:\Users\lucas\beltflow-fix` nem em outra cópia. Outras frentes editam a mesma pasta: mexa só nos seus arquivos.
- **Só o coordenador altera:** `src/lib/errors.ts`, `src/types/database.ts`, `src/lib/permissions/roles.ts`, `tests/unit/db-mirror.test.ts`, `tests/unit/audit-map.test.ts`, `supabase/tests/database/40_academy_write_guard.sql`, `scripts/pgtap-sabotage.mjs`, `tests/e2e/**` e `docs/`. As chaves de erro e os tipos novos já estão lá. Precisou de outra mudança: devolva o trecho pronto no retorno.
- **Banco:** nunca use o banco `postgres` (é o do app), nunca rode `supabase db reset`, `supabase test db`, `test:e2e` nem suba servidor. Use um clone só seu, com a pasta de testes desta cópia:
  `TESTES=C:/Users/lucas/beltflow-10d/supabase/tests/database bash "<S>/banco/testar.sh" <nome> -m <sua migration> -t <seu teste>` (`<S>` = `C:/Users/lucas/AppData/Local/Temp/claude/s/855376267564/scratchpad`; leia o cabeçalho do arquivo). `--todos` roda a suíte inteira: rode no fim. Apague o clone com `--apagar` quando terminar.
- **Migration:** um arquivo novo, com o nome dado. Nunca edite migration existente. Cabeçalho explicando o porquê, no estilo de `20270101000100_service_key_least_privilege.sql`. Não destrutiva. Função recriada parte do **corpo em vigor** (`pg_get_functiondef` no seu clone), mudando só o necessário.
- **Permissões:** função nova em `public` não nasce mais executável por ninguém. Termine com `revoke execute on function ... from public, anon;` e `grant execute on function ... to authenticated;` só das funções da sua migration (nunca `revoke ... on all functions`). Tabela nova: RLS ligada, `revoke all`, grants explícitos, nenhum INSERT/UPDATE/DELETE para `authenticated`.
- `SECURITY DEFINER` com `search_path = ''`; papel por `private.require_role`, `private.require_read_role` ou `private.require_approver`; erro como `raise exception '<chave>'`. O `p_academy_id` vem de `requireAcademy(slug)` no app; cada id dentro das linhas é conferido contra ele.
- **pgTAP:** um arquivo novo, com o nome dado: caso feliz, cada papel que não pode, outra academia (inclusive quem é dono das duas), anon, academia suspensa e o que falhava antes. Teste que passa sem a migration não prova nada.
- **Sabotagens:** `<S>/revisao/sabotagens/<frente>.mjs`, no formato de `exemplo.mjs`, na faixa de números da frente. Rode com `TESTES=... node "<S>/banco/sabotar.mjs" <clone> <fragmento>`. Uma por regra que importa; todas têm de sair "PEGA".
- **App:** convenções do `CLAUDE.md`; textos na voz da marca (`.claude/skills/beltflow-brand/references/voice.md`): frase curta, português do Brasil, sem rótulo em caixa-alta, sem ponto médio como separador, sem travessão. Nada de botão inerte. Alvo de toque de 44 px. Reaproveite os componentes que existem (`SectionCard`, `HighlightCard`, `StatusPill`, `BeltChip`, `BeltInfo`, `Field`, `SelectField`, `SubmitButton`, `ReadOnlyNotice`, `Notice`).
- **Testes unitários:** os seus com `npx vitest run <arquivos>`, mais `npx eslint` e `npx prettier --check` nos seus arquivos. `npx tsc --noEmit` pode mostrar erro de outra frente: olhe só os seus.
- Não faça commit, push nem mude de branch. Não apague nada que você não criou. Contrato errado ou impossível: não improvise, diga no retorno.

## 2. Frente `faixas-banco`

**Arquivos:** `supabase/migrations/20270101001000_starting_belt_batch.sql`, `supabase/tests/database/60_starting_belt_batch.sql`. Sabotagens S740 a S769.

### 2.1 `public.student_declared_belt_dates`
- Colunas: `student_id uuid` (chave primária), `id uuid not null default gen_random_uuid()` (como `student_ranks`, para o histórico), `academy_id uuid not null`, `belt_since date`, `degree_since date`, `created_by uuid references public.profiles (id) on delete set null`, `created_at`, `updated_at` com o gatilho que as outras tabelas usam.
- Chave estrangeira composta `(academy_id, student_id)` para `public.students (academy_id, id)` com `on delete cascade`. CHECKs nomeados: pelo menos uma data; as duas finitas; `degree_since >= belt_since` quando há as duas. Índice em `academy_id`.
- RLS: leitura para dono, administrador e professor da academia. **O financeiro não lê** (D-S4-13), o portal também não. Nenhuma escrita direta.
- Histórico: gatilho `private.audit_row()`, linha em `private.audit_entities` e uma linha por coluna em `private.audit_field_map` (as datas mostram o valor; ids e autoria seguem as outras tabelas).
- Gatilho em `public.students` (`after update of declared_belt, declared_degree`): faixa mudou, apaga a linha; só o grau mudou, zera `degree_since` (e apaga a linha se não sobrar nenhuma data). D-10d-9.

### 2.2 Um só caminho para confirmar
- `private.confirm_starting_belt_core(...)`: o corpo de `public.confirm_starting_belt` depois da conferência de quem aprova. `public.confirm_starting_belt` mantém assinatura, ordem das conferências, erros e comportamento; os testes de hoje passam sem mudança.

### 2.3 `public.starting_belt_queue(p_academy_id uuid)`
`returns table(student_id uuid, full_name text, registration_number integer, birth_date date, year_age integer, status public.student_status, declared_belt public.belt_color, declared_degree smallint, track public.belt_track, level_id uuid, belt public.belt_color, degree smallint, max_degrees smallint, belt_since date, degree_since date, blocked_by text, reasons text[])`
- Quem: dono, ou professor com a marca de aprovador. É leitura (`private.require_read_role`), então funciona na academia suspensa; não exige a ficha de professor com faixa (a tela avisa disso antes).
- Quem aparece: aluno não arquivado, `experimental`, `active` ou `on_leave`, sem graduação valendo. Ordem: nome, depois matrícula.
- A faixa sugerida é a da página individual: `suggestedTrack` e `levelFor` (`src/lib/graduation/approval.ts` e `confirm-form.tsx`): declarada só de criança, trilha infantil; declarada que não é branca, adulto; branca ou sem faixa, pela idade do ano (16 ou mais, adulto). Sem faixa declarada: branca, sem grau.
- `blocked_by`, na ordem: `own_record` (`private.acts_on_own_student`, que cobre o próprio registro e o de um filho), `level` (a faixa não existe ou está desligada nos critérios, ou o grau passa do limite dela: `level_id` nulo quando a faixa não serve), `justification` (com `reasons`: `age`, `reconfirmation`). Nulo: pode ser marcado.
- `belt_since` e `degree_since` vêm de `student_declared_belt_dates`; `degree_since` só quando `degree > 0`. Data que hoje não valeria (futuro, antes do nascimento) volta nula.
- Desempenho: 1.000 alunos em menos de 1 s no clone.

### 2.4 `public.confirm_starting_belts(p_academy_id uuid, p_rows jsonb) returns table(student_id uuid, error_key text)`
- `private.require_approver(p_academy_id)` (que já recusa a academia suspensa).
- `p_rows`: array de 1 a 50 objetos `{student_id, level_id, degree, belt_since, degree_since}`. Forma errada, aluno repetido ou tamanho fora: `invalid_graduation_input`.
- `level_id` e `degree` são os que o mestre viu. Se a ficha mudou no meio do caminho, a conferência do banco pega (`justification_required`) e nada é gravado.
- Aluno de outra academia ou que não existe: `not_found` na linha. Trave os alunos em ordem de `id` antes de gravar.
- Cada linha passa por `private.confirm_starting_belt_core`, sem justificativa, sem observação e sem faixa infantil anterior. **Tudo ou nada:** com um erro em qualquer linha, nada fica gravado, e a função devolve todas as linhas, cada uma com o seu motivo (`error_key` nulo nas que estavam certas). Só as chaves de erro nossas viram motivo; erro inesperado do Postgres sobe.
- Uma linha de retorno por linha enviada, na mesma ordem.

## 3. Frente `faixas-app`

**Arquivos:** `src/app/app/[academySlug]/graduation/**` (menos `certificates/` e `rules/`), `src/lib/data/graduation.ts`, `src/features/graduation/**`, `src/lib/graduation/**`, `src/lib/validations/graduation.ts` e os testes deles (`tests/unit/graduation-*.test.ts`). Não toque em `src/components/import/**`.

- **Rota:** `src/app/app/[academySlug]/graduation/confirm/page.tsx` ("Conferir faixas"), com `startingBeltsPath(slug)` em `src/lib/graduation/paths.ts`. Só quem aprova (`canApproveGraduation`); os outros recebem 404. Sem ficha de professor com faixa: o mesmo aviso da página individual, antes da lista. Academia suspensa: a lista aparece, com `ReadOnlyNotice` no lugar da confirmação.
- **Leitura:** `getStartingBeltQueue(academyId)` com `fetchAllRows` e `{ count: "exact" }`, como `getEligibility`.
- **Lista:** 20 por página (`?pagina=`), em ordem de nome, e quantos faltam no total. Depois de confirmar uma página cheia, a mesma página mostra os próximos. Cada aluno: caixa de marcar, nome (link para a ficha), matrícula e idade (`studentMetaLine`), faixa e grau (`BeltInfo` ou `BeltChip`), "Na faixa desde" e, só para quem tem grau, "Último grau em", preenchidas quando vieram da planilha.
- **Nada vem marcado, e não existe "marcar todos"** (D-10d-4). A data que falta é digitada pelo mestre; o app não sugere nenhuma (D-10d-5). Sem o dia exato, o primeiro do mês, dito uma vez no topo.
- Avisos na linha: "Faixa não informada" (sugestão branca); grau sem "Último grau em": "Sem a data do último grau, o próximo grau conta desde a entrada na faixa."
- Linhas bloqueadas não têm caixa de marcar: `own_record`, "É o seu registro ou o de um filho. Outra pessoa autorizada confirma."; `justification`, com o motivo de `CONFIRM_REASON_TEXT` e o link "Confirmar com justificativa" para a página individual; `level`, link "Escolher a faixa" para a página individual.
- "Confirmar marcados" confere no navegador (data faltando, futura, antes do nascimento, grau antes da faixa), leva o foco à primeira linha com problema e abre a frase final, com o número de alunos e o aviso de que o registro não pode ser editado, só anulado na ficha. Depois, "Confirmar N faixas" grava.
- **Ação:** `confirmStartingBeltsAction(slug)` em `src/features/graduation/actions.ts`: `requireAcademy`, `canApproveGraduation`, Zod (1 a 50 linhas), RPC, `revalidateGraduationViews`. Erro por linha volta por `student_id` e aparece na linha; as marcas e as datas digitadas não se perdem.
- **Entradas:** na lista "A confirmar" de Graduações e no cartão de destaque quando a situação é essa, um botão "Conferir faixas" para quem aprova, no lugar da âncora de hoje. A página individual ganha as datas da planilha já preenchidas (o mestre ainda confirma) e o caminho de volta para a lista quando a pessoa veio dela.
- Espelho TS da faixa sugerida e dos motivos continua em `approval.ts`; a fila usa o que o banco devolve.

## 4. Frente `importacao-banco` (começa depois da integração do lote 1 da revisão)

**Arquivos:** `supabase/migrations/20270101001100_import_classes_plans.sql`, `supabase/tests/database/61_import_classes_plans.sql`, `supabase/tests/perf/student_import.mjs`. Sabotagens S770 a S799.

`public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean, p_plans_from date default null) returns table(row_number integer, outcome text, error_key text, student_id uuid, classes_added integer, plan_linked boolean, belt_filled boolean)` (apaga a de quatro parâmetros e cria a nova, com grant explícito).

- **Campos novos na linha:** `class_ids` (array de até 5 uuids, sem repetir), `plan_id` (uuid), `due_day` (1 a 31, número ou texto), `belt_since` e `degree_since` (ISO). `status` passa a aceitar `on_leave`.
- **Erros da chamada inteira**, antes de qualquer trabalho por linha: turma que não é da academia ou está arquivada (`import_class_invalid`), plano idem (`import_plan_invalid`), administrador com qualquer `plan_id` (`import_plan_forbidden`), `p_plans_from` que não seja hoje nem o dia 1º do mês seguinte, no fuso da academia, quando há plano (`import_plans_from_invalid`). Id malformado conta como turma ou plano inválido.
- **Erros da linha:** `import_due_day_invalid` (só quando a linha tem plano) e `import_belt_dates_invalid` (futuro, antes do nascimento, grau antes da faixa, ou formato).
- **Aluno novo:** entra como hoje; depois `enroll_student` em cada turma (a partir de hoje) e `subscribe_student` (a partir de `p_plans_from`, sem desconto, com `due_day`). Menor que entra inativo fica sem turma e sem plano. `on_leave` entra na turma e fica sem plano (D-10d-7); menor `on_leave` sem responsável legal entra inativo como os outros. As datas vão para `student_declared_belt_dates`, inclusive as do inativo.
- **Quem já está cadastrado** (mesmo nome e nascimento, D-10d-2 e D-10d-8), sem nunca trocar o que existe:
  - turmas, só se não está em nenhuma turma aberta e a situação permite;
  - plano, só se nenhuma ligação não anulada alcança `p_plans_from`, e só para `active` ou `experimental`;
  - faixa e grau, só se a ficha não tem faixa declarada nem qualquer graduação;
  - datas, só as vazias, só sem graduação valendo, e só se a faixa da linha é a mesma da ficha (depois de completar);
  - algo completado: `completed`; nada a completar: `duplicate` com `import_duplicate_existing`; ficha inativa, cancelada ou arquivada, com turma ou plano na linha: `duplicate` com `import_duplicate_inactive`;
  - mais de uma ficha não arquivada com o mesmo nome e nascimento: `duplicate`, sem completar.
- `classes_added`, `plan_linked` e `belt_filled` valem na prévia (o que vai acontecer) e na gravação (o que aconteceu). `student_id` só depois de gravar, nas linhas criadas e completadas.
- Uma transação só: qualquer erro desfaz tudo. A mesma planilha duas vezes não cria nada em dobro, e a segunda prévia não tem nada a fazer.
- `student_imports` ganha `completed_count`, `class_count` (matrículas em turma) e `plan_count`, com o CHECK do total e o mapa do histórico em dia.
- Continuam: papéis, limites, trava por academia, contador de matrícula e tetos. Estude a ordem de travas com `subscribe_student`, `generate_invoices` e `archive_plan` e explique no cabeçalho.
- Confira quem lê `student_status_events` com nascimento `on_leave` (`private.results_rows`, avisos): nenhuma métrica pode contar o importado afastado como matrícula nova nem como volta.
- 1.000 linhas com turma, plano e datas em menos de 5 s.

## 5. Frente `importacao-app` (junto com a 4)

**Arquivos:** `src/lib/import/**`, `src/features/students/import-*`, `src/lib/data/student-import.ts`, `src/components/import/**`, `src/app/app/[academySlug]/students/import/**` e os testes deles.

- **Colunas novas no modelo e na ligação:** Turma, Plano, Vencimento, Na faixa desde, Último grau em. Apelidos comuns ("Mensalidade", "Valor", "Dia de vencimento", "Faixa desde", "Horário"), sem que um cabeçalho sirva a dois campos. "Vencimento" aceita "10", "dia 10" e data inteira (conta o dia). "Trancado", "Trancada", "Afastado", "Afastada", "Matrícula trancada" e "Licença" viram `on_leave`.
- **Coluna não usada:** a prévia lista as colunas da planilha que o app não aproveitou.
- **Etapa "Turmas e planos":** aparece quando há coluna de turma ou de plano ligada, entre a ligação das colunas e a prévia.
  - Um item por nome diferente, com quantos alunos tem. Turma: uma ou mais (até 5). Plano: um.
  - Preenchido só quando o nome é igual (sem acento, maiúscula nem espaço extra) ou, no plano, quando o valor da planilha é igual ao de um único plano. Nunca por nome parecido.
  - "Deixar sem turma" e "Deixar sem plano" são escolhas; nenhum nome fica sem resposta.
  - Valor da planilha diferente do preço do plano escolhido: aviso com os dois valores e "Se há desconto, depois de importar e antes de gerar as mensalidades, anule a ligação na ficha do aluno e ligue de novo com o desconto."
  - "A partir de quando o BeltFlow cobra estes alunos?": "A partir do mês que vem" (marcado) ou "Já neste mês" (D-10d-3). Só quando algum plano foi escolhido.
  - Mais de 60 nomes diferentes numa coluna: avisa que provavelmente é a coluna errada e volta à ligação.
  - Sem turma ou sem plano cadastrado: diz isso, com o link para cadastrar, e deixa seguir sem.
  - Administrador: a parte de planos não aparece; uma frase diz que o dono pode enviar a mesma planilha depois. A lista de planos nem é lida.
- **Prévia:** cada linha mostra turma, plano e vencimento que o aluno vai receber; inativo e afastado dizem por que ficam sem. Linhas `completed` dizem o que será completado. O resumo e o botão contam criados e completados ("Importar 99 alunos e completar 3").
- **Resultado:** quantos entraram, quantos foram para uma turma, quantos receberam plano e quantos ficaram sem; atalhos "Conferir faixas" (quem aprova) e "Gerar mensalidades" (dono), só quando fizerem sentido.
- Depois de gravar, `revalidatePath` também de turmas, financeiro, graduação e início.
- O CSV do resultado ganha as colunas Turma e Plano.
- **O que a revisão geral achou nesta tela** (confirmado por verificador):
  - arquivo grande demais é recusado no navegador, antes do envio, com a frase que já existe (`IMPORT_FILE_TOO_LARGE`): hoje, acima de 3 MB, a tela culpa a internet;
  - cada linha da prévia mostra também telefone, e-mail e data de matrícula: coluna ligada errada só aparecia depois de gravar;
  - "Na primeira vez, importe três alunos e confira as fichas antes de mandar a planilha inteira.", na primeira etapa. Desfazer uma importação inteira não existe (pergunta para o fundador);
  - no Excel: "Arquivo, Salvar como, CSV UTF-8 (delimitado por vírgulas)" e, para versão antiga, "ou CSV (separado por vírgulas)". A opção com ponto e vírgula que a tela cita hoje não existe;
  - menor sem responsável legal: "entra como inativo. Depois de vincular o responsável legal, mude o status para Ativo na ficha." Nada muda sozinho;
  - linha sem data de matrícula: a prévia diz que entra com a data de hoje e não conta em "Novas matrículas".

## 6. Coordenação

- Tipos, erros, espelho, catálogo da suspensa, sabotagens no arquivo comum, E2E do fluxo inteiro com a contagem de cliques (seção 8 do plano), desempenho, documentação, treinamento e registro das decisões.
