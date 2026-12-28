# Decisões para o fundador confirmar

> **Lista de 25/12/2026: o que decidi sem você desde 24/12.** Você pediu para seguir sem perguntar, então cada item já está funcionando assim.
>
> **Como responder:** diga só os números que quer mudar, por exemplo "muda o 7 e o 15". O que você não citar fica confirmado. O código entre parênteses é o nome da decisão em `docs/DECISIONS.md`, onde está o motivo por extenso.

## O que a academia e os alunos veem

| # | Como ficou | Por quê |
|---|---|---|
| 1 | **Quem aceita um convite precisa pôr o nome** (N1) | Sem nome, ninguém sabe quem é quem na equipe, na chamada e nos pagamentos |
| 2 | **Login que vence no meio de um formulário:** a tela avisa, e a pessoa digita de novo (N2) | Guardar dado de aluno no navegador é pior que digitar outra vez |
| 3 | **Aula experimental num dia em que a turma não treina:** avisa e deixa marcar (N3) | Existe aula extra |
| 4 | **Aluno que faz 16 anos:** a lista mostra só o nome e o ano, sem sugerir faixa (N5) | Quem decide graduação é o mestre |
| 5 | **O 55 do Brasil entra sozinho no WhatsApp do site da academia** (N6) | Sem ele, o link abria a conversa com outro número |
| 6 | **Mural:** só dono e administrador escrevem recado; professor e financeiro leem (M1, M2) | O recado fala em nome da academia |
| 7 | **Todo recado tem fim:** 7 dias se ninguém mudar, no máximo 90 (M3) | Mural velho ninguém lê |
| 8 | **O recado só aparece no app:** não manda mensagem e não mostra quem leu (M4, M6) | Mensagem em massa pede autorização das pessoas |
| 9 | **A tela do Mural pede para não escrever nome, dinheiro nem saúde de ninguém** (M5) | Todos os alunos leem |
| 10 | **No portal, o recado vem antes da mensalidade** (M7) | "Sábado não tem treino" não serve se ninguém vir. Custo: a mensalidade pode sair da primeira tela no celular |
| 11 | **Termos do portal em versão provisória nova,** que cita os recados (M8) | A de antes dizia que o portal só mostrava treinos. O advogado revisa |
| 12 | **Recado que acabou e é renovado volta ao alto,** e o histórico do dono mostra o título dele (M9, M10) | Senão ele voltava no fim da lista, onde ninguém vê |
| 13 | **Em Frequência, as aulas de hoje vêm antes das esquecidas** (F1) | Na hora do treino, o professor procura a aula de agora |
| 14 | **Para parar de cobrar quem trancou,** a tela dá o caminho certo para o plano daquele aluno. Se a mensalidade do mês ainda não saiu, ele escolhe pagar o mês ou não (F2) | O mês do último dia é cobrado inteiro |
| 15 | **Se a conta mudar na hora de confirmar as mensalidades,** nada é gerado, e a tela mostra a conta nova (F3) | Quem confirmou R$ 15.600 não pode gerar R$ 15.750 |
| 16 | **"Ainda não vieram" conta também falta antiga** (F4) | Quem voltou e continua sem vir é quem a lista procura |
| 17 | **A aula esquecida continua na lista quando a turma muda de hora** (F5, F6) | Acertar horário é comum nas primeiras semanas, e a aula sumia |
| 18 | **Chamada sem internet:** o que ficou parado sai sozinho quando o sinal volta, também depois de entrar de novo. "Fechar chamada" salva antes o que falta e nunca troca o que outra pessoa marcou (G1, G2) | Quem fecha quer a chamada certa |
| 19 | **Telefone com ramal na planilha é recusado;** com um dígito a mais, entra e pede para conferir (G3) | A regra mais dura deixava criança de fora por causa de "Cel." antes do número |
| 20 | **Antes de convidar, a tela pergunta criança por criança** quando nada prova que são irmãos (G4) | O mesmo e-mail pode ser de duas famílias |
| 21 | **Na tela de convites só aparece quem treina** e o responsável de quem treina (G5) | A tela é para quem está vindo |
| 22 | **Pela ficha do aluno dá para convidar sem conferir antes;** a pessoa entra e não vê nada até a conferência (G6) | Era assim. Só a tela por turma exige conferir primeiro |
| 23 | **O 30º convite da hora fica para quem ainda não tem nenhum** (G7) | Trocar um link derruba o de antes, e a pessoa ficaria sem nenhum |
| 24 | **Planilha com uma coluna só de e-mail:** a tela pergunta se o e-mail das crianças é do responsável (G8) | Criança não tem conta, e quem sabe é o mestre |
| 25 | **E-mail de alguém da equipe na ficha de um aluno:** avisa e deixa (G9) | O mestre que é pai pode estar certo |
| 26 | **A mensagem do convite diz o que a pessoa vai ver** no portal: frequência, graduação e mensalidades (G10) | Quem nunca ouviu falar do BeltFlow podia achar que era golpe |
| 27 | **"Conferiu por engano? Desfazer"**, enquanto a pessoa não entrou (G11) | Um toque errado ligava a criança a quem não devia |
| 36 | **Enquanto a tela salva, os campos e o Cancelar param:** nos formulários de dinheiro, na observação do aluno, nas configurações e no convite da equipe. O modelo do certificado pergunta antes de sair com mudança não salva (G12) | Com internet lenta, o valor corrigido na espera voltava ao antigo sem avisar, e Cancelar parecia desfazer o que já tinha saído |
| 37 | **Sem sinal e com marcação por salvar, a chamada não fecha:** a tela diz que ela continua aberta e pede para confirmar de novo quando o sinal voltar (G13) | Fechar com o sinal indo e voltando dava falta a quem já estava marcado presente |
| 38 | **Cadastro repetido por internet ruim não cria outro aluno:** até 30 minutos depois, o mesmo envio abre a ficha que já existe (P1) | Tentar de novo criava dois |
| 39 | **No cadastro num formulário só, a parte que falha não segura as outras,** e a ficha diz o que faltou (P2) | "Tudo ou nada" pede mudar o banco |
| 40 | **Quatro detalhes da Sprint 17:** a data de entrada na turma já no cadastro; os dias de experimental contam da matrícula; em Virou aluno, o responsável legal continua vindo marcado; vários pagamentos sem campo de referência (P3 a P6) | São os jeitos que o banco e o app já têm |
| 41 | **Com a conta de outra pessoa no aparelho, a chamada não fecha, nem cancela, nem reabre:** a tela mostra Entrar de novo (G14) | Ela fechava com faltas erradas, em nome de quem não a fez |
| 42 | **Planilha com aspas abertas é recusada,** com a linha e a coluna (G15) | Alunos sumiam da prévia sem aviso |
| 43 | **Sem resposta do servidor, só dá para repetir o mesmo envio,** no aluno novo e nos vários pagamentos. E refazer um cadastro não troca o desconto nem o responsável da ficha que já existe: ela diz onde mudar (P7 e P8) | Evita aluno em dobro e pagamento que entrou sem ninguém saber |
| 44 | **Aviso respondido sai da lista por 3 dias** e volta se nada mudar (S1) | Os já respondidos se misturavam aos novos |
| 45 | **Na hora da aula, a chamada fica na frente do aviso** na Visão geral, e o professor vê as turmas dele (S2) | O botão ficava fora da primeira tela |
| 46 | **O convite do portal vale 30 dias,** e não 7. O da equipe continua em 7 (S3) | Venciam todos juntos, antes de a mãe abrir |
| 47 | **A cópia da semana** só apaga com o seu "sim", não roda com o BitLocker desligado e sempre sai da conta (S6 a S8) | Protege os dados dos alunos e nunca deixa você sem uma cópia boa |
| 48 | **Alunos para completar,** na Visão geral: quem está Ativo sem turma ou sem plano (S9) | Aluno treinava sem ser cobrado, ou era cobrado sem estar na chamada |
| 49 | **Sem resposta em 30 segundos, o formulário volta** com o que foi digitado (S4) | A tela ficava presa, e nem o menu funcionava |
| 50 | **A chamada e tudo do Financeiro só na conta que abriu a aba** (S5) | Sairiam no nome de quem não os fez |
| 51 | **O "Salvo" flutua na tela** quando a mensagem está fora da vista, sem rolar a página (S10) | Quem salvava no fim de um formulário comprido não via se deu certo |
| 52 | **Cadastro igual repetido em menos de 30 minutos conta como um só** (S11) | Evita professor, interessado ou recado em dobro |
| 53 | **Com aula hoje, o dia vem antes de Primeiros passos** na Visão geral (S12) | No celular, a lista empurrava a aula para fora da tela |
| 54 | **Marcação recusada pela suspensão da academia fica guardada** na aba por até 12 horas (S13) | Ela se perdia |
| 55 | **Refazer um plano anulado** já traz o plano, a data e o vencimento de antes, por até 7 dias. O desconto se escolhe de novo (Y1 e W18) | A cobrança começava no dia errado, e o vencimento mudava sem aviso |
| 56 | **Mãe, pai e responsável legal** já vêm com a caixa "É responsável legal" marcada, e dá para desmarcar (Y2) | A mãe estava na ficha, e a criança continuava bloqueada |
| 57 | **Nome todo em maiúsculas na planilha** entra só com as iniciais maiúsculas (Y4) | Ele vai para a chamada e para o certificado |
| 58 | **"Mestre" na saudação só para o dono** (Y6) | Professor nem sempre é mestre |
| 59 | **Três detalhes do cadastro:** de quem é o parentesco quando um e-mail serve a dois, idade da turma sem repetição e telefone sem o +55 (Y3, Y5 e Y7) | Confundiam quem lia |
| 60 | **Prontos para avaliação numa linha só,** fora do destaque e do número do menu. Aviso desligado some na hora (W1 e W2) | Eram 56 no primeiro dia, e escondiam os outros |
| 61 | **A chamada esquecida vem antes dos avisos,** e a aula de quem olha, antes das outras (W3, W4 e W19) | O botão do mestre abria a chamada de outro professor |
| 62 | **O aviso de sumiço diz se faltou fazer uma chamada** (W5) | Quem tinha treinado recebeu "sentimos sua falta" |
| 63 | **A busca de Alunos acha pelo responsável,** por nome ou telefone, para toda a equipe (W6) | Quem liga é a mãe |
| 64 | **Para completar inclui o menor sem responsável legal** (W7) | Uma criança treinou sem a academia ter para quem ligar |
| 65 | **Aluno novo com o nascimento e o telefone de outro** gera aviso, e dá para seguir (W8) | O repetido passava com o nome um pouco diferente |
| 66 | **Ao fechar a chamada de outro professor,** a tela pergunta quem deu a aula (W9) | A aula ficava no nome errado |
| 67 | **Certificado de grau continua desligado,** e a tela diz com quem pedir (W10). Pergunte ao mestre se ele dá | Só o de troca de faixa sai hoje |
| 68 | **Quem parou e ainda deve** aparece num cartão do mês. Nada é cancelado sozinho (W11) | A cobrança de quem saiu ficava escondida na ficha |
| 69 | **Trocar um plano que ainda não começou** são dois passos guiados (W12) | A tela sugeria uma data que ela mesma recusava |
| 70 | **Nomes na hora de gerar, total dos filhos no portal e "abra o seu e-mail"** depois de criar a conta (W13 a W15) | Eram as dúvidas da Bete e das famílias |
| 71 | **Criar conta e Esqueci minha senha levam uns 2 segundos** para todos (W16) | O tempo de resposta mostrava quem já tem conta |
| 72 | **Link de e-mail já usado, com outra conta aberta:** a tela diz de quem é a conta, com Continuar e Sair (W17) | A pessoa caía na conta de outra da casa sem perceber |
| 77 | **Estorno sai do total do dia em que o dinheiro entrou,** mesmo feito depois, e a tela diz qual dia mudou (T7) | O caixa de um dia fechado precisa dizer a verdade |
| 78 | **Caixa:** a semana começa na segunda, e quem vê também baixa a planilha, sem ficar anotado (T8 e T9) | São os jeitos mais comuns |
| 79 | **Recibo:** diz quanto falta agora e quem registrou. Quem pediu para não receber mensagens fica sem o WhatsApp, só com Copiar (T10 e T11) | Respeita o pedido do aluno |
| 80 | **Vence em breve:** texto fixo por enquanto, e quem parou e ainda deve também aparece (T12 e T13) | Editar o texto pede mudar o banco |
| 81 | **"Este mês" cobra o mês inteiro,** e a data de início é obrigatória (T14 e T16) | Ninguém é cobrado sem alguém escolher |
| 82 | **Dia sem aula só conta para o aluno se todas as turmas dele pararam,** e chamada já feita vale mais que o registro (Z1 e Z2) | Nada que aconteceu pode sumir |
| 83 | **Registrar um recesso depois fecha os avisos de sumiço que não cabem mais** (Z3) | No ensaio, 15 de 16 "sumidos" tinham perdido uma aula só |
| 84 | **Ausência combinada:** o prazo do aviso conta da volta, e ela acaba sozinha se o aluno treinar antes (Z4) | Quem voltou e sumiu de novo não pode ficar esquecido |
| 85 | **O motivo do dia sem aula é só da equipe.** A família vê só as datas (Z5) | O motivo pode falar de alguém |
| 86 | **Ficha arquivada em até 7 dias do cadastro, sem uso, não conta** como matrícula nem saída (Z6) | É a repetida. Quem saiu de verdade continua contando |
| 87 | **Aula experimental pede a turma,** e o professor vê nome e idade no dia (Z7 e Z8) | Sem a turma, não dá para saber em qual chamada mostrar |
| 88 | **"Sua semana" são os últimos 7 dias,** e as mensagens novas têm texto fixo, que se muda no WhatsApp (Z13, Z16 e Z17) | Serve para a conversa em qualquer dia |
| 89 | **Professor que recebe procura um aluno por vez:** com mais de 10 alunos no mesmo nome, a tela pede o sobrenome, e são até 120 buscas por hora. Quem chega ao limite aparece no seu Histórico (PG4, PG5 e PG20) | Sem isso, ele montaria a lista de quem deve |
| 90 | **O professor não dá baixa na mensalidade dele nem na do filho,** e não troca o e-mail dessas fichas. Quem faz é você ou o financeiro; o e-mail, você ou o administrador (PG6 e PG21) | Trocando o e-mail, ele escapava da regra. Vale também para a faixa e o certificado |
| 91 | **Desligou a permissão, ele deixa de ver também o que já recebeu.** No Caixa, você continua vendo, com o nome dele, mesmo depois que ele sair da equipe (PG8 e PG24) | Você precisa saber com quem acertar |
| 92 | **Quem muda o próprio nome aparece no Histórico,** e o Financeiro mostra o papel junto. Com dois nomes iguais, mostra também o e-mail (PG22 e PG23) | Um professor podia pôr o seu nome e parecer você no Caixa |
| 93 | **O professor escolhe a forma de pagamento e confere tudo na mesma tela,** sem um segundo "Confirmar". Só hoje ou ontem (PG11 e PG12) | Menos toques na troca de turma. Custo: um toque a menos para se arrepender |
| 94 | **O recibo dele não diz quanto falta.** A tela diz a ele, na hora (PG13 e PG25) | Ele avisa quem pagou |
| 95 | **O Caixa separa quanto cada pessoa recebeu,** por forma, e o de hoje avisa o que entrou com data de outro dia (PG7, PG19 e PG27) | É a conta do acerto |
| 96 | **O administrador continua sem registrar pagamento,** e o selo de quem registra aparece para toda a equipe (PG10 e PG16) | Já era assim, e todos sabem a quem se pode pagar |
| 97 | **O aplicativo de cada academia:** no iPhone, um só para aluno e equipe; no Android, dois links, porque um só impediria a segunda academia no mesmo celular. Ele se instala sempre pelo link da academia (A10, A11 e A14) | É o limite do celular, e não uma escolha de gosto |
| 98 | **O dono aprova o nome e o ícone** antes de valer, e o antigo fica até ele aprovar o novo. A BeltFlow pode voltar ao ícone dela sem pedir (A12, A13, A16 e A17) | Trocar depois não muda em todo celular |
| 99 | **Mensalidade atrasada, para o aluno, vem desligada.** Ligada, avisa uma vez, do 3º ao 7º dia. Para quem dá baixa, vem ligada: um aviso por dia, só com atraso novo (A20, A21 e A40) | Dá dois dias para registrar o pagamento antes de cobrar |
| 100 | **Os avisos saem das 9h às 19h30,** e o que não chegou até as 20h é descartado (A22 e A23) | Senão, um celular religado de madrugada apitaria. Custo: quem ficou sem internet só vê no aplicativo |
| 101 | **O professor que você liberou para receber vê, de uma vez, todos os alunos que atrasaram na academia:** nome, mês, quanto falta e WhatsApp. O administrador não recebe esse aviso (A34, A35 e A48) | Foi o seu pedido. Tirar a permissão fecha a lista na hora |
| 102 | **Em Quem atrasou, com mais de um mês em aberto, a mensagem é do app** e lista todos os meses. Abrir o WhatsApp ali não marca contato em Ações (A38 e A39) | O texto da academia só tem lugar para um valor |
| 103 | **Recado para o aluno:** até 500 letras e 5 por dia, com o nome de quem escreveu. Não se edita, só se retira, e o professor retira só o dele (A30 a A32) | A família precisa saber quem falou |
| 104 | **Só lê um recado quem estava na lista na hora do envio.** Quem ganha acesso depois não vê os antigos, nem o aluno que fez 18 anos (A46). A equipe não vê se foi lido (A42) | A lista que aparece antes de enviar tem de valer |
| 105 | **O convite para ligar os avisos só aparece no aplicativo instalado,** diz só o que chegaria, e "Agora não" vale para sempre naquele aparelho (A36, A43 e A49) | Insistir irrita |
| 106 | **Cada pessoa vê os aparelhos dela e desliga qualquer um,** até 5. Sair, trocar a senha ou entrar com outra conta também desliga (A24, A25, A45 e A47) | Serve para celular perdido e para o tablet da academia |
| 107 | **E-mail de reserva:** até 40 por dia, só mensalidade e dia sem aula, para quem não ligou nenhum aparelho, com um botão para parar (A28 e A29). Ele não pede toque nenhum antes: é pergunta para o advogado (A44) | Os 100 gratuitos do dia são também os do cadastro e da senha |
| 108 | **Bastidor:** quem dispara os avisos é o Supabase, a cada 5 minutos, sem biblioteca nova, e o registro some em 60 dias (A15, A26, A27, A33 e A41) | Funciona também no plano gratuito |
| 109 | **O mesmo erro avisa no máximo duas vezes por dia,** e o app inteiro, 20 (VP11, VP12 e VP15). O plano dizia um por hora | Se o banco cair, todas as telas falham juntas, e um por hora acabaria com os e-mails de senha do dia |
| 110 | **Mensagem no Fale com a BeltFlow:** um e-mail por academia e por hora, sem o texto (VP13) | Dez mensagens seguidas não enchem a sua caixa |
| 111 | **Contrato, Stripe e página de vendas só entram no `develop` depois da subida** (VP14) | O `develop` é o que vai ao ar em 08/01 |
| 112 | **A primeira fatura sai 7 dias antes de vencer,** e por isso ainda durante o teste (F1 e F2) | Ela vence no dia seguinte ao fim do teste. O e-mail diz até quando dá para desistir sem pagar |
| 113 | **A rotina não cobra o que vence em menos de 3 dias nem o mês que já passou** (F3, F4 e F11). A Plataforma mostra quem ficou sem fatura, e a equipe decide | Ninguém recebe uma cobrança para amanhã |
| 114 | **Encerrar ou voltar ao piloto durante o teste cancela a fatura sem pagamento** (F10 e F12). Se o dono já pagou, a tela lembra de combinar a devolução | É o que a página promete: "a gente encerra sem cobrar" |
| 115 | **Os R$ 100 não entram em fatura vencida;** pagamento em parte cobre primeiro a mensalidade; cancelar a fatura tira os R$ 100 (F5 a F8) | O dono não vê uma dívida vencida crescer |
| 116 | **O contrato mostra as condições da academia, que ficam gravadas no aceite.** Mudar de plano depois não pede aceite novo. Sem aceitar, o dono só abre a Assinatura, a exportação e a ajuda | Ninguém aceita sem ver o próprio preço |

