# Ensaio do app inteiro (24/12/2026)

> O fundador saiu para treinar e pediu para seguir sem pedir permissão. Antes de ele testar a plataforma, sete agentes usaram o app local como gente de verdade, cada um numa academia fictícia criada do zero, e dois conferentes repetiram cada problema relatado.

## O que foi ensaiado
Primeiro dia (convite, turmas, planos, planilha, desfazer), professor no celular (sem internet, dois aparelhos), financeiro (com as contas refeitas à mão), graduação e certificados, portal do aluno e do responsável, site com interessados, ações, resultados, campeonatos e exportação, e o "dia ruim" (220 alunos, planilha bagunçada, clique duplo, sessão encerrada, 320 px).

**Bateram:** previsto, recebido, vencido e inadimplência; frequência; os 10 alunos da planilha; isolamento entre academias. **Nenhum problema grave.** 40 reais: 17 médios e 23 baixos.

## O que mudou
| Onde | Agora |
|---|---|
| Convite | Conta sem nome escreve o nome no aceite (equipe e portal). Quem já entrou sem nome vê o aviso na Visão geral |
| Sessão encerrada no meio de um envio | O login diz que nada foi salvo e volta à página do formulário. O que foi digitado não é guardado: são dados pessoais |
| Ações | Pagou, cancelou, estornou ou gerou mensalidade: os avisos se atualizam na próxima página, e não em até 10 minutos. O dia do cadastro não conta mais como volta aos treinos |
| Chamada em dois aparelhos | A tela confere o banco ao voltar para a aba, a cada 45 s e no toque repetido, sem apagar marcação pendente |
| Graduações | Aprovar volta para a seção Graduação, com a confirmação. Verde e preta com todos os graus, antes dos 16, aparece em "Sem passo à frente", com o ano da passagem |
| Certificado | O aviso de cancelado não fica embaixo do certificado novo; a miniatura do Minimalista é centralizada, como o PDF |
| Dinheiro | Erro de valor diz o que está errado; o destaque diz "deste mês"; parcial mostra quanto falta no portal |
| Portal | O responsável não é cumprimentado com o nome do filho; "Voltar ao portal" funciona para quem perdeu o acesso |
| Telefone | O zero antes do DDD sai sozinho; o 55 entra sozinho no WhatsApp do site, e número com "+" fica como foi escrito |
| Interessados | A aula experimental mostra os dias da turma e avisa, sem bloquear, quando não há aula naquele dia |
| Textos e acabamento | Planilha vazia, observação longa, atleta interessado, LEIAME da exportação, 320 px, menu "Minha conta" e outros |

## Banco
`20270101001800_rehearsal_fixes.sql`, não destrutiva: dois gatilhos em `invoices` e três funções recriadas com a mesma assinatura (`docs/DATABASE.md`). pgTAP inteiro: 4.751 asserções, 0 falhas; 16 sabotagens novas, 1.154 no total; 287 mutações, nenhuma escapou; concorrência com conexões de verdade.

## Revisão
Quatro revisores independentes e um conferente: nenhum achado alto nem médio; 5 baixos confirmados e corrigidos (o nome ia para a conta errada num convite recusado; o toque repetido na chamada; o texto do Início na academia suspensa; WhatsApp de outro país; resultado de atleta interessado).

## Ficou de fora
- **Para o fundador decidir:** evento da própria academia sem link (hoje a dica sugere o Instagram).
- Total vencido de outros meses dentro do Financeiro: Ações já junta todos.
- Mostrar o e-mail de quem está sem nome na Equipe: pede uma função nova no banco.
- Duas telas abertas na mesma chamada podem ficar até 45 s diferentes.
- Não provado em aparelhos de verdade.
