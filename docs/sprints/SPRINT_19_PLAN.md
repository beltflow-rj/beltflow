# Sprint 19 — O dinheiro do dia e os dias sem aula (plano)

> 25/12/2026. Vem do ensaio da primeira semana (`docs/sprints/PILOT_WEEK_REHEARSAL.md`). **Aprovada pelo fundador em 25/12/2026 com as seis recomendações** ("Aprovo com todas"): T1 a T6.

## Por quê
No ensaio, o app fez bem a chamada, o cadastro e as mensalidades. Faltou o que a academia resolve hoje no caderno: fechar o caixa, dar recibo, lembrar quem vai vencer e dizer que não tem aula.

## 19a — O dinheiro do dia
| # | O quê | Pronto quando |
|---|---|---|
| 1 | **Caixa:** no Financeiro, quanto entrou hoje, na semana, no mês ou entre duas datas, com o total em dinheiro, Pix e cartão, e a lista de quem pagou e quem registrou. Baixar em planilha | O total bate com os pagamentos do período, com estorno descontado. A Bete fecha o dia sem o dono |
| 2 | **Vence em breve:** filtro das mensalidades que vencem nos próximos 7 dias, com **Abrir WhatsApp** e a mensagem pronta | Onze famílias avisadas sem abrir onze fichas. Nada sai sem a pessoa apertar enviar |
| 3 | **Recibo:** no pagamento, **Copiar recibo** ou abrir no WhatsApp | Traz academia, aluno, mês, valor, data e forma. Diz que não é nota fiscal |
| 4 | **Primeiro mês da cobrança:** na matrícula e ao ligar o plano, escolher "este mês" ou "mês que vem" | Quem entra dia 21 não é cobrado sem a academia querer |

## 19b — Os dias da academia
| # | O quê | Pronto quando |
|---|---|---|
| 5 | **Dias sem aula:** de tal a tal dia, para todas as turmas ou algumas, também antes de o dia chegar | O dia sai da Agenda, do "próximo treino" do portal e de Aulas sem chamada |
| 6 | **Ausência combinada:** o aluno avisou que volta em tal dia | Não vira aviso de sumiço até lá. A cobrança não muda sozinha, e a tela diz isso |
| 7 | **Sua semana:** aulas dadas, presença, quem faltou a todas, quanto entrou e o que ficou pendente | O mestre responde à conversa semanal numa tela |
| 8 | **Quem ainda não veio** ganha o botão do WhatsApp, e **Novas matrículas** para de contar ficha repetida e quem só voltou | Os números de dezembro do ensaio dão 5, e não 7 |

A 19a deve sair sem mudar o banco (a conferir no começo). A 19b precisa de migration, sem apagar nada.

## 19c — Professor que dá baixa (pedida pelo fundador em 26/12/2026)
> "dono, financeiro e também os professores que o dono liberar". Muda a regra da Sprint 05, em que o professor não vê dinheiro nenhum, **só para quem o dono liberar**.

| # | O quê | Pronto quando |
|---|---|---|
| 9 | **Registra pagamentos:** o dono liga e desliga por professor, em Equipe, como "Aprova graduações". Começa desligado | Desligado, o professor não recebe valor nenhum, nem pelo HTML, nem pela API |
| 10 | **Receber:** o professor liberado busca o aluno ou o responsável, vê as mensalidades em aberto dele, registra o pagamento e dá o recibo | Não vê totais da academia, caixa, planos, descontos, inadimplência nem quem mais deve sem buscar |
| 11 | **Recebi hoje:** a lista e o total só do que ele mesmo registrou | Dá para acertar com a academia no fim do dia. No Caixa, o dono vê quem recebeu |

Estorno, cancelamento, geração e planos continuam só com o dono e o financeiro.

## Escolhas para você
| | Pergunta | Recomendo |
|---|---|---|
| T1 | Quem vê o caixa? | Quem já vê o Financeiro: dono, administrador e financeiro |
| T2 | Recibo em texto ou PDF? | Texto, pelo WhatsApp. O PDF fica para depois do piloto |
| T3 | Na matrícula, qual opção vem marcada? | "Mês que vem", como já é na importação. O mestre confirma na conversa |
| T4 | Dia sem aula conta nos "7 dias sem treinar"? | Não: o prazo para nesses dias |
| T5 | O professor vê quem vem para a aula experimental? | Sim, só o nome e a idade, na chamada daquele dia |
| T6 | O prazo do professor para a chamada continua em 48 horas? | Passar para 72: a aula de sábado venceria na terça, e não na segunda de manhã |

## Fica de fora
WhatsApp automático (em stand-by), pagamento online (09b), nota fiscal e juntar fichas repetidas.

## Riscos
- **Prazo** (mudou em 26/12/2026): no `develop` até 06/01, antes da subida de 08/01. Se apertar, a 19a vem primeiro; os dias sem aula precisam estar no ar até 05/02, antes do Carnaval.
- **LGPD:** a mensagem de cobrança vai para o responsável, no caso de menor, e não cita outro aluno.
