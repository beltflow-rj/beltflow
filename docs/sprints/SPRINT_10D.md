# Sprint 10d — Turma, plano e faixa a partir da planilha (relatório)

> **Status:** concluída e integrada em `develop` pelo PR #27 (merge `223a87f`) em 22/12/2026.
>
> **Plano:** `docs/sprints/SPRINT_10D_PLAN.md`. O fundador foi dormir com "siga todo o trabalho! sem me pedir permissão para nada", depois de ler que esta sprint seguiria com as opções recomendadas. As decisões D-10d-1 a D-10d-9 esperam a confirmação dele (`docs/DECISIONS.md`).
>
> **Contrato entre as frentes:** `docs/sprints/sprint-10d/CONTRACT_10D.md`.

## 1. O que mudou para quem usa

**O problema.** Depois de importar a planilha, a turma, o plano e a conferência da faixa eram feitos um aluno por vez. No ensaio de 22/12/2026, com 111 alunos: 2 toques e 12 teclas para matricular cada um, 7 toques para ligar cada um a um plano, e uma página por aluno para confirmar a faixa.

| Entrega | Onde |
|---|---|
| **A planilha aceita turma, plano, vencimento, "Na faixa desde" e "Último grau em".** Todas opcionais. Coluna que o app não usa aparece com o aviso "não usada" | Alunos → Importar planilha |
| **Etapa "Turmas e planos".** Cada nome diferente da planilha aparece uma vez, com quantos alunos tem, e a pessoa diz a qual turma ou plano do BeltFlow ele corresponde. O app só preenche sozinho o nome igual ou o valor igual ao de um único plano; nunca o parecido | Importar planilha |
| **Prévia que mostra tudo.** Turma, plano e vencimento de cada aluno, e por que alguém fica sem. Nada é gravado antes de confirmar, e a gravação é tudo ou nada | Importar planilha |
| **Enviar a planilha de novo completa só o que falta** e nunca troca o que já existe. Serve para a coluna esquecida, para o administrador (que não liga planos) e para o menor que ganhou responsável depois | Importar planilha |
| **Conferir faixas.** Os alunos numa lista, 20 por vez, com idade, faixa, grau e datas. O mestre marca um por um, confere a frase final e confirma até 50 de uma vez | Graduações → A confirmar → Conferir faixas |

**O que não mudou.** A faixa só vale depois que um mestre autorizado confirma, olhando cada aluno. Ninguém confirma a própria faixa nem a de um filho. O professor não vê valores. O financeiro continua sem ver as datas da faixa. O app não inventa data: a que falta é digitada.

## 2. Banco

- `20270101001000_starting_belt_batch.sql`: tabela `student_declared_belt_dates` (as datas de faixa que vieram da planilha), a lista `starting_belt_queue` e a gravação em lote `confirm_starting_belts`, até 50 alunos, tudo ou nada.
- `20270101001100_import_classes_plans.sql`: `import_students` passa a receber turma, plano, vencimento e datas, aceita alunos afastados e completa quem já está cadastrado.
- Nenhuma das duas apaga dado. Detalhes em `docs/DATABASE.md`, seção "Sprint 10d".

## 3. Revisões

Cada frente foi escrita por um agente, e outro tentou quebrar o resultado. O ajuste feito em resposta ao revisor não teve uma segunda revisão: ficou com os testes e a conferência do conjunto.
| Frente | O que o revisor achou de mais importante | Resultado |
|---|---|---|
| Faixas, banco | Confirmar faixas ao mesmo tempo que a chamada ou "Gerar mensalidades" podia derrubar uma das duas gravações | Corrigido: a trava deixou de brigar com as outras |
| Faixas, telas | Dois toques rápidos gravavam sem a pessoa ler a frase final; lista velha travava quando outra pessoa já tinha confirmado alguém | Corrigido, com teste de tela |
| Importação, banco | Importar e ligar um plano pela ficha no mesmo instante podia derrubar uma das duas; uma matrícula simultânea desfazia a planilha inteira; primeira importação lenta num banco novo | Corrigidos |
| Importação, telas | Voltar para ligar as colunas apagava as respostas de turma e plano; o aviso de desconto mandava fazer algo que o banco recusa | Corrigidos |

## 4. Verificação

Rodada em 22/12/2026, com a revisão antes do piloto e a 10d juntas.

