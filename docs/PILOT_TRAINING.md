# Roteiro de treinamento do piloto

Para o fundador usar no primeiro dia com a academia do piloto. Cada bloco cabe em 10 a 20 minutos. Use a academia real só depois da autorização de dados (`docs/PILOT.md`); para ensaiar, use a Academia Demo do ambiente de teste.

**Quem digita:** no piloto, a BeltFlow faz o cadastro inicial no lugar do mestre. O passo a passo, a divisão das tarefas e a mensagem para ele estão em `docs/ASSISTED_SETUP.md`. Os blocos abaixo continuam valendo para ensinar o dia a dia.

**Para imprimir** (`docs/guides/`): um guia de duas páginas para o mestre, um para os professores e um para o financeiro, uma página para alunos e responsáveis, e a folha para preencher na conversa com o mestre.

## Antes do dia
- Entrevista com o mestre feita (`docs/PILOT.md`) e os números de hoje anotados: frequência, inadimplência, retenção, matrículas e tempo administrativo.
- Academia criada pela plataforma, colocada em piloto (Plataforma → Assinaturas → a academia → **"Colocar em piloto"**), e o convite do dono **aceito**. Ela só nasce com o termo assinado (`docs/PILOT_CALENDAR.md`, 11/01). O link vale 7 dias e aparece uma vez só. Perdeu, venceu ou o e-mail saiu errado: "Gerar novo convite", na Plataforma.
- Com o mestre, por escrito: as turmas com dia e horário, os planos com preço e dia de vencimento, e quem dá aula.
- A planilha de alunos em mãos, salva em CSV. Se as colunas forem diferentes do modelo, a importação pede para ligar cada uma ao campo certo. **Turma, Plano, Vencimento, Na faixa desde e Último grau em** poupam a maior parte do trabalho do primeiro dia: vale completar essas colunas antes. A **Data de matrícula** também: sem ela a ficha fica com a data da importação.
- **Aparelhos:** celular ou computador com o navegador atualizado. No iPhone, iOS 16.4 ou mais novo (do iPhone 8 em diante). Pergunte antes qual celular o mestre e os professores usam no tatame: em iPhone mais antigo que isso o app pode abrir quebrado.
- Termo do piloto assinado (rascunho em `docs/legal/PILOT_TERMS_DRAFT.md`). Não prometer resultado garantido.
- **Termo da equipe em papel**, com o texto do advogado: cada professor e quem cuida do financeiro assina antes de receber o convite. O app ainda não mostra termo a eles.

## 1. Mestre (dono)
A ordem importa: cada passo usa o anterior.
1. **Configurações:** telefone, cidade, UF e fuso da academia. A regra de graduação fica em **Graduações → Critérios**: Infantil e Adulto se salvam separados.
2. **Professores:** a ficha dele, com faixa e grau, e o nome dele em "Acesso ao painel". Sem essa ligação ele não aprova graduação. Confira com ele a grafia do nome **antes da primeira aprovação**: é o que sai impresso na assinatura dos certificados. Se passar errado, o dono corrige a ficha, e os já emitidos passam a sair certos (o que já foi impresso ou baixado, não).
3. **Turmas** e horários. Quem está na turma leva falta em toda aula dela: se os alunos se dividem por dia ou horário, uma turma para cada grupo. Escolha o **Público** de cada uma; com idade mínima ou máxima, turma de "Todas as idades" mostra só a idade.
4. **Financeiro → Planos.**
5. **Alunos → Importar planilha:**
   - **três alunos primeiro.** Abra as três fichas com ele e confira telefone, turma, plano e faixa. Só então mande a planilha inteira: os três que já entraram são pulados;
   - confirmar a ciência dos dados;
   - responder qual turma e qual plano do BeltFlow vale para cada nome da planilha, e a partir de quando cobrar (o normal é "a partir do mês que vem");
   - ler a prévia com ele: quem entra, quem já existe, quem tem erro e as colunas que o BeltFlow não usou. O botão **Ver as linhas com aviso** mostra só as que pedem uma olhada. **E-mail repetido:** de dois responsáveis fica um só, com os filhos dos dois; dois adultos entram, mas só um usa o portal com aquele e-mail. Se não for a mesma pessoa, corrijam a planilha antes de importar. **Uma coluna só de e-mail:** a tela pergunta se o das crianças é do responsável; só ele sabe responder;
   - em Próximos passos, ver quem tem valor diferente do preço do plano e quem a planilha diz que não paga. Desconto ou bolsa: **antes de gerar as mensalidades**, "Anular ligação" na ficha e "Ligar a um plano" em seguida: o plano, a data de início e o **vencimento** já vêm preenchidos. Escolha o desconto e confira os três;
   - aluno que já vem trancado na planilha entra como **Afastado**, na turma e sem plano: por isso não é cobrado. Quando voltar, mude o status para **Ativo** na ficha e só depois envie a planilha de novo. Quem trancar **depois da importação** continua com o plano e é cobrado inteiro: a ficha avisa e diz como parar a cobrança;
   - coluna "Último grau" com datas: ligue à mão, em **Ligar as colunas**, no campo "Último grau em";
   - menor sem responsável legal entra inativo. Na ficha, vincule o responsável, com a caixa **É responsável legal** marcada (com mãe e pai, já vem). Depois mude o status para **Ativo** na ficha: não muda sozinho. Depois envie a mesma planilha de novo: o BeltFlow liga a turma e o plano que faltavam. No segundo filho, repita o e-mail da mãe ou do pai: o BeltFlow usa a mesma ficha. Com a caixa do e-mail marcada, basta ele estar na linha de um dos filhos, com o nome e o telefone do responsável iguais nas duas.
