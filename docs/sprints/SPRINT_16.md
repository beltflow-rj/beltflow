# Sprint 16 — Do cadastro ao portal

> Aprovada pelo fundador em 24/12/2026 com as cinco recomendações ("Aprovo com todas"). Plano em `docs/sprints/SPRINT_16_PLAN.md`, contrato em `docs/sprints/sprint-16/CONTRACT.md`. **Sem migration e sem dependência nova.** As decisões G1 a G15, tomadas na construção, esperam a confirmação dele (`docs/DECISIONS.md`).

## O que entrou
- **Chamada sem sinal.** O professor continua marcando sem internet. Quando a tela volta a falar com o banco, o que ficou parado sai sozinho. **Trava:** só sai sozinha a marcação de um aluno que ninguém mudou nesse meio tempo; nos outros, vale o que está no sistema, e a linha pergunta. "Fechar chamada" salva antes o que falta.
- **Um erro antigo corrigido:** ao recarregar a página, a marcação guardada podia passar por cima do que outra pessoa marcou depois.
- **Planilha com e-mail repetido.** A prévia diz quem fica e quem não entra, com o número das linhas, e como corrigir. Vale para dois responsáveis de famílias diferentes e para dois adultos, também contra quem já está cadastrado e contra a equipe. O telefone com ramal é recusado com o motivo, e o responsável de quem tem 18 anos ou mais não some em silêncio. **Com aviso** mostra só as linhas que pedem uma olhada.
- **Planilha com uma coluna só de e-mail,** a forma mais comum: a prévia pergunta se o e-mail das crianças é do responsável. Sem isso, ele ficava na ficha da criança, e ninguém da família poderia ser convidado. A resposta vale para todos os filhos dele, e a linha de quem tem 13 anos ou mais pede para conferir.
- **O resultado da importação mostra o que o banco gravou,** também quando alguém mexe no cadastro com a prévia aberta.
- **Convidar para o portal**, em Alunos: um cartão por pessoa, por turma, em **Falta conferir**, **Falta convidar** e **Precisa de acerto**. Primeiro confere o vínculo, depois cria o convite, e o WhatsApp abre com o texto pronto. Conferiu a pessoa errada? Dá para desfazer. A Visão geral avisa quando alguém entrou e espera a conferência.
- **Formulários com internet lenta:** os campos e o **Cancelar** param enquanto o envio está no ar, nos de dinheiro (também os da plataforma), nos números de antes, na observação do aluno, nas configurações e no convite da equipe. A resposta sempre recebe o foco de quem só espera, e, se ela se perder, a ficha se atualiza quando o formulário fecha. O modelo do certificado pergunta antes de sair com mudança não salva.
- **Hora da turma corrigida depois da chamada:** a Frequência e a Visão geral pediam a chamada de novo, e quem abrisse e fechasse daria falta a quem treinou. Agora dizem que é a mesma aula ou, na dúvida, mandam conferir antes de abrir, também com a aula ainda correndo. Se a turma treinou nas duas horas, a tela leva à aula extra. Vinha da Sprint 15.
- **Papéis do piloto:** guias do mestre e do professor, roteiro do cadastro, treinamento, calendário, planilha fictícia nova e o inventário de dados com os anexos 2 e 3 do advogado.

## Regras
- Nada é enviado sozinho a ninguém. O WhatsApp abre com o texto, e a pessoa manda.
- Chamada fechada nunca muda sozinha. Recusa do banco, "Desfazer" e "Remover avulso" também não saem sozinhos.
- Ninguém vê uma criança sem alguém da academia ter respondido "Sim, conferi" por aquele vínculo. Com parentescos diferentes, ou sem o mesmo sobrenome, a pergunta é uma por criança.
- O convite só aparece depois da conferência, e vale para o e-mail que estava na tela.
- No limite de 30 convites por hora, nenhum convite aberto é derrubado, e a tela diz a hora em que volta.
- Telefone e data de nascimento não vão na lista para o navegador. Só dono e administrador veem a tela.

## Como foi feito
Três partes construídas ao mesmo tempo, cada uma revisada por quem não a escreveu e corrigida por um terceiro. As revisões acharam **30 pontos: 1 grave, 13 médios e 16 leves**, todos corrigidos. Os que mais importam:
- **Chamada (o grave):** depois de "Tentar todas", a tela pulava para o alto da lista, e o toque seguinte marcava outro aluno. Agora nada se mexe enquanto o dedo está na lista.
- **Chamada:** "Tentar todas" trocava, sem perguntar, a falta que outra pessoa tinha marcado antes de fechar; e o guia impresso mandava tocar em "Tentar de novo" também nesse caso.
- **Convite:** "Criar outro link" na academia suspensa derrubava o convite aberto sem criar outro. E um link recém-criado podia sumir da tela sem ninguém ver.
- **Convite:** planilha sem a coluna Parentesco, com o mesmo e-mail em duas famílias: um único "sim" liberava as duas crianças. Agora a pergunta é uma por criança (G4).
- **Planilha:** o telefone com "Cel." antes do número era recusado, e a criança ficava de fora (G3).