## Como os dados reais são cuidados

| # | Como ficou | Por quê |
|---|---|---|
| 28 | **A cópia do banco e a chave de produção ficam numa pasta à parte** no seu computador, fora do projeto e do OneDrive. Só você abre a chave, e ela é apagada no fim do dia da subida (K4, K5) | As IAs trabalham na pasta do projeto, e o OneDrive manda tudo para a internet |
| 29 | **A cópia do banco é conferida num banco descartável,** que some sozinho (K1 a K3) | Os dados dos alunos ficavam no banco dos testes até alguém lembrar de apagar |
| 30 | **Quem pede para ver os próprios dados** recebe uma lista tirada por você, a pedido da academia. Não há botão no app (L1) | É raro. O botão pode vir depois |
| 31 | **A lista traz tudo,** com o que é de outra pessoa marcado, e a academia tira antes de entregar. Prazo: 15 dias (L2 a L6) | Falta o advogado dizer se as observações da equipe entram |
| 35 | **Quem pede para sair some também dos outros textos da academia.** Onde não há tela para corrigir, como a observação de outro aluno, sai o texto inteiro, e não só o nome (L7) | Trocar só o nome, à mão no banco, é fácil de errar. Antes, a academia anota de novo o que precisar guardar |
| 73 | **No dia da subida, só dados fictícios.** A academia do mestre nasce depois, com o termo assinado e o repositório privado, em 11/01 (PC1 e PC2) | O termo pode chegar depois da subida, e o e-mail do mestre já é dado real |

