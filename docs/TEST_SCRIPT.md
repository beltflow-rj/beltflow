# Roteiro de testes do fundador

> Para usar no app de teste (`docs/TEST_ENVIRONMENT.md`), com o computador e o celular. Cerca de 1 hora; dá para parar entre as partes. **Só dados inventados.**
> Achou algo estranho? Tire um print, anote o número do passo e siga em frente.

**Antes:** no painel do `beltflow-dev`, em **Authentication → Users → Add user**, crie três contas, com **Auto Confirm User** marcado: `mestre@academia.test`, `professor@academia.test` e `aluna@academia.test`. Nada é enviado a esses e-mails. Guarde as senhas.

**Uma pessoa por janela:** você no navegador normal, o mestre numa janela anônima, o professor no celular. Duas contas no mesmo navegador se atrapalham.

## 1. Você cria a academia (computador, 5 min)
- [ ] 1.1 **Plataforma:** em Nova academia, nome "Academia Teste" e e-mail do dono `mestre@academia.test`. Toque em **Criar academia** e copie o link.

## 2. O mestre arruma a casa (janela anônima, 20 min)
- [ ] 2.1 Abra o link, toque em **Já tenho conta**, entre como mestre, escreva o nome e aceite.
- [ ] 2.2 **Turmas → Nova turma:** "Adulto Noite" e "Infantil", as duas **com aula no dia de hoje**, para testar a chamada.
- [ ] 2.3 **Financeiro → Planos → Novo plano:** "Adulto mensal" e "Infantil mensal", com o preço que quiser.
- [ ] 2.4 **Alunos → Importar planilha:** o arquivo `docs/test-data/alunos-ficticios.csv`. Em "Adulto Noite e Infantil", escolha uma turma e toque em **Adicionar outra turma**. A prévia mostra **dois e-mails repetidos e uma linha com erro**, de propósito. Toque em **Ver as linhas com aviso**: dá para entender o que houve e como corrigir? Importe assim mesmo. Entram **10 alunos**.
- [ ] 2.5 Abra duas fichas e confira turma, plano, faixa e responsável.
- [ ] 2.6 **Professores:** cadastre o mestre, com faixa preta, e escolha o nome dele em "Acesso ao painel".
- [ ] 2.7 **Graduações → Conferir faixas:** marque alguns e toque em **Confirmar marcados**.
- [ ] 2.8 **Financeiro:** escolha o mês que vem e toque em **Gerar mensalidades**. Antes de confirmar, leia o total e os vencimentos. Se algum ativo estiver **sem plano**, ele aparece ali. Bate com o que você esperava? Confirme, registre um pagamento e confira se o total mudou.
- [ ] 2.9 Na ficha de um aluno, **Mudar status → Afastado**. A tela avisa que a cobrança continua e diz como parar. Volte para Ativo.
- [ ] 2.10 **Equipe → Convidar pessoa:** `professor@academia.test`, como professor. Copie o link.
- [ ] 2.11 **Alunos → Novo aluno:** cadastre uma criança inventada que **já se matriculou**, com mãe, turma e plano, num envio só. A ficha diz o que entrou? Falta alguma coisa que não devia?
- [ ] 2.12 Cadastre outra que **veio experimentar**. A ficha diz como ativar? Em **Gerar mensalidades**, ela aparece em **Experimentais sem plano**?
- [ ] 2.13 **Financeiro → Registrar vários pagamentos:** marque dois alunos, escolha o dia e toque em **Conferir**. O total bate? Registre e abra uma das fichas.
- [ ] 2.14 **Financeiro → Caixa:** o total de hoje bate com o que você registrou? Toque em **Recibo** num pagamento, leia o texto, e depois **Baixar em planilha** e **Imprimir**.
- [ ] 2.15 **Financeiro → Vence em breve:** se alguém vence em até 7 dias, toque em **Abrir WhatsApp** e leia a mensagem. Não precisa enviar.

## 3. O professor dá aula (celular, 10 min)
- [ ] 3.1 Mande o link para o seu celular, abra, entre como professor e aceite.
- [ ] 3.2 **Frequência → Abrir chamada:** marque uns presentes, uma falta e uma justificada.
- [ ] 3.3 Deixe a mesma chamada aberta no computador, como mestre, e mude a marcação de um aluno. Em até um minuto o celular mostra a mudança.
- [ ] 3.4 Desligue a internet do celular, marque três alunos e ligue de novo, **sem tocar em mais nada**. Em até um minuto as três ficam salvas sozinhas.
- [ ] 3.5 **Fechar chamada.** Como mestre, veja a frequência na Visão geral.
- [ ] 3.6 Confira que o professor **não** vê Financeiro nem **Receber** no menu. Como mestre, em **Equipe**, ligue **Registra pagamentos** nele. No celular, atualize: aparece **Receber**. Ache um aluno pelo sobrenome, registre uma parte em dinheiro, toque em **Recibo** e veja em **Recebi hoje**. Como mestre, em **Financeiro → Caixa**, o total de cada um bate?
- [ ] 3.7 Como mestre, em **Turmas**, edite essa turma e ponha a aula de hoje meia hora mais tarde. Em **Frequência**, a hora nova diz que é a mesma aula, e ninguém pede outra chamada. Se ela ainda não tinha começado, diz também "Se for outro treino, abra uma aula extra." Depois, volte a hora.

## 4. A aluna entra no portal (celular, 5 min)
- [ ] 4.1 Como mestre, **Alunos → Convidar para o portal**. A tela separa **Falta conferir**, **Falta convidar** e **Precisa de acerto**. Confira uma pessoa e use **Desfazer**: ela volta para o lugar? Em Infantil, veja a família do e-mail repetido: a tela pergunta criança por criança. Crie o convite da "Ana Fictícia Moura" e copie o link.
- [ ] 4.2 No celular, ainda na conta do professor, abra o link. A tela diz que o convite é de outro e-mail: toque em **Sair e entrar com outra conta**, entre como aluna e aceite os termos.
- [ ] 4.3 Passe pelas abas: presença, faixa e mensalidade batem com o que o mestre vê?

## 5. O resto (computador, 15 min)
- [ ] 5.1 **Graduações:** aprove um grau para alguém e emita o certificado. Abra o PDF.
- [ ] 5.2 **Configurações → Site da academia:** publique, abra o endereço e peça uma aula experimental, com nome inventado. Veja o pedido em **Interessados**.
- [ ] 5.3 **Mural:** como mestre, escreva um recado para todos e outro só para a turma Infantil. No portal da aluna, que é da Adulto Noite, só o primeiro aparece.
- [ ] 5.4 **Ações, Resultados e Campeonatos:** passe os olhos. Dá para entender o que cada tela quer?
- [ ] 5.5 **Minha conta → Aparência:** Claro, Escuro e Azul.

## 6. No dia seguinte (2 min)
- [ ] 6.1 Se alguma turma tinha aula ontem e ninguém abriu a chamada, a **Visão geral** diz quantas ficaram sem. Em **Frequência**, resolva uma com **Abrir chamada** e outra com **Não houve aula**.

## O que mais ajuda saber
1. Onde você parou para pensar "e agora?".
2. Que palavra o mestre não usaria.
3. O que faltou, e o que está sobrando.
4. Alguma tela demorou?

**Não funciona aqui, e é esperado:** criar conta pelo app, "Esqueci minha senha" e qualquer e-mail. Abrir o app fora do seu navegador pede o login da Vercel.
