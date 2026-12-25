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
- [ ] Termo do piloto assinado, já dizendo que a BeltFlow faz o cadastro.
- [ ] O mestre respondeu **por escrito** que avisou os alunos e os responsáveis, e que tem autorização para as fotos que vai mandar. A importação pede essa confirmação, e você só pode marcar com a resposta dele em mãos.
- [ ] BitLocker ligado no seu computador (`docs/CLOUD_RUNBOOK.md`, passo 0.8).
- [ ] Pasta criada no Google Drive da BeltFlow, com verificação em duas etapas na conta, compartilhada só com o mestre, e a mensagem abaixo enviada. A conta gratuita tem 15 GB, somando Gmail e fotos; o que o mestre envia ocupa o espaço dele.

### 2. Sozinho, com o acesso de Administrador
1. O mestre cria o convite em **Equipe**, com o papel Administrador, e manda o link para você. Vale 7 dias.
2. **Configurações:** telefone, cidade, UF e fuso.
3. **Professores:** a ficha de todos que dão aula, inclusive a do mestre, com "Sem acesso ao painel". A ligação com o acesso fica para a conversa com ele.
4. **Turmas** e horários. Quem está na turma leva falta em toda aula dela: se os alunos se dividem por dia ou horário (a folha da conversa pergunta), faça uma turma para cada grupo, como "Adulto noite, seg e qua" e "Adulto noite, ter e qui".
5. **Alunos → Importar planilha:** primeiro três alunos. Confira as três fichas e só então mande a planilha inteira. **Se um dos três tem irmão na planilha, leve o irmão junto:** o responsável sem e-mail vira outra ficha a cada envio. **A prévia diz quantas linhas têm algo para conferir**, e o botão **Ver as linhas com aviso** leva até elas. Em três casos, pare e pergunte ao mestre antes de importar, porque só ele sabe quem é quem: (a) o mesmo e-mail com dois responsáveis diferentes, em que fica um só, com os filhos dos dois; (b) o mesmo e-mail com dois alunos adultos, em que entram os dois, mas só um consegue usar o portal; (c) a planilha tem uma coluna só de e-mail, e a tela pergunta se o e-mail das crianças é do responsável. Marque essa caixa só se ele disser que é, e depois olhe de novo **Com aviso**: a partir dos 13 anos, a linha pede para ver se o e-mail não é do próprio aluno; e, se o mesmo responsável ficaria com dois e-mails, nenhum muda de lugar. Quem já tem ficha se corrige na ficha, em **Editar**, e não na planilha. Célula com um traço vale como vazia. Quem treina em dois grupos de dias: escreva os dois na coluna Turma ("seg e qua + ter e qui") e, na etapa das turmas, escolha uma para esse nome e toque em **Adicionar outra turma**. Ligou uma coluna errada? **Desfazer a importação**, em até 7 dias, tira quem ninguém usou ainda; corrija a planilha e mande de novo. Os planos ficam de fora nesta hora, e a tela avisa.
6. **Fotos:** Alunos → **Enviar fotos**. O arquivo precisa ter o nome completo do aluno ("Ana Maria Souza.jpg") ou o número da matrícula ("0042.jpg"). Confira a miniatura e o nome de cada uma antes de enviar. JPG, PNG ou WebP. Menor precisa ter o responsável legal vinculado antes.
7. **Página da academia:** textos e logo pela Plataforma, com a sua outra conta. Depois, com o acesso de Administrador, **Configurações → Site da academia**: ligue as turmas que aparecem. Turma que ninguém ligou fica fora.
8. **Números de antes:** Resultados → **Informar os números de antes**, com o que está na folha da conversa com o mestre. O que ele não souber fica vazio. Na frequência, se ele só sabe quantos alunos vêm por aula, divida pelos matriculados na turma: 15 de 30 dá 50%.
9. Anote quanto tempo levou cada parte.

### 3. Junto com o mestre, na conta dele
1. **Professores:** conferir a grafia do nome, a faixa e o grau dele e de quem mais aprova graduação, e ligar cada ficha ao acesso ao painel. Sem isso ele não confirma faixa. A dos outros aprovadores é ligada depois que eles aceitarem o convite.
2. **Graduações → Critérios:** a regra dele.
3. **Financeiro → Planos:** nome, valor e vencimento.
4. **Alunos → Importar planilha:** a **mesma planilha**, agora por ele. Ninguém é cadastrado de novo: os alunos só ganham o plano que faltava. Se a planilha traz um valor que não é o de nenhum plano (quem tem desconto), a tela pede para escolher o plano.
5. **Descontos e bolsas:** a tela lista quem tem valor diferente do preço do plano e, à parte, quem a planilha diz que não paga ("BOLSA", "isento"). Nesses, "Anular ligação" na ficha e ligar de novo com o desconto e a mesma data de início, **antes de gerar as mensalidades**.
6. **Graduações → Conferir faixas:** ele marca e confirma. Não marque por ele.
7. Abrir com ele algumas fichas de cada turma e corrigir o que estiver errado.
8. **Página da academia:** ele lê e publica.

### 4. Fechar
- [ ] O mestre confirmou que os cadastros estão certos.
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
> - Telefone, e-mail e data de matrícula
> - Turma, plano e dia de vencimento. Se o aluno só vem em alguns dias, escreve os dias junto da turma: "Adulto noite, ter e qui"
> - Faixa, grau, desde quando está na faixa e a data do último grau
> - Se é menor: nome, telefone, e-mail e parentesco do responsável
>
> **Sobre o e-mail:** é um por pessoa, de quem vai usar o portal (o aluno adulto ou o responsável da criança). Não repete o da academia nem o do casal. Se a pessoa não tem, deixa em branco e manda o telefone: ela entra no portal quando tiver um.
>
> **2. Turmas:** nome, dias, horários e professor.
> **3. Planos:** nome e valor. E quem tem desconto ou bolsa.
> **4. Professores:** nome como sai no certificado, faixa e grau, e quem aprova graduação.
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