6. **Graduações → Conferir faixas:** o mestre marca aluno por aluno, com a data (sem o dia exato, o primeiro do mês), toca em "Confirmar marcados", lê a frase e confirma. É a assinatura dele, e o sistema nunca aprova sozinho. A faixa do próprio filho ele não confirma: é outro professor com "Aprova graduações", depois do passo 8.
7. **Financeiro → Mensalidades:** gerar as do mês, quando for a hora de cobrar. Antes de confirmar, leia com ele o total, os **Afastados que serão cobrados** e os **Ativos sem plano**. Esta última lista já serve logo depois da importação, para ver se a planilha ligou o plano de todos. Quem treina de graça também ganha um plano, com o desconto "Bolsa": assim sai da lista.
8. **Equipe:** convidar professores e o financeiro, explicando o que cada papel vê. Depois que a pessoa aceitar, ligue a ficha de professor ao acesso dela e, em quem aprova, ligue **"Aprova graduações"**. **Professor não vê dinheiro**, a menos que o dono ligue **"Registra pagamentos"** nele. Pergunte ao mestre quem recebe no tatame e leia com ele a frase da tela: o que esse professor passa a ver e o que não vê.
9. **Configurações → Exportar dados:** os dados são da academia, e ele baixa quando quiser. A tela diz o que vai no arquivo e o que não vai.
10. **Fale com a BeltFlow:** onde mandar sugestão e problema, e o aviso para não escrever dados de alunos.
11. **Aluno novo:** em **Alunos → Novo aluno**, cadastrem juntos o primeiro aluno que chegar, com responsável, turma e plano, num envio só. Mostre a diferença entre **Já se matriculou** e **Veio experimentar**, e o cartão da ficha que diz o que falta. É assim que entra todo aluno depois que a BeltFlow sai.
12. **Interessados:** ao matricular um interessado, passe antes para a ficha do aluno o que importa das observações. Elas saem na matrícula, e ninguém recupera depois.
13. **Pedido para ver ou apagar dados:** os termos do portal mandam o aluno e o responsável falarem com a academia. O dono confere pessoalmente quem é e manda o pedido por escrito à BeltFlow, só com o número da matrícula, o dia e quem pediu (`docs/OPERATIONS.md`, seção 8).
    - **Ver:** a BeltFlow devolve uma lista, com uma mensagem que diz como abrir e o que tirar. É a academia que confere antes de entregar, porque a lista pode trazer dado de outra pessoa. O prazo é de 15 dias desde o pedido (o advogado ainda confirma): mande no mesmo dia.
    - **Apagar:** no app, o dono só consegue arquivar.

14. **Os dias da academia:**
    - **Feriado e recesso:** em **Frequência → Dias sem aula**, registrem juntos o próximo, de um dia a outro, para a academia toda ou algumas turmas. A tela diz quantas aulas saem antes de gravar. O motivo é só da equipe. Depois, ela oferece o recado do Mural já escrito.
    - **Aluno que avisou:** na ficha, **Ausência combinada**, ou no próprio aviso "Sem treinar", em **Mais → Avisou quando volta**. Segura o aviso até a volta. Não muda a situação, as faltas nem a cobrança, e não é lugar para motivo de saúde.
    - **Aula experimental:** em Interessados, escolham a turma ao agendar. É por ela que o professor vê "Experimental hoje", com o nome e a idade.

O cartão **Primeiros passos**, na Visão geral, acompanha essa lista. O passo da equipe só fica feito quando alguém aceita o convite. O link do convite aparece uma vez, e não vai por e-mail sozinho: copie e envie. Perdeu o link? Equipe → Convites pendentes → Revogar, e crie outro.

