# Sprint 18 — O primeiro mês sem atrito

> 25/12/2026. Escolhida e construída pelo Claude com a permissão geral que o fundador deu ao sair ("Pode fazer os sprints"). Plano em `docs/sprints/SPRINT_18_PLAN.md`. Uma migration pequena, `20270101002100`. **As escolhas S1 a S9 esperam a confirmação dele** (`docs/DECISIONS.md`).

## O que entrou
- **Aviso respondido descansa 3 dias.** Depois de "Sim, mandei" ou de registrar o contato, ele vai para **Lembrar depois**, e a tela diz quando volta. Dá para escolher outro prazo.
- **Na hora da aula, a chamada vem primeiro.** De 30 minutos antes até o fim, o destaque da Visão geral abre a chamada, e o aviso vira o link ao lado. O professor vê primeiro as turmas dele; a de outro professor nunca toma a frente.
- **Alunos para completar.** A Visão geral diz quantos alunos Ativos estão sem turma ou sem plano, e **Alunos** ganhou o filtro **Para completar**. O administrador só vê os sem turma.
- **O convite do portal vale 30 dias,** e não 7. O da equipe continua em 7. O convite que já existia fica com a data que tinha.
- **`npm run cloud:weekly`:** a cópia de segurança da semana num comando só, que sai da conta sempre, testa a cópia e oferece apagar as que vencem.

## Regras
- O contato registrado vale mesmo se o descanso do aviso falhar, e nunca encurta um prazo maior que alguém escolheu.
- Quem passa de 15 dias sem treinar volta para a lista antes do prazo, como já era.
- O convite continua de uso único, só para quem confirma o e-mail do cadastro, com 30 por hora.
- `cloud:weekly` só apaga cópia que o `cloud:backup` criou, com "sim" digitado, e só se outra mais nova passou na conferência. Com o BitLocker desligado, não copia a produção.

## Limites
- **Desfazer o descanso no mesmo dia** pede mudar o banco. Dá para escolher outro prazo.
- **Aula logo depois da meia-noite** não aparece em destaque antes da virada.
- **`cloud:weekly` nunca rodou na nuvem.** O ensaio é em janeiro, com `-- --dev`, no terminal do fundador.