## O calendário do piloto

| # | Como ficou | Por quê |
|---|---|---|
| 74 | **Se a data andar, a semana de 08/02 fica de fora:** de 01/02 vai para 15/02 (PC3) | É a semana do Carnaval |
| 75 | **Entre a subida e a primeira aula,** só entram textos do advogado e correções (PC4) | Novidade nesses dias não teria tempo de teste |
| 76 | **O advogado recebe o pedido em duas partes:** até 07/01, o que trava o primeiro aluno; até 15/01, os textos do portal (PC5) | O prazo ficou curto, e o portal pode abrir depois |

## Técnicas (confirme em bloco)

São escolhas de bastidor, pelo caminho mais seguro. Nenhuma muda o que a academia vê.

| # | Como ficou | Por quê |
|---|---|---|
| 32 | **A chamada aberta confere o banco a cada 45 segundos** por um caminho próprio (N4) | Recarregar a página com sinal fraco podia perder marcação |
| 33 | **Publicar com a academia usando:** um teste barra a mudança no banco que quebraria a tela de quem está com o app aberto, e essa mudança sai em duas publicações (V1 a V4) | Quem está com a tela aberta fica um tempo na versão antiga |
| 34 | **Testes do GitHub:** com o repositório privado, passam a rodar só o que a mudança pode ter quebrado. Os dois obrigatórios rodam sempre (Q1 a Q6) | Os minutos passam a contar na sua assinatura |

