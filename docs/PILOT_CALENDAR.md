# Calendário do piloto

> **O fundador escolheu 15/02/2027 em 24/12/2026** ("Pode ser 15/02") **como data limite:** "se conseguirmos lançar antes vamos pra cima". Falta o mestre confirmar, na conversa até 18/01, e o advogado caber no prazo. Se a data mudar, tudo anda junto: vale a primeira coluna, e a segunda é refeita.
> Junta num lugar só os prazos que estavam em `docs/FOUNDER_CHECKLIST.md`, `docs/CLOUD_RUNBOOK.md`, `docs/ASSISTED_SETUP.md` e `docs/PILOT_TRAINING.md`. O passo a passo de cada linha continua neles.

## Primeiro dia: segunda, 15/02/2027
- **Por quê:** o Carnaval é em 09/02. O cadastro inicial cai na semana dele, quando o tatame costuma estar parado, e o primeiro dia é na segunda seguinte, com a turma de volta.
- **Antes disso é apertado.** Para começar em 25/01, o advogado teria de devolver tudo até 04/01, no meio das festas.
- **O que não sei:** quanto tempo o advogado leva. Supus três semanas, contadas de 04/01. Se ele pedir mais, a data anda junto.

## Para começar antes
- **O que manda é o termo assinado.** Do termo assinado ao primeiro dia são duas semanas: subida, cadastro e treino. Com a conversa e o domínio já resolvidos, cada semana que o advogado ganhar adianta o piloto em uma semana.
- **O que dá para adiantar sem esperar ninguém:** mandar o pacote ao advogado, comprar o domínio, conversar com o mestre, ligar o BitLocker e ensaiar com dados fictícios (`docs/TEST_ENVIRONMENT.md`).
- **O que não se corta para ganhar tempo:** termo assinado, aviso aos alunos e as quatro condições para dado real.