## O uso, por agentes
Com as três partes juntas, quatro agentes viveram as cenas do piloto: a BeltFlow cadastrando com uma planilha suja de 121 linhas, o mestre conferindo e convidando na porta do treino, as famílias no celular e um olhar visual nas três versões. Um quinto refez cada achado. Foram **34 pontos reais, nenhum grave: 14 médios e 20 leves**. Os que mais importam:
- **Coluna só de e-mail:** o da mãe ia para a ficha da criança, e ninguém da família poderia ser convidado. Agora a tela pergunta de quem é.
- **Célula com um traço** fazia a linha ser recusada, e os avisos se perdiam no meio de 121 linhas. Agora há **Com aviso**.
- **"BOLSA" na planilha** virava mensalidade cheia, sem ninguém avisar.
- **Conferir a pessoa errada** não tinha volta na tela, e duas famílias com o mesmo e-mail iam numa pergunta só.
- **Celular na conta de outra pessoa:** a mãe abria o convite e não tinha como sair dali para a conta dela.

**A chamada foi usada à parte, com o Wi-Fi ruim,** por um professor simulado e por um revisor: 13 pontos, seis de efeito sério, embora raros. Quase todos eram mais antigos que esta sprint:
- **A lista andava debaixo do dedo:** quando a gravação caía com atraso, os avisos apareciam de uma vez, as linhas desciam, e a falta ia para outro aluno. O mesmo quando alguém matriculava um aluno no meio da chamada. Agora a tela espera a lista parar, e o toque que já vinha a caminho não conta: a tela pede para tocar de novo.
- **Marcar todos presentes** trocava o que o mestre tinha marcado nos últimos 45 segundos. Agora a tela marca na hora, e as marcações só saem depois de uma leitura do banco.
- **A marcação que esperava atrás de um pedido preso** passava por cima do mestre, até com a chamada fechada.
- **Confirmar e fechar** deixava para trás o que estava parado, se a internet voltasse com a pergunta aberta, e quem treinou levava falta.
- **Fechar chamada** podia ficar minutos em "Fechando…". Agora corta aos 20 segundos.

**A última conferência da chamada, com as correções juntas, achou mais 8 pontos, um grave,** quase todos criados pelas próprias correções. O grave: sem sinal nenhum, o primeiro "Confirmar e fechar" não fazia nada na tela, e o segundo fechava sem salvar o que estava parado: quem treinou levava falta. Fechar logo depois de "Marcar todos presentes", com internet lenta, dava falta à turma inteira. A saída foi pôr a leitura do banco dentro da fila de envio, em vez de em cada botão, e não fechar sem resposta do servidor.

**No fecho, três conferências** (Frequência, formulários e segurança) acharam 16 pontos, nenhum grave: 14 corrigidos, cada parte conferida por outro agente, e 2 na fila. Na segurança, nenhum mostrava dado de uma academia a outra: a chamada fechava em nome de outra conta no mesmo aparelho, uma ação se perdia ao trocar de tela, e uma planilha preparada prendia o servidor.

## Verificação
| O quê | Resultado |
|---|---|
| Planilha | 1.347 linhas sorteadas, com e-mails repetidos de todo jeito: o que o banco gravou é igual ao que a prévia disse |
| Convite do portal | duas pessoas conferindo, desfazendo e convidando ao mesmo tempo, em 290 toques sorteados: nenhuma tela contradiz o banco |
| Chamada, no modelo | a regra "nunca troca sozinha o que outra pessoa gravou" em sequências sorteadas de dois aparelhos, quedas, recargas, fechamento e cancelamento; sem a trava, o teste falha |
| Hora da turma corrigida | 39 mil histórias sorteadas, sem aula escondida nem aula feita pedida sem aviso; e 158.400 telas de dias comuns iguais às de antes |
| Regras quebradas de propósito, uma por vez | em cada parte, até os testes pegarem todas |
| No GitHub, a suíte inteira | 6.919 unitários, o banco com todas as sabotagens, 551 cenas no navegador (computador e celular) e 211 no motor do Safari |

## Limites
- **Nada foi provado em aparelho de verdade,** com leitor de tela real, no WhatsApp real nem na nuvem. O roteiro para o fundador é `docs/TEST_SCRIPT.md`.
- **Marcação parada mora na aba do navegador.** Recarregar, ou sair e voltar para a chamada, não a perde. Fechar a aba perde, e o navegador pergunta antes. Em outro aparelho, ela não aparece. Passadas 12 horas do toque, ela não sai mais sozinha, e recarregar a descarta.
- **Duas pessoas marcando o mesmo aluno** no instante entre a leitura do banco e a gravação: vale a que chegar por último. Com internet lenta, esse instante é maior. Fechar de vez pede mudar o banco.
- **Lista que anda na hora do toque:** o toque não marca ninguém, e a tela pede outro. Se ele cair em **Tentar todas** ou num link, vale.
- **Convite aceito no mesmo instante em que alguém desfaz a conferência:** a conta pode ser desligada, e a pessoa precisa de outro link. Raro; fechar de vez pede mudar o banco.
- **Histórico:** a ficha que saiu por "Desfazer importação" aparece como mudança de situação. Dizer melhor pede mudar o banco.
- **Marcação recusada por causa da conta:** de volta à conta certa, ela espera **Tentar de novo**. Quem confirma o fechamento sem isso fecha sem ela; a tela avisa antes e depois.
- **Abrir chamada, Aula extra e "Não houve aula"** ainda valem em nome de quem estiver conectado no aparelho.
- **Formulário sem resposta do servidor:** a pessoa fica presa na tela até o navegador desistir, ou até recarregar. A chamada já corta aos 20 segundos.
- **Na fila** de `docs/sprints/sprint-17/STUDY.md`: "Salvo" longe do botão nos formulários compridos, no celular, e o **Cancelar** que ainda vale durante o envio em Ações, Campeonatos e Interessados.
