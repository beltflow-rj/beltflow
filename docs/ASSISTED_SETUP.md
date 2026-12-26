# Cadastro feito pela BeltFlow

> Decisão do fundador em 23/12/2026: a BeltFlow cadastra tudo o que puder no lugar do cliente. No piloto, com o que o app já tem, sem código novo.
> Usar só depois do termo do piloto assinado e do `docs/PILOT_TRAINING.md` lido. O treinamento continua: aqui muda quem digita.
> Ensaiado pelas telas em 23/12/2026, no computador, com 4 alunos fictícios, do convite à remoção do acesso (`tests/e2e/assisted-setup.spec.ts`). Falta fazer com gente de verdade e na nuvem.

## Quem faz o quê

| Tarefa | Quem | Por quê |
|---|---|---|
| Página da academia: textos e logo | BeltFlow, pela Plataforma | Já era assim |
| Turmas que aparecem na página | BeltFlow, com o acesso de Administrador | O administrador pode |
| Publicar a página | **Mestre** | Só o dono publica |
| Dados da academia, turmas, horários, professores | BeltFlow | O administrador pode |
| Conferir e ligar ao acesso a ficha de quem aprova graduação, inclusive a do mestre | **Mestre**, com você ao lado | Só o dono pode: é o nome que sai no certificado |
| Alunos, responsáveis, turma e faixa informada | BeltFlow, por planilha | O administrador importa até 1.000 alunos por vez |
| Fotos | BeltFlow, até 200 de uma vez em Alunos → Enviar fotos | O arquivo leva o nome completo do aluno ou a matrícula |
| Planos, regra de graduação e o plano de cada aluno | **Mestre**, com você ao lado | O administrador não grava dinheiro nem a regra |
| Confirmar a faixa de cada aluno | **Só o mestre** | É a assinatura dele. Ninguém da BeltFlow confirma por ele |
| Mensalidades do mês | Mestre ou financeiro | Cobrar é decisão da academia |

## Quanto tempo reservar
| Parte | Tempo |
|---|---|
| Você, sozinho | 1h15 a 1h30 |
| Junto com o mestre | Cerca de 1h |

Estimativa de um ensaio pelas telas, em dezembro de 2026, com 90 alunos inventados. Não é medida com gente de verdade. **Não conta a espera pelas respostas do mestre** sobre a lista: no ensaio, 11 das 92 linhas vieram com erro.

## Regras
1. **Quem autoriza é o mestre.** Você entra por convite dele, como **Administrador**, com a sua própria conta. Nunca use a senha dele.
2. **Use uma conta só para isso**, diferente da conta da Plataforma. Se uma vazar, a outra continua protegida.
3. **O acesso é temporário.** Terminou, o mestre remove você em Equipe.
4. **Os dados não passam por IA.** Quem abre a planilha e as fotos é você. No chat com o Claude, só dúvidas e exemplos inventados.
5. **Nada por grupo de WhatsApp.** O mestre põe tudo numa pasta do **Google Drive da BeltFlow**, compartilhada só com o e-mail dele (acesso geral **Restrito**, nunca "qualquer pessoa com o link").
6. **A planilha e as fotos ficam numa pasta só:** `beltflow-copias\cadastro`, na sua pasta de usuário. Nunca na pasta do projeto, onde as IAs trabalham, nem em Documentos, Imagens ou na Área de Trabalho, que costumam ir para o OneDrive.

   **Para criar e abrir,** procure PowerShell no menu Iniciar e cole as duas linhas. Se ele perguntar, escolha **Colar mesmo assim** e, no fim, aperte Enter. A pasta abre vazia: mova para lá o que baixar do Drive.

   ```
   New-Item -ItemType Directory -Force "$HOME\beltflow-copias\cadastro"
   explorer "$HOME\beltflow-copias\cadastro"
   ```

   **Para apagar,** no prazo de 7 dias da regra 7, também pelo PowerShell, porque o Explorador só a manda para a Lixeira. Tem de aparecer **False**. Apareceu True: feche a planilha e as fotos que estiverem abertas e cole de novo.

   ```
   Remove-Item -Recurse "$HOME\beltflow-copias\cadastro"
   Test-Path "$HOME\beltflow-copias\cadastro"
   ```
