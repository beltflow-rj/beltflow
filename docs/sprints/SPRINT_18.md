# Sprint 18 — O primeiro mês sem atrito

> 25/12/2026. Escolhida e construída pelo Claude com a permissão geral que o fundador deu ao sair ("Pode fazer os sprints"). Plano em `docs/sprints/SPRINT_18_PLAN.md`. Uma migration pequena, `20270101002100`. **As escolhas S1 a S13 esperam a confirmação dele** (`docs/DECISIONS.md`).

## O que entrou
- **Aviso respondido descansa 3 dias.** Depois de "Sim, mandei" ou de registrar o contato, ele vai para **Lembrar depois**, e a tela diz quando volta. Dá para escolher outro prazo.
- **Na hora da aula, a chamada vem primeiro.** De 30 minutos antes até o fim, o destaque da Visão geral abre a chamada, e o aviso vira o link ao lado. O professor vê primeiro as turmas dele; a de outro professor nunca toma a frente.
- **Alunos para completar.** A Visão geral diz quantos alunos Ativos estão sem turma ou sem plano, e **Alunos** ganhou o filtro **Para completar**. O administrador só vê os sem turma.
- **O convite do portal vale 30 dias,** e não 7. O da equipe continua em 7. O convite que já existia fica com a data que tinha.
- **O "Salvo" aparece onde a pessoa está,** também no fim de um formulário comprido.
- **A tela não prende.** Sem resposta em 30 segundos, o formulário volta com o que foi digitado, e o menu funciona. A página pedida pelo menu que não chega tem o mesmo prazo.
- **Cada um com a sua conta.** A chamada inteira e as gravações do Financeiro são recusadas se outra pessoa entrou no aparelho depois de a aba ser aberta. O que ficou parado não some.
- **O Financeiro acha pelo responsável,** e a linha diz quem ele é.
- **Buscar e filtrar no Financeiro** troca só a lista, sem jogar a página para o topo.
- **Com aula hoje,** o destaque e a agenda vêm antes de Primeiros passos.
- **Aluno novo sem resposta:** a tela diz por que os campos ficam parados, e o Cancelar volta a funcionar.
- **Pagou outro valor** abre a ficha já em Mensalidades, também para o dono. **Entrar de novo** volta com a busca aplicada.
- **Academia suspensa:** a chamada fica só para ver, em vez de deixar marcar e recusar depois.
- **Marcar todos presentes** não pergunta mais de quem já estava marcado.
- **`npm run cloud:weekly`:** a cópia de segurança da semana num comando só, que sai da conta sempre, testa a cópia e oferece apagar as que vencem.

## Regras
- O contato registrado vale mesmo se o descanso do aviso falhar, e nunca encurta um prazo maior que alguém escolheu.
- Quem passa de 15 dias sem treinar volta para a lista antes do prazo, como já era.
- O id de quem abriu a aba só serve para recusar. Quem autoriza continua sendo a sessão, o papel e o banco.
- Um cadastro igual, feito há menos de 30 minutos, responde como gravado: professor, interessado, observação, nota, recado e campeonato da academia.
- O convite continua de uso único, só para quem confirma o e-mail do cadastro, com 30 por hora.
- `cloud:weekly` só apaga cópia que o `cloud:backup` criou, com "sim" digitado, e só se outra mais nova passou na conferência. Com o BitLocker desligado, não copia a produção.

## Limites
- **Desfazer o descanso no mesmo dia** pede mudar o banco. Dá para escolher outro prazo.
- **Aula logo depois da meia-noite** não aparece em destaque antes da virada.
- **Ainda pode repetir,** depois de um envio sem resposta: contato em Ações, mensagem do Fale com a BeltFlow, versão de plano da BeltFlow e evento do catálogo. A frase manda conferir antes.
- **Dois envios iguais no mesmo instante exato** ainda podem passar: só o banco fecharia isso.
- **Tocar no menu durante a espera, sem internet,** pode levar à página nova ainda vazia, e o que foi digitado se perde. O menu continua funcionando.
- **Aluno novo com plano** também liga o plano, mas não confere a conta que abriu a aba.
- **Não provado:** iPhone de verdade, leitor de tela e os prazos na nuvem.
- **`cloud:weekly` nunca rodou na nuvem.** O ensaio é em janeiro, com `-- --dev`, no terminal do fundador.
