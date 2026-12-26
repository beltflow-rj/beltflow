# Ensaio da primeira semana do piloto (25/12/2026)

> Pedido do fundador ("Fazer o ensaio"). Quatro agentes viveram o piloto pelas telas, com dados fictícios: o cadastro inicial, o mestre, os professores, e o financeiro com as famílias. O relógio do app andou de sábado, 19/12, a 1º/01 (`scripts/rehearsal/README.md`).
> Roteiro, problemas e resumos de cada papel em `docs/sprints/pilot-week/`.

## O resultado
**Dá para começar.** Um caso impediu alguém: o mestre não emite certificado de grau, e a tela não dizia por quê. As contas de alunos, frequência e mensalidades bateram com a mão, menos "Novas matrículas", que contou 7 em vez de 5.

| Dia | O que aconteceu |
|---|---|
| Sáb 19/12 | 90 alunos entraram de uma planilha bagunçada, sem repetir ninguém. Previsto do mês igual ao gabarito: R$ 12.850,00 |
| Seg 21/12 | Primeiras chamadas; aluno novo matriculado na porta e já na aula do mesmo dia |
| Ter 22/12 | Turma errada desfeita; celular bloqueado no meio da aula, sem perda; primeiros pagamentos |
| Qua 23/12 | Wi-Fi caindo e dois celulares na mesma chamada, sem perda; Caio no lugar do mestre |
| Sex 25/12 | Conversa semanal; 8 pessoas entraram no portal; 17 tentativas de ver outro aluno, todas barradas |
| Seg 28/12 | A lista de quem sumiu bateu com a conta à mão |
| Sex 01/01 | Virada do mês e do ano, sem mensalidade repetida |

## Quanto tempo reservar
Estimativa a partir dos toques, com 90 alunos: **1h15 a 1h30** do fundador e **cerca de 1 hora** com o mestre. O que mais demora é corrigir a lista e conferir as faixas.

## O que vira conserto agora
Os pequenos, sem mudar o banco: a lista e as decisões estão no `docs/CHANGELOG.md` e no `docs/DECISIONS.md` (Y1 em diante).

## O que pede sprint
Fechar o caixa, recibo, avisar antes de vencer, dias sem aula, primeiro mês da cobrança, ausência combinada e resumo da semana: `docs/sprints/SPRINT_19_PLAN.md`.

## Para perguntar ao mestre
- Ele dá **certificado de grau**? Se der, a BeltFlow liga a opção na Plataforma antes do primeiro dia.
- Quem confirma **a faixa do filho dele**? Ele mesmo não pode.
- Quem entra no meio do mês paga **o mês inteiro ou só a partir do seguinte**?
- A **data do último grau** de cada aluno: sem ela, mais da metade aparece como "pronta para avaliação" no primeiro dia.

## Limites do ensaio
- Navegador simulado, no computador: nenhum celular de verdade nem leitor de tela, e nada na nuvem.
- Quem usou foram agentes, e não pessoas: os tempos são estimativa.
- O recesso de fim de ano pesou mais do que vai pesar em fevereiro.
- Não houve rodada em 29 e 30/12, e por isso os avisos de sumiço de 1º/01 não medem o app.
