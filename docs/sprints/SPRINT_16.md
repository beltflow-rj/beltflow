# Sprint 16 — Do cadastro ao portal

> Aprovada pelo fundador em 24/12/2026 com as cinco recomendações ("Aprovo com todas"). Plano em `docs/sprints/SPRINT_16_PLAN.md`, contrato em `docs/sprints/sprint-16/CONTRACT.md`. **Sem migration e sem dependência nova.** As decisões G1 a G11, tomadas na construção, esperam a confirmação dele (`docs/DECISIONS.md`).

## O que entrou
- **Chamada sem sinal.** O professor continua marcando sem internet. Quando a tela volta a falar com o banco, o que ficou parado sai sozinho. **Trava:** só sai sozinha a marcação de um aluno que ninguém mudou nesse meio tempo; nos outros, vale o que está no sistema, e a linha pergunta. "Fechar chamada" salva antes o que falta.
- **Um erro antigo corrigido:** ao recarregar a página, a marcação guardada podia passar por cima do que outra pessoa marcou depois.
- **Planilha com e-mail repetido.** A prévia diz quem fica e quem não entra, com o número das linhas, e como corrigir. Vale para dois responsáveis de famílias diferentes e para dois adultos, também contra quem já está cadastrado e contra a equipe. O telefone com ramal é recusado com o motivo, e o responsável de quem tem 18 anos ou mais não some em silêncio. **Com aviso** mostra só as linhas que pedem uma olhada.
- **Planilha com uma coluna só de e-mail,** a forma mais comum: a prévia pergunta se o e-mail das crianças é do responsável. Sem isso, ele ficava na ficha da criança, e ninguém da família poderia ser convidado.
- **Convidar para o portal**, em Alunos: um cartão por pessoa, por turma, em **Falta conferir**, **Falta convidar** e **Precisa de acerto**. Primeiro confere o vínculo, depois cria o convite, e o WhatsApp abre com o texto pronto. Conferiu a pessoa errada? Dá para desfazer. A Visão geral avisa quando alguém entrou e espera a conferência.
- **Papéis do piloto:** guias do mestre e do professor, roteiro do cadastro, treinamento, calendário, planilha fictícia nova e o inventário de dados com os anexos 2 e 3 do advogado.

## Regras
- Nada é enviado sozinho a ninguém. O WhatsApp abre com o texto, e a pessoa manda.
- Chamada fechada nunca muda sozinha. Recusa do banco, "Desfazer" e "Remover avulso" também não saem sozinhos.
- Ninguém vê uma criança sem alguém da academia ter respondido "Sim, conferi" por aquele vínculo. Com parentescos diferentes, ou sem nenhum sobrenome em comum, a pergunta é uma por criança.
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