---

# Primeira lista (21/12/2026), já respondida

> **Respondida em 21/12/2026: "Confirmo todas".** As seções B e C estão confirmadas como estão, e as recomendações da seção A foram aceitas. A1, A5, A6 e A7 mudam o app e entram numa rodada pequena antes do piloto, com plano próprio. A seção D continua com o fundador. Registro em `docs/DECISIONS.md`, "Confirmação geral do fundador (21/12/2026)".

> **Depois desta lista, há decisões novas para confirmar** (22/12/2026): R1 a R19 e as perguntas P1 a P7, em `docs/DECISIONS.md` ("Revisão geral antes do piloto"), e as da Sprint 10d (D-10d-1 a D-10d-9). O resumo do que depende de você está em `docs/FOUNDER_CHECKLIST.md`.

> Montada em 21/12/2026 a partir de `docs/DECISIONS.md` e dos relatórios das sprints. Reúne tudo o que foi decidido sem você, das Sprints 02 a 10a, mais as perguntas que ainda estão abertas.
>
> **Como responder:** diga só os números que você quer mudar, por exemplo "muda o 3 e o 12". Tudo que você não citar fica confirmado como está. O detalhe de cada item continua em `docs/DECISIONS.md`.

## A. Perguntas abertas (ainda sem decisão)