| Conferência | Resultado |
|---|---|
| Tipos, lint e build | Limpos |
| Testes unitários | 4.994 passaram, 2 pulados de propósito |
| Banco (pgTAP) | 63 arquivos, 4.512 asserções, 0 falhas |
| Sabotagens do banco | 1.036, todas pegas (131 desta sprint) |
| Mutações do espelho SQL e TypeScript | 283, todas pegas |
| Telas, computador e celular | 263 passaram, 15 pulados por projeto, 0 falhas |
| Motor do Safari | 86 testes no aparelho simulado, todos passaram; 14 só valem no computador. Três testes liam a tela antes de a lista chegar e foram corrigidos; o último foi repetido sozinho |
| Contraste (axe-core), claro e escuro | 0 falhas nas telas medidas |
| Lint do banco e SQL de produção | Sem erro nem aviso |

## 5. Critérios de aceitação

| # | Critério | Situação |
|---|---|---|
| 1 | Até 170 cliques e 20 minutos para 120 alunos | **Cliques: medidos numa planilha pequena.** Um por aluno, para marcar a faixa, e no máximo 12 fixos com 6 alunos. Para 120, pela conta, cerca de 150. **O tempo não foi medido**: pede uma pessoa com cronômetro |
| 2 | A chamada e "Gerar mensalidades" batem com a planilha | Atendido: o teste confere as matrículas por turma, a quantidade de mensalidades e a soma |
| 3 | Reenviar não duplica | Atendido (pgTAP 61, grupo G, e teste de tela) |
| 4 | Falha no meio não grava nada | Atendido (pgTAP 61, I2 e I10) |
| 5 | Nada de outra academia, nem do mesmo dono | Atendido (pgTAP 59 e 61) |
| 6 | Administrador não grava plano | Atendido (pgTAP 61, F1, e teste de tela) |
| 7 | A lista de faixas não confirma o próprio registro, um filho, quem precisa de justificativa nem linha sem data; quem não aprova não abre | Atendido (pgTAP 60 e teste de tela) |
| 8 | 1.000 linhas em menos de 5 segundos | **Atendido na mediana** (2 a 3 s), com ressalva: uma gravação isolada levou 12 s, sem causa achada e sem repetir. Medido de novo em 28/12/2026, com a estatística velha: no máximo 3,5 s em 20 gravações de 1.000 linhas no teste de desempenho e 2,5 s pela API. Medir na nuvem, onde o corte é de 8 s |
| 9 | Verificação completa | Ver a seção 4 |

## 6. O que ficou de fora

- **Lote na página da turma, no Financeiro ou na lista de alunos.** Fica para depois do piloto, se o uso mostrar a falta.
- **Criar turma ou plano pela planilha.** A turma precisa de horário e professor; o plano, de um valor conferido.
- **Descontos e bolsas** continuam na ficha do aluno. A etapa avisa quando o valor da planilha não bate com o do plano.
- **Arquivo do Excel (.xlsx).** Continua só CSV (D-S10-1).
- **Desfazer uma importação inteira.** Continua sendo a pergunta P2 da revisão. Até lá: importar três alunos primeiro, conferir as fichas e só então mandar a planilha toda.
- **As datas da planilha não saem na exportação do dono.** Depois que o mestre confirma a faixa, elas viram o registro da graduação, que a exportação já leva.

## 7. Riscos

- **Planilha muito grande na nuvem.** Mil linhas ficam perto do limite se o servidor estiver lento; se passar, a tela diz que nada foi gravado e pede para dividir. O piloto tem cerca de 100 a 200 alunos. Medir no dia da subida; se passar do corte, nada é gravado, e dá para mandar em partes.
- **Coluna ligada ao lugar errado.** A prévia mostra turma e plano de cada aluno, mas não existe desfazer. Por isso o roteiro manda importar três alunos primeiro.
- **Desconto.** A importação liga o preço cheio do plano. Os próximos passos listam quem tem valor diferente, e o desconto precisa entrar antes de gerar as mensalidades.
- **"Conferir faixas" pode abrir vazia** se todos os alunos completados estiverem inativos. O texto avisa.

## 8. Próximos passos

1. Fundador: conferir as decisões D-10d-1 a D-10d-9.
2. Fundador: pedir ao mestre **só a linha de títulos** da planilha e a lista das turmas e dos planos, sem nenhum dado de aluno. Com isso, o app já sai reconhecendo os nomes que ele usa.
3. No dia, a ordem é: dados da academia e regra de graduação; cadastro de professor do mestre, com a faixa; turmas; planos; importar a planilha; conferir faixas; gerar mensalidades; convidar a equipe (`docs/PILOT_TRAINING.md`).
