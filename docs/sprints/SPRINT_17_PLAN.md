# Sprint 17 — Da matrícula ao pagamento (plano)

> 25/12/2026. **Aprovada pelo fundador em 25/12/2026 com as cinco recomendações** ("Aprovo com todas"). Estudado por três agentes, escolhido por um quarto e conferido no código por um quinto (`docs/sprints/sprint-17/STUDY.md`). Duas partes: aluno novo num formulário só (17a) e vários pagamentos de uma vez (17b). **Não muda o banco nem a nuvem.** Começa quando a Sprint 16 entrar e fica pronta antes de 05/02, para subir junto.

## Por que agora
Em 12/02 a BeltFlow termina o cadastro e sai. Dali em diante, aluno novo é com a academia, e em março ela registra os primeiros pagamentos. Duas cenas, com nomes inventados:

- **16/02, a mãe do Theo, de 9 anos, matricula o filho.** São cinco formulários: aluno, responsável, status, turma e plano. O primeiro só aceita criança como Experimental. Enquanto falta a mãe, a ficha pede para mudar para Ativo; vinculada a mãe, o aviso some. O mestre põe o Theo na turma e vai dar aula.
- **10/03, vence a mensalidade.** O financeiro abre o extrato do banco. Cada Pix de outro dia são quatro passos: achar o nome, abrir, trocar a data e confirmar. Um aluno por vez, todo mês.

**O que passa em branco hoje:** o Theo treina, e o BeltFlow não cobra. A conferência antes de gerar as mensalidades só olha quem está Ativo, e em 15/03 ele também não conta em "Novas matrículas". A Sprint 15 deixou os experimentais de fora de propósito, mas sem pesar que o cadastro à mão já vem marcado como Experimental, também para adulto, e que nenhum guia ensina esse caminho.

*Onde conferi: `src/components/students/student-form.tsx` (linhas 126, 132 e 166), `src/lib/data/finance.ts` (274 e 840), `src/lib/students/domain.ts` (127) e `src/components/finance/invoices/invoice-actions.tsx` (78). O mais parecido que existe não resolve: a planilha grava tudo junto, mas pede montar um arquivo, e "Virou aluno" não traz turma nem plano.*

## O que entra
**17a. Aluno novo num formulário só**
1. **Novo aluno** ganha três blocos, que só abrem quando servem:
   - **Responsável**, para menor: um novo ou um já cadastrado (a mãe do irmão). A marca "responsável legal" vem vazia, como na ficha: quem afirma é a pessoa.
   - **Turma**, uma ou mais.
   - **Plano**, com desconto ou bolsa, vencimento e início, como na ficha. Só o dono vê, porque só ele pode cadastrar aluno e também mexer em dinheiro. Quem veio experimentar não tem esse bloco: aluno com plano é cobrado.
2. **A situação deixa de vir marcada.** A pessoa escolhe "Já se matriculou" ou "Veio experimentar". Com o responsável legal junto, a criança matriculada já entra Ativa. **Virou aluno**, que já tem o bloco do responsável, ganha a mesma escolha, Turma e Plano.
3. **A ficha abre dizendo o que entrou e só o que falta,** inclusive a mensalidade do mês, que continua saindo em Gerar mensalidades.
4. **Quem ficou Experimental aparece.** A ficha dele, criança ou adulto, diz como ativar quando se matricular, também depois de vincular o responsável. E Gerar mensalidades mostra os **Experimentais sem plano**: nome, link e há quantos dias entraram.

**17b. Vários pagamentos de uma vez**

5. **Financeiro → Registrar vários pagamentos:** as mensalidades que faltam pagar, de todos os meses, cada uma com a sua caixinha. É um dia do extrato por vez: a data e a forma valem para todas as marcadas, e o valor é o que falta de cada uma. Quem pagou outro valor segue um por um. A busca também acha pelo nome do responsável, que é quem paga pela criança.
6. **Antes de gravar, uma frase com os nomes, a quantidade e o total,** para bater com o extrato. Depois, quem entrou e quem ficou de fora, com o motivo.

