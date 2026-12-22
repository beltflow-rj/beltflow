# Sprint 10d — Turma, plano e faixa a partir da planilha (rascunho de plano)

> **Status: rascunho, espera a aprovação do fundador** (escrito em 22/12/2026). Nada foi implementado.
>
> **Origem:** revisão geral de 22/12/2026. A importação da planilha cria os alunos, mas deixa a turma, o plano e a conferência da faixa para depois, um aluno por vez.
>
> **Nome:** 10d, porque a 10c já está em `develop` e a 10b-2 continua sendo o dia da subida para a nuvem.

## 1. Objetivo

No primeiro dia do piloto, o mestre envia a planilha que já usa, e cada aluno entra na turma e no plano certos na mesma passada. A faixa de cada um fica pronta numa lista, para o mestre conferir e confirmar com todos à vista, em vez de abrir uma página por aluno.

## 2. Resumo para você

- **O problema:** para 120 alunos, são cerca de 360 operações repetidas: 120 matrículas em turma, 120 planos e 120 confirmações de faixa. Contando nas telas atuais, são uns 14 cliques por aluno, perto de 1.700 no total, mais os nomes e as datas digitados. A meio minuto por operação, dá umas 3 horas (estimativa; ninguém cronometrou). Sem a turma, a chamada abre vazia. Sem o plano, não há mensalidade para gerar. Sem a faixa confirmada, o sistema não mostra quem está perto de graduar.
- **A proposta:**
  1. A planilha passa a aceitar as colunas **Turma**, **Plano**, **Vencimento**, **Na faixa desde** e **Último grau em**. O app mostra cada nome de turma e de plano que encontrou e pergunta a qual turma ou plano do BeltFlow ele corresponde.
  2. Uma tela nova, **Conferir faixas**, mostra os alunos em lista, 20 por vez, para o mestre conferir e confirmar.
- **O que não muda:** a faixa só vale depois que um mestre autorizado confirma, olhando cada aluno. O professor não vê valores. O financeiro continua vendo só a faixa atual, sem datas nem histórico (D-S4-13, da Sprint 04). Nada é gravado sem uma prévia.
- **Meta:** 120 alunos com turma, plano e faixa conferida em até 20 minutos e 170 cliques (seção 8).
- **O que preciso de você:** aprovar o plano e responder às seis decisões da seção 7.

## 3. O que existe hoje

Os caminhos de tela começam em `src/app/app/[academySlug]/`; os do banco, em `supabase/migrations/`.

| Operação | Como é feita hoje | Cliques por aluno | Onde está |
|---|---|---|---|
| Colocar na turma | Página da turma (ou ficha do aluno): digitar o nome e clicar em "Matricular" | 1, mais o nome | `classes/[classId]/page.tsx:225-244`; banco `20261231000400_enrollment_backdate_review.sql:15` |
| Ligar ao plano | Só na ficha do aluno: abrir, "Ligar a um plano", escolher o plano e o dia, salvar, voltar | cerca de 7 | `students/[studentId]/finance-section.tsx:320-341`; banco `20261223000200_finance_review_fixes.sql:159` |
| Conferir a faixa | Uma página por aluno; depois de salvar, o app abre a ficha do aluno, e o mestre precisa voltar a Graduações para o próximo | cerca de 6, mais as datas | `graduation/student-card.tsx:153-157`; banco `20261221000400_graduation_explicit_types.sql:376` |

**Não existe caminho em lote para nenhuma das três.** Procurei no app e no banco. Cada função é chamada de um lugar só, para um aluno (`src/features/classes/actions.ts:198`, `src/features/finance/actions.ts:236` e `src/features/graduation/actions.ts:161`), e nenhuma outra função do banco grava matrícula em turma, plano ou faixa inicial. "Gerar mensalidades" trabalha em lote, mas só para quem já tem plano.