7. **Apague o que recebeu** em até **7 dias** depois que o mestre conferir: os downloads, a pasta do cadastro, a do Drive e as lixeiras. *(Prazo aprovado pelo fundador; o advogado pode mudar.)* **No Drive, o arquivo é de quem enviou:** você não consegue apagar de vez o que o mestre pôs lá. Ele apaga os dele, e a lixeira do Drive guarda por 30 dias, então os dois precisam usar **"Excluir definitivamente"**.

## Passo a passo

### 1. Antes de receber qualquer dado
- [ ] As quatro condições da seção 9 do `docs/CLOUD_RUNBOOK.md` cumpridas: produção conferida; cópia restaurada num teste e dia fechado, com o **False** da seção 8b (o arquivo da chave apagado); repositório privado; e exclusão ensaiada.
- [ ] Academia **em piloto:** Plataforma → Assinaturas → a academia → **"Colocar em piloto"**. Sem isso ela fica "Em teste", no plano de 50 alunos.
- [ ] Termo do piloto assinado, já dizendo que a BeltFlow faz o cadastro.
- [ ] O mestre respondeu **por escrito** que avisou os alunos e os responsáveis, e que tem autorização para as fotos que vai mandar. A importação pede essa confirmação, e você só pode marcar com a resposta dele em mãos.
- [ ] BitLocker ligado no seu computador (`docs/CLOUD_RUNBOOK.md`, passo 0.8).
- [ ] Pasta criada no Google Drive da BeltFlow, com verificação em duas etapas na conta, compartilhada só com o mestre, e a mensagem abaixo enviada. A conta gratuita tem 15 GB, somando Gmail e fotos; o que o mestre envia ocupa o espaço dele.

### 2. Sozinho, com o acesso de Administrador
1. O mestre cria o convite em **Equipe**, com o papel Administrador, e manda o link para você. Vale 7 dias.
2. **Configurações:** telefone, cidade, UF e fuso.
3. **Professores:** a ficha de todos que dão aula, inclusive a do mestre, com "Sem acesso ao painel". A ligação com o acesso fica para a conversa com ele.
4. **Turmas** e horários. Quem está na turma leva falta em toda aula dela: se os alunos se dividem por dia ou horário (a folha da conversa pergunta), faça uma turma para cada grupo, como "Adulto noite, seg e qua" e "Adulto noite, ter e qui". **Escolha o Público de cada turma:** Kids, Adultos ou Todas as idades, que é o que já vem marcado. Turma de jovens: Todas as idades, com a idade mínima e a máxima; as telas e a página pública mostram só a idade.
5. **Alunos → Importar planilha:** primeiro três alunos. Confira as três fichas e só então mande a planilha inteira. **Se um dos três tem irmão na planilha, leve o irmão junto:** o responsável sem e-mail vira outra ficha a cada envio. **A prévia diz quantas linhas têm algo para conferir**, e o botão **Ver as linhas com aviso** leva até elas. Em três casos, pare e pergunte ao mestre antes de importar, porque só ele sabe quem é quem: (a) o mesmo e-mail com dois responsáveis diferentes, em que fica um só, com os filhos dos dois; (b) o mesmo e-mail com dois alunos adultos, em que entram os dois, mas só um consegue usar o portal; (c) a planilha tem uma coluna só de e-mail, e a tela pergunta se o e-mail das crianças é do responsável. Marque essa caixa só se ele disser que é, e depois olhe de novo **Com aviso**: a partir dos 13 anos, a linha pede para ver se o e-mail não é do próprio aluno; e, se o mesmo responsável ficaria com dois e-mails, nenhum muda de lugar. Quem já tem ficha se corrige na ficha, em **Editar**, e não na planilha. Célula com um traço vale como vazia. Quem treina em dois grupos de dias: escreva os dois na coluna Turma ("seg e qua + ter e qui") e, na etapa das turmas, escolha uma para esse nome e toque em **Adicionar outra turma**. Ligou uma coluna errada? **Desfazer a importação**, em até 7 dias, tira quem ninguém usou ainda; corrija a planilha e mande de novo. Os planos ficam de fora nesta hora, e a tela avisa.
   - **Reserve tempo para corrigir a lista.** Mande as dúvidas ao mestre de uma vez só, corrija a planilha e envie de novo.
   - **A coluna "Último grau" não é ligada sozinha,** porque pode ser o número do grau. Se nela há datas, toque em **Ligar as colunas** e escolha-a em "Último grau em". Sem essa data, o tempo do aluno conta desde a entrada na faixa, e no primeiro dia aparece gente demais pronta para avaliação.
   - **Nome todo em maiúsculas ou em minúsculas** entra só com as iniciais maiúsculas. A prévia diz quantos mudaram: passe os olhos neles.
   - **Menor sem responsável legal entra Inativo.** Na ficha dele, em **Responsáveis**: (1) cadastre ou vincule a mãe ou o pai; (2) confira a caixa **É responsável legal**, que já vem marcada para mãe e pai; (3) em **Mudar status**, escolha **Ativo**; (4) envie a mesma planilha de novo, para ligar a turma. Se a pessoa já está na ficha sem a marca, o caminho é **Mudar parentesco**.
