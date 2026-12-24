# Plano da Sprint 12 — Os números de antes

> **Aprovado pelo fundador em 24/12/2026 com todas as recomendações** ("Aprovo com todas"). Relatório: `docs/sprints/SPRINT_12.md`.

**O problema:** a tela Resultados mostra cada número do mês ao lado de "Antes do BeltFlow". Esse "antes" vem do próprio banco, no mês anterior ao começo do uso. Numa academia nova não há nada lá: no piloto, a comparação vai dizer "sem dados" em quase tudo (só as matrículas vindas da planilha com data aparecem). Os números de hoje o mestre dá na conversa, e eles ficam só na folha de papel (`docs/guides/folha-conversa-mestre.pdf`).

**Por que antes do piloto:** a comparação é a prova de que o BeltFlow deu resultado, e é o que sustenta o estudo de caso e a venda. O `docs/ROADMAP.md` põe a linha de base como condição do piloto.

## Como fica
Em Resultados, o dono ou o administrador abre **Números de antes** e copia da folha o que souber. Tudo é opcional.

| Na folha | No BeltFlow | Aparece ao lado de |
|---|---|---|
| Frequência média em % | Frequência | Frequência |
| Mensalidades vencidas em %, ou quantas de quantas | Inadimplência | Inadimplência |
| Matrículas novas por mês | Novas matrículas | Novas matrículas |
| Alunos que saíram por mês e alunos ativos | Retenção aproximada | Retenção |
| Horas de administração por semana | Horas de administração | Cartão próprio, com a medida de depois também digitada |

- **Nunca se mistura com o que o BeltFlow mediu:** o número digitado sai como "informado pela academia", com o período e de onde veio.
- **Se houver os dois, vale o medido** pelo BeltFlow, e o informado aparece como informado.
- **Diferença de método à vista:** "alunos por aula" não vira porcentagem; a tela pede a porcentagem ou deixa vazio.
- **Sem promessa:** a tela põe os números lado a lado e não diz que um causou o outro.

## Pronto quando
1. Dono e administrador preenchem, corrigem e apagam; o Histórico registra quem mudou.
2. Professor, financeiro e o dono de outra academia não gravam, com teste no banco e sabotagem.
3. Vazio continua "sem dados", nunca zero. Os números medidos não mudam.
4. A exportação e a exclusão da academia incluem a tabela nova.
5. Funciona no computador e no celular, e a academia suspensa só lê.

## Decisões para o fundador
| # | Pergunta | Recomendação | Alternativa |
|---|---|---|---|
| D-S12-1 | Fazer agora? | **Agora**, para copiar a folha logo depois da conversa com o mestre (até 18/01) | Depois do piloto, com os números só no papel |
| D-S12-2 | Quem preenche | **Dono e administrador:** no cadastro inicial a BeltFlow entra como administrador (`docs/ASSISTED_SETUP.md`), e o mestre não precisa digitar | Só o dono |
| D-S12-3 | Horas de administração | **Entram**, digitadas antes e depois: o app não mede tempo | Ficam só na folha |

## Como será feito
Uma branch e um PR, com uma migration nova (uma tabela), testes, build, jornada no navegador e revisão de segurança separada. **Risco principal:** o número informado parecer medido; por isso o rótulo em todo lugar onde ele aparece. **Fora:** comparar com outras academias.