Três detalhes que pioram o primeiro dia:
- **Colunas ignoradas em silêncio.** Se a planilha tem "Turma" ou "Mensalidade", o app vai direto para a prévia e não avisa que essas colunas ficaram de fora (`src/features/students/import-actions.ts:165`, `src/lib/import/students.ts:52-110`).
- **Ordem do treinamento.** O roteiro importa os alunos antes de criar as turmas (`docs/PILOT_TRAINING.md:15-20`), e os planos só aparecem no treino do financeiro (linha 33). Com a proposta, turmas e planos precisam existir antes.
- **Grau sem data.** Se o mestre confirma uma faixa com graus sem informar "Último grau em", o app conta o tempo do próximo grau desde a entrada na faixa (`20261221000400:395`). O aluno parece pronto antes da hora.

## 4. Caminhos comparados e o recomendado

| Caminho | Turma | Plano | Faixa | Avaliação |
|---|---|---|---|---|
| **Colunas novas na planilha** | Sim | Sim | Só as datas; quem confirma continua sendo o mestre | **Recomendado.** O mestre traduz cada nome uma vez, não aluno por aluno |
| Lote na página da turma | Sim | Não | Não | Precisa marcar os alunos de cada turma, um por um |
| Lote no Financeiro | Não | Sim | Não | Precisa marcar os alunos de cada plano, um por um |
| Seleção na lista de alunos | Sim | Sim | Não | Uma tela só, mas com 120 marcações para cada operação |
| **Lista de conferência de faixas** | Não | Não | Sim | **Recomendado para a faixa**, a única parte que precisa do olho do mestre em cada aluno |

**Por que este conjunto:** a planilha do mestre já diz a turma, a mensalidade e o vencimento de cada aluno. O trabalho que falta é dizer uma vez que "Seg/Qua/Sex 19h" é a turma "Adulto noite" e que "R$ 150" é o plano "Mensal adulto". As telas de lote pediriam 120 marcações para cada operação, com o mestre copiando da planilha para a tela.

## 5. Proposta, tela a tela

**5.1 Planilha e modelo.** O modelo para baixar ganha as cinco colunas, todas opcionais. O app reconhece sozinho nomes comuns, como "Mensalidade", "Dia de vencimento" e "Faixa desde". Toda coluna que ele não usar aparece na tela com o aviso "não usada". Em "Vencimento", valem "10", "dia 10" ou uma data inteira (conta só o dia); em branco, vale o dia padrão da academia. Outro texto vira erro na linha, como nos campos de hoje.

**5.2 Etapa nova: "Turmas e planos".** Aparece quando a planilha tem coluna de turma ou de plano.
- Cada nome diferente vira uma linha, com quantos alunos ele tem: "Adulto noite (45 alunos)". Ao lado, a pessoa escolhe a turma do BeltFlow. Um nome pode levar a mais de uma turma, como "Adulto + Competição".
- O mesmo vale para os planos: "R$ 150 (60 alunos)" ao lado da lista de planos da academia.
- O app já preenche quando o nome é igual ao da turma ou do plano, ou quando o valor é igual ao de um único plano. Ele nunca preenche por nome parecido.
- "Deixar sem turma" e "Deixar sem plano" são escolhas válidas, mas a pessoa precisa escolher: nenhum nome fica sem resposta.
- Se o valor da planilha for diferente do preço do plano escolhido, a tela avisa: "Na planilha está R$ 120,00 e o plano custa R$ 150,00. Se há desconto, depois de importar e antes de gerar as mensalidades, anule a ligação na ficha do aluno e ligue de novo com o desconto."
- Uma pergunta para a planilha inteira: "A partir de quando o BeltFlow cobra estes alunos?" (D-10d-3).
- Sem turma ou plano cadastrado, a tela diz para cadastrar antes e mostra o link.
- O administrador importa e coloca nas turmas, mas não liga planos, porque só o dono e o financeiro mexem em dinheiro (D-S5-5). A tela dele avisa e sugere que o dono envie a mesma planilha depois (D-10d-2).

**5.3 Conferir e importar.** A prévia que já existe passa a mostrar, em cada linha, a turma, o plano e o vencimento que o aluno vai receber. O menor sem responsável continua entrando inativo, e a linha avisa que a turma e o plano ficam para quando ele tiver responsável. A gravação é tudo ou nada: as linhas válidas entram com turma e plano, ou nenhuma entra.