6. **Fotos:** Alunos → **Enviar fotos**. O arquivo precisa ter o nome completo do aluno ("Ana Maria Souza.jpg") ou o número da matrícula ("0042.jpg"). Confira a miniatura e o nome de cada uma antes de enviar. JPG, PNG ou WebP. Menor precisa ter o responsável legal vinculado antes.
7. **Página da academia:** textos e logo pela Plataforma, com a sua outra conta. Depois, com o acesso de Administrador, **Configurações → Site da academia**: ligue as turmas que aparecem. Turma que ninguém ligou fica fora.
8. **Números de antes:** Resultados → **Informar os números de antes**, com o que está na folha da conversa com o mestre. O que ele não souber fica vazio. Na frequência, se ele só sabe quantos alunos vêm por aula, divida pelos matriculados na turma: 15 de 30 dá 50%.
9. Anote quanto tempo levou cada parte.

### 3. Junto com o mestre, na conta dele
1. **Professores:** conferir a grafia do nome, a faixa e o grau dele e de quem mais aprova graduação, e ligar cada ficha ao acesso ao painel. Sem isso ele não confirma faixa. A dos outros é ligada depois que eles aceitarem o convite (passo 9).
2. **Graduações → Critérios:** a regra dele.
3. **Financeiro → Planos:** nome, valor e vencimento.
4. **Alunos → Importar planilha:** a **mesma planilha**, agora por ele. Ninguém é cadastrado de novo: os alunos só ganham o plano que faltava. Se a planilha traz um valor que não é o de nenhum plano (quem tem desconto), a tela pede para escolher o plano.
5. **Descontos e bolsas:** a tela lista quem tem valor diferente do preço do plano e, à parte, quem a planilha diz que não paga ("BOLSA", "isento"). Nesses, "Anular ligação" na ficha e, em seguida, "Ligar a um plano", **antes de gerar as mensalidades**. O plano, a data de início e o **vencimento** já vêm da ligação anulada (por até 7 dias): escolha o desconto e confira os três antes de salvar.
6. **Graduações → Conferir faixas:** ele marca e confirma. Não marque por ele. **A faixa do filho do mestre, e a dele mesmo se ele também é aluno, ele não confirma:** é outro professor com **"Aprova graduações"** (passo 9). Sem outro aprovador, essa faixa fica parada.
7. Abrir com ele algumas fichas de cada turma e corrigir o que estiver errado.
8. **Página da academia:** ele lê e publica.
9. **Equipe:** ele convida os professores e o financeiro, e cada um aceita com a própria conta. Só depois do aceite: em **Professores**, ligue a ficha de cada um ao acesso dele; em **Equipe**, ligue **"Aprova graduações"** em quem aprova e, se o mestre quiser, **"Registra pagamentos"** em quem recebe no tatame. Se o mestre tem filho aluno, um deles confirma a faixa do filho em **Graduações → Conferir faixas**.