Aqui não há escolha feita: o app segue o comportamento atual até você decidir.

| # | Pergunta | Hoje o app faz | Minha recomendação |
|---|---|---|---|
| A1 | **Matrícula com data retroativa** (Sprint 03). A matrícula sempre começa hoje. Por isso, a chamada de um dia anterior de uma turma recém-cadastrada fica vazia. | Só hoje | **Permitir até 30 dias para trás**, só para dono e admin. Ajuda no primeiro mês do piloto, quando o mestre vai lançar as aulas da semana. Pede uma migration pequena. |
| A2 | **Prazo do token de acesso depois do "Sair"** (SEC2-04). Uma cópia do cookie ainda vale até 1 hora. | 1 hora, cookies HttpOnly | **Decidir na 10b**, ao criar o Supabase de produção: 15 a 30 minutos. |
| A3 | **Conteúdo extra no site da academia** (07b): "aula experimental gratuita?", "o que levar", foto do tatame e filiação. | Fica para depois do piloto | **Depois do piloto**, como está. |
| A4 | **Turnstile no formulário do site** (07b), caso apareça spam com muitos IPs. | Só limites por IP | **Só se aparecer spam no piloto.** |
| A5 | **Beltinho duas vezes no Início do portal** (07a). O manual pede uma vez por tela. | Duas (Faixa e Guarda) | **Deixar uma só**, a da Faixa. |
| A6 | **Registrar pagamento a partir da Visão geral do financeiro** passou de 4 para 5 toques (08a). | 5 toques (3 pelo Financeiro) | **Pôr um atalho "Mensalidades" no cartão de destaque**, voltando a 4 toques. |
| A7 | **Botões de 40 px da Sprint 02** | Ficam em 40 px | **Padronizar tudo em 44 px** numa rodada pequena antes do piloto. |