**Nos papéis:** guias do mestre e do financeiro, treinamento, roteiro de testes e uma pergunta nova na folha da conversa com o mestre: como os alunos pagam. Nenhum dado novo é pedido, ninguém passa a ver o que já não via, e a busca não põe nome no endereço da página: o pacote do advogado não muda.

## Decisões para o fundador
| # | Pergunta | Recomendação | Alternativa |
|---|---|---|---|
| D-S17-1 | Fazer as duas partes? | **Sim, a 17a primeiro:** ela vale a partir de 12/02. A 17b supõe que a academia anota vários pagamentos juntos, do extrato ou da maquininha. Se você sabe que é um por um, na hora, diga, e ela sai | Só a 17a agora, e a 17b depois da conversa com o mestre, até 18/01. Dá tempo: ela só faz falta em 10/03 |
| D-S17-2 | O aluno novo continua vindo marcado como Experimental? | **Não.** Nada vem marcado, e a pessoa escolhe | Vir marcado como Ativo: um toque a menos, e quem só experimentou entra na conta de alunos e de matrículas |
| D-S17-3 | Quais experimentais aparecem na conferência? | **Todos, com há quantos dias entraram.** É só uma lista | Só depois de 14 dias. Aí quem entrou a partir de 16/02 não apareceria na primeira geração, em 01/03 |
| D-S17-4 | Botão "Marcar todos" nos pagamentos? | **Não.** Marcar um por um é conferir com o extrato, como em Conferir faixas | Com o botão: mais rápido, e um toque errado dá baixa em quem não pagou |
| D-S17-5 | Os consertos da subida (fim da página) esperam esta sprint? | **Não, vão já.** São roteiros e testes, e não mudam o app | Fazer tudo junto em janeiro. O dos testes do GitHub não pode passar de 01/02 |

## Critérios de aceitação
**Aluno novo**
- O dono, no celular, cadastra uma criança com mãe, turma e plano num envio só. Ela entra Ativa, ligada à mãe, na turma e com o plano, e aparece na próxima chamada. Em Gerar mensalidades, sai no valor certo, com o desconto, ou não sai, se for bolsa.
- **Um teste conta os toques de hoje e os de depois,** com o mesmo aluno inventado. Se não caírem, a 17a não está pronta.
- Sem escolher a situação, nada é gravado. Em "Veio experimentar", não há Plano. Criança sem responsável legal marcado não entra como matriculada, e a tela diz por quê.
- Escolher a mãe de um irmão que já treina não cria outra ficha dela.
- Se uma parte for recusada no meio, como uma turma que acabou de ser arquivada, ou se a internet cair depois do envio, o aluno fica cadastrado, a ficha diz o que faltou, e tentar de novo não cria outro.
- O administrador não vê Plano. O professor não vê Responsável nem Plano: com criança que já se matriculou, a tela manda cadastrar como experimental, e a ficha diz quem completa.
- Em Virou aluno, a criança entra Ativa, com turma e plano, e o interessado vira aluno uma vez só.
- Turma, plano ou responsável de outra academia: recusado antes de gravar qualquer coisa.
- A ficha do experimental diz como ativar, com ou sem responsável vinculado. Na lista, ele some quando ganha um plano ou sai. O financeiro, que não muda situação, lê a quem avisar.
- "Editar dados" continua igual.

**Vários pagamentos**
- Quem deve dois meses aparece com as duas mensalidades, a mais antiga primeiro.
- Buscar outro nome não desmarca ninguém, e a frase final cita todos os marcados, também os que a busca escondeu.
- A data começa vazia, e a frase final diz a forma e o dia da semana. O total é, no centavo, a soma do que foi gravado, sem quem ficou de fora.
- Se outra pessoa já registrou um deles, inteiro ou em parte, esse não entra em dobro, a tela diz qual ficou de fora, e os outros entram. Toque duplo ou internet que cai no meio também não repetem nada.
- Cinquenta de uma vez terminam em menos de 10 segundos.
- Cada pagamento aparece na ficha com quem registrou, e Estornar continua um por um. Só dono e financeiro abrem a tela.