### 4. Fechar
- [ ] O mestre confirmou que os cadastros estão certos.
- [ ] Os professores aceitaram o convite, e a ficha de cada um está ligada ao acesso.
- [ ] Nenhuma faixa parada: a do filho do mestre foi confirmada por outro professor.
- [ ] **O mestre treina ou tem filho na academia?** Antes de perder o seu acesso, abra **Alunos → Convidar para o portal**, confira e convide o mestre. Ninguém confere nem convida a si mesmo, e a equipe do piloto não tem outro administrador.
- [ ] O mestre removeu o seu acesso em **Equipe**. Peça para ele abrir a lista e ver que você saiu.
- [ ] Você apagou a pasta `beltflow-copias\cadastro`, com **False** na tela (regra 6), e os seus downloads, e esvaziou a lixeira do computador.
- [ ] O mestre apagou da pasta o que ele enviou e usou "Excluir definitivamente" na lixeira do Drive dele. Faça junto com ele, na hora da conferência.
- [ ] Depois que o mestre apagou os dele, você apagou a pasta e usou "Excluir definitivamente" na lixeira do Drive da BeltFlow.
- [ ] Tempo gasto anotado.

**Depois disso**, aluno novo é com a academia. Se precisar de você de novo, o mestre cria outro convite.

## Mensagem para o mestre

> Mestre, para você não perder tempo digitando, a gente cadastra a academia no BeltFlow. Eu preciso do seguinte:
>
> **1. Alunos, numa planilha** (mando o modelo). Se você já tem uma lista sua, manda do jeito que está.
> - Nome completo e data de nascimento
> - Celular com DDD, e-mail e data de matrícula
> - Turma, plano e dia de vencimento. Se o aluno só vem em alguns dias, escreve os dias junto da turma: "Adulto noite, ter e qui"
> - Faixa, grau, desde quando está na faixa e a data do último grau
> - Se é menor: nome, celular com DDD, e-mail e parentesco do responsável
>
> **Para a lista não voltar:** um celular só em cada célula, sem nome nem recado junto. Datas com dia, mês e ano de quatro números, como 15/03/2014. Na data da faixa ou do grau, se não lembra o dia, põe o primeiro do mês.
>
> **Sobre o e-mail:** é um por pessoa, de quem vai usar o portal (o aluno adulto ou o responsável da criança). Não repete o da academia nem o do casal. Se a pessoa não tem, deixa em branco e manda o telefone: ela entra no portal quando tiver um.
>
> **2. Turmas:** nome, dias, horários e professor.
> **3. Planos:** nome e valor. E quem tem desconto ou bolsa.
> **4. Professores:** nome como sai no certificado, faixa e grau, e quem aprova graduação. Se você tem filho treinando, quem confirma a faixa dele é outro professor: me diz qual.
> **5. Fotos dos alunos** (se quiser usar): uma por aluno, com o nome completo dele no arquivo. Só de quem autorizou; de menor, só com autorização do responsável.
> **6. Página da academia:** logo, endereço, WhatsApp, Instagram e um texto curto sobre a academia.
>
> Coloca tudo nesta pasta, que só nós dois abrimos: [link]
>
> **Não manda** CPF, RG, endereço de aluno nem informação de saúde.
>
> Antes de mandar, me responde aqui: "Avisei os alunos e os responsáveis de que os dados vão para o BeltFlow, e tenho autorização para as fotos."
>
> Depois a gente senta junto para você conferir, confirmar as faixas e fechar os planos. As faixas só você confirma. No fim, a gente apaga os arquivos dessa pasta.

## Depois do piloto
- **Plano pago do Google:** o fundador pensa em assinar para ter mais espaço. Prefira o **Google Workspace** ao Google One: o contrato de tratamento de dados do Google é o dos serviços para empresas (https://cloud.google.com/terms/data-processing-addendum), e a página não fala da conta pessoal. Se o advogado exigir esse contrato, o Workspace entra **antes** do piloto.
- **Preço:** com o tempo da primeira academia, decidir se a implantação entra no plano ou é cobrada à parte.
