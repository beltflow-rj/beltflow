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
| Fotos | BeltFlow, uma a uma na ficha | Ainda não há envio de várias |
| Planos, regra de graduação e o plano de cada aluno | **Mestre**, com você ao lado | O administrador não grava dinheiro nem a regra |
| Confirmar a faixa de cada aluno | **Só o mestre** | É a assinatura dele. Ninguém da BeltFlow confirma por ele |
| Mensalidades do mês | Mestre ou financeiro | Cobrar é decisão da academia |

## Regras
1. **Quem autoriza é o mestre.** Você entra por convite dele, como **Administrador**, com a sua própria conta. Nunca use a senha dele.
2. **Use uma conta só para isso**, diferente da conta da Plataforma. Se uma vazar, a outra continua protegida.
3. **O acesso é temporário.** Terminou, o mestre remove você em Equipe.
4. **Os dados não passam por IA.** Quem abre a planilha e as fotos é você. No chat com o Claude, só dúvidas e exemplos inventados.
5. **Nada por grupo de WhatsApp.** O mestre põe tudo numa pasta privada, combinada antes, que só vocês dois abrem.
6. **Apague o que recebeu** quando o mestre conferir, em até 7 dias: a pasta, os downloads e a lixeira. *(Prazo proposto; o advogado pode mudar.)*

## Passo a passo

### 1. Antes de receber qualquer dado
- [ ] Termo do piloto assinado, já dizendo que a BeltFlow faz o cadastro.
- [ ] O mestre respondeu **por escrito** que avisou os alunos e os responsáveis, e que tem autorização para as fotos que vai mandar. A importação pede essa confirmação, e você só pode marcar com a resposta dele em mãos.
- [ ] BitLocker ligado no seu computador (`docs/CLOUD_RUNBOOK.md`, passo 0.8).
- [ ] Pasta privada criada e a mensagem abaixo enviada.

### 2. Sozinho, com o acesso de Administrador
1. O mestre cria o convite em **Equipe**, com o papel Administrador, e manda o link para você. Vale 7 dias.
2. **Configurações:** telefone, cidade, UF e fuso.
3. **Professores:** a ficha de todos que dão aula, inclusive a do mestre, com "Sem acesso ao painel". A ligação com o acesso fica para a conversa com ele.
4. **Turmas** e horários.
5. **Alunos → Importar planilha:** primeiro três alunos. Confira as três fichas e só então mande a planilha inteira. Os planos ficam de fora nesta hora, e a tela avisa.
6. **Fotos:** na ficha de cada aluno. JPEG, PNG ou WebP. Menor precisa ter o responsável legal vinculado antes.
7. **Página da academia:** textos e logo pela Plataforma, com a sua outra conta. Depois, com o acesso de Administrador, **Configurações → Site da academia**: ligue as turmas que aparecem. Turma que ninguém ligou fica fora.
8. Anote quanto tempo levou cada parte.

### 3. Junto com o mestre, na conta dele
1. **Professores:** conferir a grafia do nome, a faixa e o grau dele e de quem mais aprova graduação, e ligar cada ficha ao acesso ao painel. Sem isso ele não confirma faixa. A dos outros aprovadores é ligada depois que eles aceitarem o convite.
2. **Graduações → Critérios:** a regra dele.
3. **Financeiro → Planos:** nome, valor e vencimento.
4. **Alunos → Importar planilha:** a **mesma planilha**, agora por ele. Ninguém é cadastrado de novo: os alunos só ganham o plano que faltava. Se a planilha traz um valor que não é o de nenhum plano (quem tem desconto), a tela pede para escolher o plano.
5. **Descontos e bolsas:** a tela lista quem tem valor diferente do preço do plano. Nesses, "Anular ligação" na ficha e ligar de novo com o desconto e a mesma data de início, **antes de gerar as mensalidades**.
6. **Graduações → Conferir faixas:** ele marca e confirma. Não marque por ele.
7. Abrir com ele algumas fichas de cada turma e corrigir o que estiver errado.
8. **Página da academia:** ele lê e publica.

### 4. Fechar
- [ ] O mestre confirmou que os cadastros estão certos.
- [ ] O mestre removeu o seu acesso em **Equipe**. Peça para ele abrir a lista e ver que você saiu.
- [ ] Planilha e fotos apagadas da pasta, dos downloads e da lixeira.
- [ ] Tempo gasto anotado.

**Depois disso**, aluno novo é com a academia. Se precisar de você de novo, o mestre cria outro convite.

## Mensagem para o mestre

> Mestre, para você não perder tempo digitando, a gente cadastra a academia no BeltFlow. Eu preciso do seguinte:
>
> **1. Alunos, numa planilha** (mando o modelo). Se você já tem uma lista sua, manda do jeito que está.
> - Nome completo e data de nascimento
> - Telefone, e-mail e data de matrícula
> - Turma, plano e dia de vencimento
> - Faixa, grau, desde quando está na faixa e a data do último grau
> - Se é menor: nome, telefone, e-mail e parentesco do responsável
>
> **2. Turmas:** nome, dias, horários e professor.
> **3. Planos:** nome e valor. E quem tem desconto ou bolsa.
> **4. Professores:** nome como sai no certificado, faixa e grau, e quem aprova graduação.
> **5. Fotos dos alunos** (se quiser usar): uma por aluno, com o nome dele no arquivo. Só de quem autorizou; de menor, só com autorização do responsável.
> **6. Página da academia:** logo, endereço, WhatsApp, Instagram e um texto curto sobre a academia.
>
> Coloca tudo nesta pasta, que só nós dois abrimos: [link]
>
> **Não manda** CPF, RG, endereço de aluno nem informação de saúde.
>
> Antes de mandar, me responde aqui: "Avisei os alunos e os responsáveis de que os dados vão para o BeltFlow, e tenho autorização para as fotos."
>
> Depois a gente senta junto para você conferir, confirmar as faixas e fechar os planos. As faixas só você confirma.

## Depois do piloto
- **Envio de várias fotos de uma vez:** só se o tempo anotado mostrar que vale. Precisa de plano próprio.
- **Preço:** com o tempo da primeira academia, decidir se a implantação entra no plano ou é cobrada à parte.