**Tudo:** nada é cobrado, enviado nem mudado sozinho. Academia suspensa não grava. Testado no computador e no celular, nas três versões visuais, e com duas academias, para provar que uma não alcança a outra.

## Riscos e limites
- **Formulário mais comprido no celular.** Por isso os blocos só abrem quando servem, e os toques são contados.
- **São gravações em sequência, e não uma só.** Se uma falhar, as de antes ficam, e a ficha diz o que falta. "Tudo ou nada" pediria mudar o banco.
- **"Novas matrículas" de criança.** Cadastrada à mão, ela conta no dia em que ficou Ativa no BeltFlow, e não na data da matrícula. Já é assim hoje, e consertar muda o banco. Criança que já treinava e ficou fora da planilha entra pela planilha, numa linha só: aí conta certo.
- **Data errada em vários de uma vez.** O conserto é estornar um por um. Por isso a data começa vazia, e são até 50 por vez.

## Como construir
- Primeiro o contrato, com os textos de tela, o dono de cada arquivo e as provas.
- Dois construtores ao mesmo tempo: um no formulário e na ficha; o outro na lista de experimentais, que mora no Financeiro, e em seguida na 17b. Dois não mexem no mesmo arquivo, e a lista entra com a 17a mesmo se a 17b sair.
- Cada parte é revisada por quem não a escreveu e corrigida por um terceiro. Depois, agentes usam o app como mestre, professor e financeiro. A que ficar pronta primeiro entra primeiro.
- Aproveita o que existe: a gravação de cada passo, o aviso de aluno repetido, o bloco de responsável de "Virou aluno", as caixinhas de Conferir faixas e a proteção contra pagamento em dobro.

## Se apertar, sai nesta ordem
A 17b inteira, porque registrar um por um já funciona e a primeira cobrança é em março; depois, "Virou aluno"; por último, a escolha do responsável já cadastrado, porque repetir o e-mail da mãe já usa a ficha dela. A pergunta da situação e a lista de experimentais ficam: são elas que fecham o buraco.

## Fora
Ler o extrato ou cobrar sozinho (pagamento online é a 09b), pagamento parcial em vários de uma vez, gerar a mensalidade de um aluno só na hora, foto e convite do portal no mesmo formulário, e o aluno se cadastrar sozinho.

## À parte, sem esperar esta sprint
Consertos que não mudam o app, cada um com a sua data:
- **Até 01/02, os testes do GitHub.** Com o repositório privado, os minutos passam a contar. Cada envio com código gasta de 63 a 71, e a entrada no app de teste, mais 18. O plano Pro dá cerca de 3.000 por mês: no máximo umas 35 entregas. Passou disso, ou a conta cobra, ou os testes param e nada mais entra, nem a subida de 05/02. Os testes no navegador, dois terços do gasto, passam a rodar só quando fazem falta; os dois obrigatórios continuam sempre.
- **Até 05/02, a chave de produção.** O arquivo com ela passa a nascer fora da pasta do projeto e a ser apagado no fim do dia da subida.
- **Até 05/02, como publicar uma correção com a academia usando.** O roteiro diz que o banco só acrescenta, e não é assim: 26 vezes uma função que o app usa foi apagada e refeita. Quem está com a tela aberta nessa hora pode ver erro. Faltam o passo a passo e um teste que avise.
- **Até 22/02, quem pede para ver os próprios dados.** Os termos do portal dizem que dá para pedir, e hoje só existe o roteiro para apagar.
- **Em janeiro, com você: ensaiar a cópia da nuvem no banco de teste,** só com dados fictícios. Ela nunca rodou numa nuvem de verdade, e sem ela nenhum dado real entra em 06/02. Em 24/12, outro comando da nuvem parou na sua rede: melhor descobrir antes. Pede o seu login e o seu "pode".