**5.4 Resultado.** O cartão diz quantos alunos entraram, quantos foram para uma turma, quantos receberam plano e quantos ficaram sem um dos dois. Abaixo, dois atalhos: "Conferir faixas", para quem aprova, e "Gerar mensalidades", para o dono.

**5.5 Conferir faixas.** Nova tela em Graduações, só para quem aprova, enquanto houver aluno sem faixa confirmada.
- 20 alunos por vez, em ordem de nome, com a idade, a faixa e o grau da planilha e as datas "Na faixa desde" e "Último grau em" (esta só para quem tem grau). As datas vêm preenchidas quando a planilha as trouxe.
- O mestre confere, corrige ou digita as datas e marca cada aluno. **Nada vem marcado.** Faixa ou grau errado se acerta na página individual de confirmação, como hoje.
- Aluno sem faixa na planilha aparece como branca, com o aviso "faixa não informada". É a mesma sugestão da página individual, e só vale se o mestre marcar. Aluno com grau e sem "Último grau em" mostra o aviso de que o próximo grau conta desde a entrada na faixa.
- "Confirmar marcados" mostra uma última frase, com o número de alunos e o aviso de que o registro não pode ser editado depois, só anulado na ficha.
- Quem precisa de justificativa (idade abaixo da regra da IBJJF, por exemplo) recebe um link para a página individual. O próprio mestre e os filhos dele aparecem bloqueados, com o motivo: outra pessoa autorizada confirma.
- Se o mestre ainda não tem o cadastro de professor com faixa, a tela diz isso antes de tudo, como já acontece na página de um aluno.

**5.6 Treinamento.** O roteiro do piloto passa a seguir esta ordem: dados da academia e regra de graduação; cadastro de professor do mestre, com a faixa; turmas; planos; importar a planilha; conferir faixas; gerar mensalidades; convidar a equipe.

## 6. O que não entra

- **Lote na página da turma, no Financeiro ou na lista de alunos.** Fica para depois do piloto, se o uso mostrar a falta (por exemplo, para trocar uma turma inteira).
- **Criar turma ou plano pela planilha.** A turma precisa de horário e professor; o plano, de um valor conferido.
- **Descontos e bolsas.** Continuam na ficha do aluno. O aviso da etapa 5.2 mostra onde o valor não bate.
- **Duas colunas de turma na mesma planilha.** Cada campo usa uma coluna só; quem tem "Turma 1" e "Turma 2" junta as duas antes de enviar.
- **Arquivo do Excel (.xlsx).** Continua só CSV (D-S10-1).
- **Adivinhar nomes parecidos, com ou sem IA.** Um palpite errado coloca o aluno na turma ou na cobrança errada.
- **Confirmar faixa sem o mestre.** Nunca, em nenhuma tela.

## 7. Decisões para você

| # | Decisão | Recomendação | Alternativa |
|---|---|---|---|
| D-10d-1 | Por onde entram a turma e o plano | **Pelas colunas da planilha, com a etapa "Turmas e planos"** | Telas de lote na turma e no Financeiro, com cerca de 120 marcações em cada |
| D-10d-2 | Enviar a planilha de novo para quem já está cadastrado | **Completar só o que falta, mostrando na prévia:** turma para quem não está em nenhuma, plano para quem não tem, datas para quem ainda não confirmou a faixa. Nunca troca nada que já existe. Serve para a coluna esquecida, para o administrador que não liga planos e para o menor que ganhou responsável depois | Continuar pulando quem já existe (regra atual, D-S10-5); esquecer uma coluna volta a custar um aluno por vez |
| D-10d-3 | Primeiro mês de cobrança | **Perguntar uma vez por planilha, com "a partir do mês que vem" já marcado**, para quem já pagou este mês não nascer vencido | Cobrar sempre a partir deste mês |
| D-10d-4 | Marcar os alunos na lista de faixas | **Um por um, sem "marcar todos".** São uns 120 cliques, poucos minutos, e o mestre passa os olhos em cada linha | Botão "Marcar os desta página", só para linhas completas e sem aviso. Economiza uns 100 cliques, mas facilita confirmar sem ler |
| D-10d-5 | Data de faixa que a planilha não trouxe | **O mestre digita; o app nunca inventa a data.** Sem o dia exato, vale o primeiro do mês | Usar a data de matrícula como entrada na faixa, o que faria alunos parecerem prontos antes da hora |
| D-10d-6 | Quando fazer | **Antes do dia da nuvem (10b-2)**, porque a importação acontece no primeiro dia do piloto | Depois, com as 360 operações feitas à mão no começo do piloto |