## Passo a passo
| Quando | Data | Quem | O quê | Por que nesta hora |
|---|---|---|---|---|
| 42 dias antes | 04/01 (seg) | Você e Claude | Conferir se os três anexos do advogado são os últimos, e gerar de novo se não forem | Eles não mudam sozinhos quando um documento muda |
| 42 dias antes | 04/01 (seg) | Você | Mandar o pacote ao advogado (`docs/legal/lawyer/MESSAGE.md`) | Trava tudo o que tem dado real |
| 42 dias antes | 04/01 (seg) | Você | Comprar o domínio | Trava o Resend |
| 28 dias antes | 18/01 (seg) | Você e o mestre | Conversa com a folha impressa (`docs/guides/folha-conversa-mestre.pdf`) e a data confirmada por ele | Trava os números de antes e a data |
| 21 dias antes | 25/01 (seg) | Advogado | Termo do piloto, termo da equipe e textos corrigidos | Trava a assinatura |
| 21 dias antes | 25/01 (seg) | Você e Claude | Resend criado e domínio verificado no DNS | Trava os e-mails de cadastro |
| 14 dias antes | 01/02 (seg) | Claude | Textos do advogado no app, testados | Entram antes da subida |
| 14 dias antes | 01/02 (seg) | Você e o mestre | Termo assinado. O mestre começa a avisar alunos e responsáveis, com o texto aprovado | Sem isso ele não manda nenhum dado |
| 14 dias antes | 01/02 (seg) | Você | BitLocker ligado. No GitHub, nesta ordem: assinar o Pro, pôr o teto de gasto (`docs/FOUNDER_CHECKLIST.md`, item 8c) e só então tornar o repositório privado | Condições para dado real. Dali em diante, os testes gastam os minutos do plano |
| 14 dias antes | 01/02 (seg) | Você e Claude | Logo depois de tornar o repositório privado, avisar o Claude. Ele cria a etiqueta dos testes no navegador e confere dois PRs, um só de documento e um de tela (`docs/GITHUB_TRANSFER.md`, "Para o Claude") | Os testes nunca rodaram com o repositório privado. Se algo sair errado, há quatro dias até a subida |
| 10 dias antes | 05/02 (sex) | Você e Claude | **Dia da subida**, 3 a 4 horas (`docs/CLOUD_RUNBOOK.md`): Supabase, Vercel Pro, conferência, cópia testada (`npm run cloud:weekly`), e os pedidos de ver e de apagar os dados ensaiados | Trava o cadastro |
| 9 dias antes | 06/02 (sáb) | O mestre | Aceita o convite, confirma por escrito que avisou todos e põe a planilha e as fotos na pasta | — |
| 9 dias antes | 06/02 (sáb) | Você | Começar o cadastro inicial (`docs/ASSISTED_SETUP.md`): três alunos primeiro, depois todos. Se a prévia avisar de e-mail repetido, perguntar ao mestre antes de importar | Cinco dias de folga |
| 3 dias antes | 12/02 (sex) | Você e o mestre | Sentar juntos: faixas, planos, critérios, página. Se o mestre treina ou tem filho na academia, conferir e convidar o mestre para o portal, porque ninguém confere a si mesmo. Depois, ele remove o seu acesso | Só ele confirma faixa |
| 3 dias antes | 12/02 (sex) | Você e a equipe | Termo da equipe assinado, convites aceitos e treino de professores e financeiro (`docs/PILOT_TRAINING.md`) | — |
| 3 dias antes | 12/02 (sex) | Você | **Cópia da semana:** com o Docker aberto, `npm run cloud:weekly` no seu terminal, até aparecer "TUDO CERTO" e "Conta do Supabase: fechada." É a primeira das sextas; se o comando falhar, o caminho à mão está em `docs/OPERATIONS.md`, seção 1 | Já há alunos cadastrados. O apagar pede uma cópia mais nova que tenha passado |
| **O primeiro dia** | 15/02 (seg) | Todos | Primeira chamada no BeltFlow, com você no tatame. O controle antigo continua em paralelo | — |
| 4 dias depois | 19/02 (sex) | Você | Antes da conversa, baixar a cópia das fotos que estão no app, pelo painel do Supabase (Storage), e guardar em `beltflow-copias\fotos-2027-02-19` (`docs/OPERATIONS.md`, seção 1) | A cópia do banco não traz as fotos: apagadas as originais, as do app seriam as únicas |
| 4 dias depois | 19/02 (sex) | Você e o mestre | Primeira conversa semanal, e apagar juntos a planilha e as fotos recebidas | Vence o prazo de 7 dias |
| 4 dias depois | 19/02 (sex) | Você | **Cópia da semana:** com o Docker aberto, `npm run cloud:weekly` no seu terminal, até aparecer "TUDO CERTO" e "Conta do Supabase: fechada." | Uma por semana. Sem ela, um problema no banco pode custar mais dias de trabalho |
| 0 a 7 dias depois | 15 a 22/02 | O mestre | Conferir os responsáveis na porta do treino, em **Alunos → Convidar para o portal**: perguntar quem é responsável por quem, olhando a pessoa. Quem quiser já pode convidar na hora; o convite vale 30 dias | Quem é conferido antes do convite entra e já vê o filho |
| 7 dias depois | 22/02 (seg) | O mestre | Convidar alunos e responsáveis, turma por turma, na mesma tela: ela cria o link e abre o WhatsApp com o texto pronto. São 30 convites por hora | Depois que a chamada pegou o ritmo |
| 11 dias depois | 26/02 (sex) | Você | **Cópia da semana:** com o Docker aberto, `npm run cloud:weekly` no seu terminal, até aparecer "TUDO CERTO" e "Conta do Supabase: fechada." | Uma por semana. Sem ela, um problema no banco pode custar mais dias de trabalho |
| 18 dias depois | 05/03 (sex) | Você | **Cópia da semana:** com o Docker aberto, `npm run cloud:weekly` no seu terminal, até aparecer "TUDO CERTO" e "Conta do Supabase: fechada." Ele oferece apagar a cópia de 05/02: responda **sim** | Ela completa os 30 dias no domingo, 07/03, antes da próxima cópia |
| 25 dias depois | 12/03 (sex) | Você | **Cópia da semana:** com o Docker aberto, `npm run cloud:weekly` no seu terminal, até aparecer "TUDO CERTO" e "Conta do Supabase: fechada." Ele oferece apagar a de 12/02: responda **sim** | Ela completa os 30 dias no domingo, 14/03 |
| 28 dias depois | 15/03 (seg) | Você e o mestre | Fim das 4 semanas: preencher as horas de administração "Com o BeltFlow", comparar em Resultados com os números de antes e decidir se continua | — |
| 32 dias depois | 19/03 (sex) | Você | **Cópia da semana**, se o piloto continua. Ele oferece apagar a de 19/02: responda **sim**. As fotos baixadas em 19/02 ele só avisa: apague com o comando da tela | As duas completam os 30 dias no domingo, 21/03 |
| 39 dias depois | 26/03 (sex) | Você | **Cópia da semana**, se o piloto continua. Ele oferece apagar a de 26/02: responda **sim**. Daí em diante, toda sexta sai a de quatro semanas antes | Ela completa os 30 dias no domingo, 28/03 |
| Se o piloto acabou | Até 21/03 (dom) | Você | **Apagar tudo do computador** (`docs/OPERATIONS.md`, seção 1, "O piloto acabou"). Se o encerramento demorar mais, apague antes, à mão, o que vencer: a cópia e as fotos de 19/02 em 21/03, e as cópias de 26/02 em 28/03, de 05/03 em 04/04 e de 12/03 em 11/04 | Sem a cópia da sexta, ninguém avisa do prazo |

## Se atrasar
- **Advogado, domínio ou termo atrasou:** a data anda. Dado de aluno nunca entra antes do termo assinado e das quatro condições da seção 9 do `docs/CLOUD_RUNBOOK.md`.
- **O cadastro atrasou:** dá para começar por uma turma só, com as outras no controle antigo.
- **O portal atrasou:** não segura o começo. A academia usa o sistema sem ele.
- **Mensalidades:** na importação, "a partir do mês que vem" já vem marcado. Começando em fevereiro, a primeira cobrança pelo sistema é a de março.
