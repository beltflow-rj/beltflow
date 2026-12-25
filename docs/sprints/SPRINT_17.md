# Sprint 17 — Da matrícula ao pagamento

> Aprovada pelo fundador em 25/12/2026 com as cinco recomendações ("Aprovo com todas"). Plano em `docs/sprints/SPRINT_17_PLAN.md`, contrato em `docs/sprints/sprint-17/CONTRACT.md`. **Sem migration e sem dependência nova.** As decisões P1 a P8, tomadas na construção, esperam a confirmação dele (`docs/DECISIONS.md`).

## O que entrou
- **Aluno novo num formulário só.** Responsável, turma e plano vão no mesmo envio, e cada bloco só abre quando serve. A criança com responsável legal já entra Ativa. Matricular uma criança com mãe, turma e plano caiu de **26 para 18 toques**, medidos no navegador.
- **A situação não vem marcada.** A pessoa diz se o aluno **Já se matriculou** ou **Veio experimentar**. Antes, todo cadastro à mão nascia Experimental, treinava e não era cobrado.
- **A ficha diz o que entrou e o que falta,** no dia do cadastro. Depois, o aluno Ativo sem turma ou sem plano continua com o aviso até alguém resolver. Quem ficou Experimental tem um aviso com os passos para ativar, conforme o papel de quem lê.
- **Virou aluno** ganhou a mesma pergunta, a turma e o plano.
- **Experimentais sem plano,** em Gerar mensalidades: nome, há quantos dias entraram e o link da ficha.
- **Registrar vários pagamentos,** no Financeiro: um dia do extrato por vez, com a busca pelo aluno ou pelo responsável, uma frase com os nomes, os responsáveis e o total antes de gravar, e o motivo de quem ficou de fora. As marcas não se perdem ao sair da tela, e ela avisa quando o aluno já tem pagamento naquele dia. Na lista do mês, a paga diz em que dia foi.
- **Papéis:** guias do mestre e do financeiro, folha da conversa com o mestre (como os alunos pagam), treinamento e roteiro de testes.

## Regras
- Criança nunca fica Ativa sem responsável legal, e a marca vem vazia: quem afirma é a pessoa.
- São gravações em sequência. A parte que falha não segura as outras, e a ficha diz o que não entrou.
- O mesmo cadastro reenviado em até 30 minutos abre a ficha que já existe. Ele preenche o que está vazio e nunca troca o que já está lá.
- Sem resposta do servidor, só o mesmo envio pode ser repetido, no cadastro e nos pagamentos. O que já entrou não entra em dobro.
- O professor não vê responsável nem dinheiro, nem se há plano. O administrador vê, e não muda, o que é dinheiro.
- Pagamentos: até 50 por vez, sem "Marcar todos", com a data vazia, e só o valor que falta de cada mensalidade.

## Como foi feito
Duas partes ao mesmo tempo, cada uma com construtor, revisor e corretor diferentes. **Nenhum achado grave:** foram 10 pontos, 3 médios e 7 leves, corrigidos. Os que mais importam:
- **Pagamentos:** com a resposta perdida, a pessoa podia desmarcar um aluno cujo pagamento já tinha entrado, e a tela não dizia. E dizia "não deu para confirmar" de quem já estava pago.
- **Cadastro:** refazer o cadastro para trocar o desconto ou pôr o responsável certo não mudava nada, e ninguém avisava.

**O uso, por agentes.** Com as duas partes juntas, um agente viveu o dia do mestre e do professor, e outro, o do financeiro, com um extrato inventado de 25 Pix. Nenhum cadastro se perdeu e nenhum valor saiu errado: os 23 Pix que a tela aceita viraram 26 mensalidades, com o total igual na tela e no banco. Mostraram onde a pessoa erra sem perceber, e 20 pontos foram corrigidos. Os que mais importam:
- **Quem experimentou e depois se matriculou** ficava Ativo sem turma ou sem plano, e a ficha se calava.
- **O mesmo Pix duas vezes,** quando o aluno devia dois meses.
- **Nome corrigido,** "Teo" e "Theo", criava outra ficha da mesma criança.
- **Sair da tela** apagava as marcas do extrato e o cadastro preenchido.

## Verificação
| O quê | Resultado |
|---|---|
| Cinquenta pagamentos de uma vez | cerca de 0,4 segundo no banco local |
| Duas pessoas registrando as mesmas 20 mensalidades | 20 pagamentos, nenhum em dobro |
| Banco travado no meio de um envio | o envio repetido completou os que faltavam, sem repetir |
| Regras quebradas de propósito | as da construção e as da correção, todas pegas por algum teste |

## Limites
- **Nada foi provado em aparelho de verdade,** com leitor de tela real nem na nuvem.
- **Dois aparelhos cadastrando o mesmo aluno no mesmo segundo** criam duas fichas, como antes. Fechar pede mudar o banco.
- **"Novas matrículas"** conta a criança cadastrada à mão no dia em que ela ficou Ativa, e não na data da matrícula.
- **Dois colegas confirmando no mesmo segundo** o mesmo Pix em dois meses do mesmo aluno: entram os dois. Com alguns segundos de diferença, a tela avisa.
- **Data errada em vários pagamentos** se corrige estornando um por um.
- **Conta de outra pessoa da mesma academia no aparelho:** o pagamento entra em nome dela, no de um e no de vários. Está na fila.