**Também ajuda, antes de começar:** pedir ao mestre só a linha de títulos da planilha e a lista das turmas e dos planos dele, sem nenhum dado de aluno. Com isso, o app já reconhece os nomes que ele usa.

## 8. Critérios de aceitação

1. **Tempo e cliques:** com uma planilha sintética de 120 alunos, 5 turmas, 3 planos e todas as colunas preenchidas, do envio do arquivo à última faixa confirmada são até **20 minutos e 170 cliques**, contra cerca de 1.700 hoje. Sem a coluna "Na faixa desde", até 35 minutos. Um teste automático conta os cliques; o tempo é medido por uma pessoa com cronômetro.
   - Como estimei: a importação custa uns 25 cliques e 5 minutos (enviar, ligar 8 nomes, conferir e importar). A lista de faixas custa 120 marcas e 2 cliques em cada leva de 20, com 5 segundos por aluno para ler e marcar, e 6 segundos para digitar cada data que faltar. Deixei uma folga no tempo.
2. Depois da importação, a chamada do dia mostra os alunos nas turmas certas, e "Gerar mensalidades" do primeiro mês de cobrança conta exatamente os alunos que receberam plano.
3. Enviar a mesma planilha duas vezes não cria nada em dobro, e a segunda prévia diz que não há nada a fazer.
4. Uma falha no meio da gravação não deixa nada gravado: nem aluno, nem turma, nem plano.
5. Turma, plano ou aluno de outra academia é recusado, inclusive para quem é dono de duas academias.
6. A importação do administrador não grava plano, mesmo que alguém force o envio.
7. Na lista de faixas, não dá para confirmar o próprio registro, o de um filho, um aluno que precisa de justificativa ou uma linha sem data. O professor sem a marca de aprovador, o administrador e o financeiro não abrem a tela.
8. Importar 1.000 linhas com turma, plano e datas leva menos de 5 segundos, a mesma meta da 10a (`docs/sprints/sprint-10/CONTRACT_10A.md:23`). Hoje, sem esses campos, leva cerca de 0,44 segundo.
9. Verificação completa: `npm run check`, testes do banco, sabotagens, mutações, E2E em computador e celular, e revisões independentes de segurança, banco e telas.

## 9. Riscos

- **Nome ligado à turma errada.** Um erro na etapa "Turmas e planos" vale para todos os alunos daquele nome. A prévia mostra a turma e o plano de cada um antes de gravar.
- **Faixa confirmada errada.** O registro não pode ser editado. Corrigir exige anular e confirmar de novo, com justificativa. Por isso nada vem marcado, e a frase final repete o aviso.
- **Muitos preços combinados à parte.** Quem paga valor diferente do plano precisa do desconto na ficha, um por um. Se forem muitos, vale pensar numa coluna de desconto depois do piloto.
- **Muitos "prontos" no primeiro dia.** Com todas as faixas confirmadas, a lista de graduação mostra quem já cumpriu o tempo mínimo. É o retrato real, e a decisão continua do mestre.
- **Turma ou plano arquivado entre a prévia e a gravação.** O sistema recusa a gravação inteira e pede para conferir de novo.

## 10. Parte técnica

### 10.1 Banco: uma migration nova, depois de `20270101000100`, e pgTAP a partir do 49