## 2. Professor
1. Entrar pelo convite. O e-mail de confirmação pode ser aberto em qualquer aparelho e pede um toque no botão "Confirmar e-mail". Se o link vencer (1 hora), usar "Esqueci minha senha": chega outro link, que confirma o e-mail e pede uma senha nova. No fim, "Voltar ao convite" leva de volta ao aceite; se ele não aparecer, é só abrir o link do convite de novo.
2. **Chamada pelo celular:** aulas do dia, marcar presença com um toque e aula extra. **Sem internet:** continue marcando e deixe a chamada aberta na tela. O que faltou sai sozinho quando ela voltar. Se outra pessoa mudou o mesmo aluno nesse meio tempo, vale o que está no sistema, e a tela pergunta. Ensaiem uma vez com o celular em modo avião.
3. **Fechar a chamada no fim da aula.** Só aula com a chamada fechada conta na frequência, e quem ficou sem marcação recebe falta. Marcou na turma errada: "Desfazer marcações". Cancelou por engano: "Reabrir aula" (o professor, até 72 horas depois da aula). Esqueceu de abrir: **Aulas sem chamada**, em Frequência, mostra as dos últimos 7 dias, para fazer agora ou dizer que não houve. A Visão geral do dono avisa das duas.
4. Ficha do aluno: turmas, frequência e **Ausência combinada**, para quem avisou que volta em tal dia. Na chamada, ela aparece ao lado do nome e não marca nada sozinha.
5. **Experimental hoje**, no alto da chamada: o nome e a idade de quem vem conhecer. O contato fica com o mestre.
6. **Só quem o mestre liberou, Receber:** buscar o aluno ou o responsável (o começo do nome ou do sobrenome), conferir o mês e o valor, escolher a forma e registrar. Façam um de verdade juntos, com **Recibo**. Combinem o acerto: no fim do dia ele abre **Recebi hoje**, e o dono confere em **Financeiro → Caixa**, em "Quem registrou". Errou: ele não estorna, pede ao dono ou ao financeiro. Se a internet cair no meio: **Repetir o envio**, que não entra em dobro.
7. Fale com a BeltFlow.

## 3. Financeiro
1. Mensalidades: planos, gerar as do mês (antes de confirmar, o total, os **Afastados que serão cobrados**, os **Ativos sem plano** e os **Experimentais sem plano**, que talvez já tenham se matriculado; depois, **Falta cancelar a mensalidade**, se aparecer), registrar pagamento, **Registrar vários pagamentos** com o extrato na mão, pendências.
2. Plano ligado errado: "Anular ligação", enquanto não houver mensalidade valendo. Mensalidade errada: cancelar e gerar de novo.
3. O que o financeiro não vê (detalhe da chamada, observações), e por quê.

## 4. Aluno e responsável (portal)
1. **Alunos → Convidar para o portal**, turma por turma. A tela separa **Falta conferir**, **Falta convidar** e **Precisa de acerto** (sem e-mail, por exemplo), cria o link e abre o WhatsApp com o texto pronto. O convite não sai sozinho: quem envia é o mestre. São até 30 convites por hora, e cada link vale 30 dias, uma vez só.
2. O que o aluno vê: os recados do Mural e os escritos só para ele, frequência, faixa, certificados, mensalidades, campeonatos e horários.
   - Em feriado ou recesso, "Sem aula de tal a tal dia" e o próximo treino de verdade. Junto da mensalidade em aberto, o telefone da academia, se ele estiver em **Configurações**: confira que é o número em que as famílias devem ligar.
3. **Responsável: conferir primeiro.** Na porta do treino, o mestre pergunta quem é responsável por quem e confere na mesma tela. Tocou na pessoa errada? **Conferiu por engano? Desfazer**, no próprio cartão. Quem é conferido antes do convite entra e já vê o filho. Quem entrou sem conferência não vê nada, e a Visão geral avisa o mestre.
4. **Avisos no celular:** no aplicativo instalado, a pessoa toca em **Ligar os avisos** no Início. Saem sozinhos, das 9h às 20h: mensalidade perto de vencer, dia sem aula, graduação e recados. Na tela bloqueada, nunca nome, valor nem o texto. Ela escolhe quais quer em **Avisos no celular**, no fim da página. **O WhatsApp continua com um toque de alguém.**
   - Com o mestre: **Configurações → Avisos no celular**. Mostre o que cada um diz e a lista de quem ainda não recebe. **Mensalidade em atraso** vem desligado: só ligar com a baixa em dia.
   - Quem dá baixa liga o dele na Visão geral, e o aviso abre **Quem atrasou**, com a mensagem pronta. O professor liberado vê essa lista inteira: diga isso ao mestre antes de ele liberar.
   - **Recado para o aluno,** na ficha: mostre **Quem vai ler** e a diferença para **Observações da equipe**, que o aluno nunca vê.
5. O e-mail que confirma a conta é do BeltFlow e tem limite: no plano gratuito do Resend, 100 por dia. Mais um motivo para convidar por turma.

## Acompanhamento
- Conversa semanal com o mestre, com a tela **Sua semana** aberta (Visão geral → **Ver a semana**): aulas dadas, presença, quem faltou a todas, quanto entrou e o que ficou pendente, com a semana anterior ao lado. Ler as mensagens em **Plataforma → Mensagens** antes de cada conversa.
- Na primeira semana, conferir com ele os avisos "Sem treinar" (depois de **Sim, mandei**, o aviso sai da lista e volta em 3 dias se nada mudar): os prazos (7 e 15 dias) se ajustam em Ações → Prazos e mensagens. O aviso só abre para quem perdeu aula, e a aula só conta quando alguém abre a chamada dela.
- Bugs que impedem o uso vêm antes de qualquer recurso novo.
- Comparar os números com os de antes no fim do piloto, sem atribuir à BeltFlow o que ela não causou.