## B. Decisões que mudam o que o mestre e a equipe veem

| # | Sprint | O que foi decidido | Por quê | Se você disser não |
|---|---|---|---|---|
| 1 | 10a | **Na planilha, só mãe, pai e responsável legal contam como responsável legal.** Com avô, avó ou "outro", o menor entra inativo, e a prévia explica. | A D-S2-4 exige responsável legal para menor ativo. | Avô e avó também contariam como legais. Aí a conferência fica com a academia. |
| 2 | 10a | **"Fale com a BeltFlow" é respondido por e-mail**, fora do app. A equipe vê o e-mail de acesso de quem mandou. | Não exige caixa de entrada nem notificação no app. | Resposta dentro do app, numa sprint própria. |
| 3 | 10a | **Exportação aceita até cerca de 300 mil presenças.** Acima disso, a tela pede para falar com a BeltFlow. | Uma academia grande leva anos para chegar lá. | Exportar por partes antes do piloto. |
| 4 | 09a | **Teste vencido conta como "Em dia"** e entra na receita contratada. | Quem passou do teste está pagando. | Criar uma situação "Teste vencido" à parte. |
| 5 | 09a | **Fatura gerada depois do dia de vencimento vence em hoje + 7 dias.** | Ninguém recebe uma fatura já atrasada. | Vencer no dia normal, mesmo no passado. |
| 6 | 09a | **O vencimento padrão é o dia seguinte ao fim do teste** (até o dia 28). | O cliente paga no aniversário da assinatura. | Um dia fixo para todas, por exemplo o dia 10. |
| 7 | 09a | **Todos os planos incluem todos os recursos**, e o Elite soma o suporte prioritário. A tela diz isso. | Nada está bloqueado por plano ainda. | Bloquear recursos por plano, numa sprint própria. |
| 8 | 09a | **Academia suspensa não aceita membro novo na equipe**, mas os pedidos de LGPD continuam. | Suspensa é só leitura, e a LGPD não pode parar. | Deixar aceitar convite também. |
| 9 | 09a | **Reativar volta para a situação de antes** (piloto, teste ou em dia). | Não perde o teste nem o piloto. | Reativar sempre como "em dia". |
| 10 | 08a | **"Não quer mensagens" esconde o WhatsApp e o "Ligar".** | Respeita o pedido por completo. | Esconder só o WhatsApp. |
| 11 | 08a | **Prontos para avaliação aparecem no dia seguinte** em produção, porque o cálculo roda de madrugada. | Esse cálculo é pesado demais para cada página. | Calcular na hora, com a página mais lenta. |
| 12 | 08b | **Categoria de peso sem unidade ("-76") é aceita**; com kg ou lb é recusada. | É o nome oficial da categoria no regulamento. | Recusar números também. |
| 13 | 08b | **Faixa e divisão de idade da inscrição são declaradas**, não conferidas com o cadastro. | Quem manda é o regulamento de cada evento. | Conferir com o cadastro e avisar. |
| 14 | 07a | **Quem criou o convite do portal não pode aceitá-lo.** Um dono que é pai precisa ser convidado pelo admin. | Fecha um caminho de fraude achado na revisão. | Permitir, e perde essa defesa. |
| 15 | 07a | **Trocar o e-mail do cadastro desliga a conta do portal na hora.** A pessoa precisa de convite novo. | A conta antiga não volta a ver o filho. | Manter a conta ligada. |
| 16 | 06b | **No histórico, nomes de pessoas aparecem como "Nome: alterado"**, sem o antes e o depois. | Não guarda nome antigo de menor no log. | Mostrar o antes e o depois. |
| 17 | 06b | **A equipe da plataforma aparece como "Equipe BeltFlow"**, sem o nome da pessoa. | O dono não precisa saber quem da BeltFlow mexeu. | Mostrar o nome. |
| 18 | 06a | **Modelos de certificado (D-S6-3):** 3 layouts. O dono edita título, texto com campos, linha de equipe, até 2 assinaturas extras, cor e logo, com prévia. A assinatura principal é sempre a de quem aprovou. | É a interpretação da sua decisão de 19/12. | Mais liberdade agora, mas os modelos totalmente personalizáveis dependem dos seus exemplos. |
| 19 | 06a | **Desligar "certificado nos graus" não some com os já emitidos.** | Um documento emitido não desaparece. | Esconder os já emitidos. |
| 20 | 06a | **Professor que também é aluno não emite o próprio certificado.** O dono emite. | É a mesma regra de não aprovar a própria graduação. | Permitir. |
| 21 | 06a | **Nenhuma academia pode ser apagada**, só desativada. | O modelo do certificado é imutável. | Criar uma rotina de exclusão auditada quando precisar. |
| 22 | 05 | **Troca de plano no meio do mês:** o mês fica com o plano do dia 1, e o seguinte já vem com o novo. Se o antigo era bolsa, o mês da troca fica sem mensalidade. | A versão anterior podia cobrar o mesmo mês duas vezes. | Cobrar o mês com o plano novo. |
| 23 | 05 | **O financeiro vê só o percentual de frequência da academia**, sem contagens. | Segue a D-S3-10. | Mostrar as contagens também. |
| 24 | 05 | **No início, o card "Alunos" do painel substitui "Alunos ativos"** para dono, admin e financeiro. | É um card só, com a fonte e o período. | Manter os dois. |
| 25 | Inventário | **Foto de menor sem responsável legal:** desvincular o último responsável ou mudar a data para menor é recusado enquanto houver foto. Nada é apagado sozinho. | LGPD, art. 14, sem apagar nada por surpresa. | Apagar a foto automaticamente. |
| 26 | 04 | **Um botão "Avaliar" por aluno**, e a página de aprovação escolhe o passo. Na passagem aos 16 anos, só os destinos da passagem. | Menos escolhas erradas no tatame. | Um botão por passo. |
| 27 | 03 | **O status se chama "Afastados"** em todo o app. | Já era assim desde a Sprint 02. | Trocar por "Em licença". |
| 28 | 03 | **Dá para abrir a chamada antes de a aula começar**, com aviso. | O professor costuma abrir minutos antes. | Bloquear até alguns minutos antes. |
| 29 | 03 | **"Cancelar aula" continua oferecido com marcação não salva na tela.** O banco recusa se a marcação chegou. | O banco é a trava final. | Esconder o botão enquanto houver falha. |
| 30 | 03 | **A frequência arredonda para o inteiro mais próximo** (199 presenças e 1 falta dão 100%). | É a regra comum. | Arredondar para baixo: 100% só sem nenhuma falta. |
| 31 | Chamada | **As marcações vão por uma rota própria**, não por Server Action, e o "Tentar de novo" usa o mesmo número de sequência. | Uma marcação presa não trava as outras, e um reenvio não passa por cima de outro aparelho. *(Até a Sprint 16, isso só valia quando a primeira tentativa tinha chegado ao banco. Agora a marcação parada só sai sozinha se ninguém mudou aquele aluno: D-S16-3.)* | Voltar à Server Action e ao número novo no reenvio. |
| 32 | Design v2 | **Rótulo em caixa-alta só no cartão de destaque**, como você escolheu, apesar de o manual v3 desaconselhar. | É a sua escolha de 19/12. | Tirar a caixa-alta. |