- **`public.import_students`** muda o retorno e ganha um parâmetro. Por isso, a migration apaga a versão atual (`20261231000200_pilot_review_fixes.sql:69`) e cria a nova, com `grant execute` explícito para `authenticated`, porque a `20270101000100` tirou o acesso padrão.
  - Assinatura: `import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean, p_plans_from date default null) returns table(row_number integer, outcome text, error_key text, student_id uuid, classes_added integer, plan_linked boolean)`.
  - Campos novos por linha: `class_ids` (até 5), `plan_id`, `due_day`, `belt_since` e `degree_since`. Cada id é conferido contra `p_academy_id`, que vem de `requireAcademy`, nunca do navegador.
  - A turma e o plano são gravados por `enroll_student` (a partir de hoje) e `subscribe_student` (a partir de `p_plans_from`, que só pode ser hoje ou o dia 1º do mês seguinte), na mesma transação dos alunos. As regras dessas funções valem sem cópia.
  - Quem já está cadastrado volta como `completed` quando algo é completado (D-10d-2), e como `duplicate` quando não há nada a completar.
  - Administrador que mandar `plan_id` é recusado antes de qualquer gravação, porque `subscribe_student` só aceita dono e financeiro (`20261223000200:174`).
  - Continuam como hoje: `require_role` com a guarda da academia suspensa, 1.000 linhas, 2 MB, 20 gravações e 60 prévias por hora por academia, a trava por academia e o contador de matrícula.
  - Auditoria: alunos, matrículas em turma, planos e faixas já entram no histórico de alterações pelos gatilhos atuais; a tabela nova ganha o dela.
  - Erros novos em `src/lib/errors.ts`: `import_class_invalid`, `import_plan_invalid`, `import_plan_forbidden`, `import_due_day_invalid`, `import_belt_since_invalid` e `import_plans_from_invalid`.
- **Tabela `student_declared_belt_dates`**, com as datas de faixa da planilha: chave estrangeira composta com a academia, leitura só para dono, administrador e professor, nenhuma escrita direta e auditoria com rótulos. As datas não ficam em `students` porque o financeiro lê essa tabela inteira, e a D-S4-13 esconde as datas dele.
- **`public.starting_belt_queue(p_academy_id uuid)`**, só para aprovadores: alunos sem faixa confirmada, com a faixa declarada, as datas, a idade, o motivo de justificativa e o aviso de registro próprio ou de filho.
- **`public.confirm_starting_belts(p_academy_id uuid, p_rows jsonb, p_commit boolean) returns table(student_id uuid, error_key text)`**: até 50 alunos por vez, com as mesmas regras de `confirm_starting_belt` num auxiliar privado usado pelas duas funções. Com qualquer erro, nada é gravado, e cada linha volta com o motivo. Não precisa de limite de tentativas, porque cada aluno só pode ser confirmado uma vez.
- **`student_imports`** ganha as contagens de completados, turmas e planos. O CHECK das contagens e o mapa do histórico (`tests/unit/audit-map.test.ts`) mudam junto.

### 10.2 App e testes

- Depois de gravar, a importação atualiza também as telas de turmas, financeiro, graduação e início; hoje atualiza só a lista de alunos.
- **pgTAP, sabotagens e mutações:** turma e plano de outra academia; dono de duas academias misturando ids das duas; administrador com `plan_id`; professor e financeiro importando; academia suspensa na prévia e na gravação; financeiro lendo as datas; completar sem trocar nada; tudo ou nada; registro próprio ou de filho na lista.
- **Unitários e E2E:** ligação das colunas, vencimento, sugestão de nome e valor, espelho das permissões, contagem de cliques e o fluxo da seção 8, em computador e celular.

### 10.3 Divisão entre agentes

| Frente | Arquivos que só ela altera |
|---|---|
| Banco | `supabase/migrations/` (arquivo novo), `supabase/tests/`, seed e `src/types/database.ts` |
| Importação | `src/lib/import/`, `src/features/students/import-*`, `src/lib/data/student-import.ts`, `src/components/import/`, `students/import/` e os testes deles |
| Faixas | `graduation/` (tela nova e atalho), `src/features/graduation/`, `src/lib/data/graduation.ts`, `src/lib/graduation/` e os testes deles |
| Coordenação | `src/lib/errors.ts`, `src/lib/permissions/roles.ts`, `db-mirror.test.ts`, `audit-map.test.ts`, E2E, documentação e o roteiro de treinamento |

Um contrato escrito antes fixa as assinaturas, as chaves de erro e os textos, e só a frente Banco usa o Supabase local. Depois da integração vêm `npm run check`, o E2E duas vezes no mesmo servidor, as revisões independentes e uma rodada de correções. Commits locais; push, PR e deploy só com a sua autorização.