## C. Confirmar em bloco (técnicas e de segurança)

São escolhas de implementação feitas pelo caminho mais seguro. Nenhuma muda o produto de forma que o mestre perceba. Recomendo confirmar todas de uma vez.

- **Sprint 02:** implementação e revisão de segurança, as duas tabelas em `docs/DECISIONS.md`.
- **Sprint 03:** banco, revisão adversarial, app e as três revisões do app.
- **Design v2:** contraste do laranja, menu, celular e tablet, saudação e tema escuro para depois.
- **07a:** as conferências de vínculo, os itens 14 e 15 acima e as respostas a quem é de outra academia.
- **07b:** quarentena do formulário, IP, tempo mínimo assinado, versão do aceite e as correções de UX.
- **08a e 08b:** os itens que não estão na seção B.
- **09a:** porta de leitura, guarda no Storage, fatura zerada, relógio de teste e formulários.
- **10a:** limite de corpo de 3 MB, janela fixa do limite de tentativas, CSP com `style-src 'unsafe-inline'`, app dinâmico, Zod `jitless` e a página "não encontrada" com HTTP 200.

## D. Fora do código (para você resolver)

- Entrevista com o mestre (D10): status, faixas, regra do menor e o baseline OaaS.
- Suas regras de graduação e os exemplos dos próximos modelos de certificado.
- Revisão jurídica: `docs/legal/DATA_INVENTORY.md`, textos provisórios do portal e o texto de ciência.
- Antes do piloto: tornar o repositório privado (D11), ligar a proteção de branches e marcar a data da 10b.
- Instagram: foto, resposta do direct e as duas frases de LGPD.
- INPI, domínio e orçamento dos planos pagos (D8).
