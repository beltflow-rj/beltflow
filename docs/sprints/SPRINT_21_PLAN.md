# Sprint 21 — O pacote de vendas (plano)

> 26/12/2026. Pedido do fundador: "oque falta ser construido pra concluir a ferramenta 100% e a gente poder comercializar?" e "para nós da BeltFlow recebermos pagamento da mensalidade da ferramenta vamos usar a stripe". Inclui a antiga Sprint 09b. **Espera a aprovação dele.** Nada aqui foi construído.

## O que muda para você
Hoje a academia só paga por Pix combinado, a equipe BeltFlow dá baixa à mão, a página inicial diz "em fase piloto" e você descobre um erro quando o mestre liga. Com o pacote:
1. a academia vê os preços na página da BeltFlow e chama você;
2. o dono aceita o contrato dentro do app;
3. a fatura do mês sai sozinha, ele toca em **Pagar**, e a baixa entra sozinha;
4. você recebe um e-mail quando algo quebra ou sai do ar.

## O que já existe (não refazer)
Planos, teste de 14 dias, faturas, desconto com data de fim, suspensão com motivo, tela da assinatura para o dono e números da Plataforma (Sprint 09a). A baixa manual **continua** como reserva.

## 21a — Saber do erro antes do mestre (primeiro, antes da subida de 08/01)
| # | O quê | Pronto quando |
|---|---|---|
| 1 | **E-mail quando o sistema dá erro:** a academia, a tela, o tipo e o código do erro. Nunca nome de aluno, valor ou texto digitado | Um erro provocado chega ao seu e-mail. O mesmo erro repetido 100 vezes manda um e-mail por hora, e não 100 |
| 2 | **Vigia de fora:** a cada 15 minutos, das 6h às 23h, confere se o app e o banco respondem | Com o app desligado de propósito, o e-mail chega. Quem está fora do ar não consegue avisar sozinho, por isso o vigia fica fora |
| 3 | **E-mail quando alguém escreve no "Fale com a BeltFlow"**, com a academia e o link, sem o texto | A mensagem fica salva mesmo se o e-mail falhar |

Sem a chave do Resend, os itens 1 e 3 ficam desligados e o resto funciona. O vigia (item 2) pede um repositório público pequeno, sem segredo nenhum. O GitHub pode atrasar a conferência em horário cheio.

## 21b — Contrato aceito no app
| # | O quê | Pronto quando |
|---|---|---|
| 4 | **Contrato da assinatura,** em rascunho para o advogado: preço, vencimento, atraso, cancelamento, dados e o que não é prometido | O texto dele entra no app como versão 1 |
| 5 | **O dono aceita dentro do app.** Fica gravado quem, quando e qual versão, com o texto exato | Ninguém apaga nem muda o registro. O dono baixa a cópia. Só o dono aceita |
| 6 | **Versão nova pede aceite novo,** com o que mudou | A Plataforma mostra quem aceitou qual versão |

## 21c — Cobrança pela Stripe
| # | O quê | Pronto quando |
|---|---|---|
| 7 | **As faturas do mês saem sozinhas,** pela mesma função de hoje | Rodar duas vezes não duplica. Piloto, suspensa e encerrada não recebem |
| 8 | **R$ 100 da personalização** numa linha da fatura, uma vez só por academia, no plano de R$ 79,90 | R$ 179,90 no primeiro mês e R$ 79,90 nos outros. O banco recusa a segunda |
| 9 | **Botão Pagar,** só para o dono: abre a página da Stripe, com Pix ou cartão, no valor que falta | A baixa entra sozinha. O cartão nunca passa pelo app nem fica guardado nele |
| 10 | **Aviso da Stripe conferido:** assinatura do aviso, repetido, fora de ordem e valor diferente | Aviso falso é recusado, repetido não soma duas vezes, e valor diferente vai para uma lista de conferência |
| 11 | **Pagou duas vezes** (Pix na mão e cartão na tela) | Aparece na Plataforma para você devolver pelo painel da Stripe. O app não devolve dinheiro |
| 12 | **Lembrete por e-mail ao dono:** fatura nova, vence em 2 dias e atrasada | Cada um sai uma vez. Quem pagou não recebe |
| 13 | **Cartão automático todo mês,** se o dono ligar | Ele desliga quando quiser. Cartão recusado avisa o dono e não suspende ninguém |

A fatura do app continua sendo a verdade, e a Stripe só cobra o valor dela. Assim não pagamos a taxa extra do módulo de assinaturas da Stripe nem ficamos com duas contas para comparar. **Primeiro tudo no ambiente de teste da Stripe.** Cobrança de verdade só com o seu "pode".

## 21d — Página de vendas
| # | O quê | Pronto quando |
|---|---|---|
| 14 | **Página inicial nova:** o que resolve, telas de verdade com dados fictícios, preços, perguntas frequentes e a política de privacidade da BeltFlow | Abre bem no celular. Só promete o que existe. Sem depoimento nem número inventado |
| 15 | **Botão "Quero conhecer",** que abre o seu WhatsApp com a mensagem pronta | Um toque. A página não guarda dado de ninguém |

## Quanto a Stripe cobra
Lido nas páginas dela para o Brasil em 26/12/2026. **Confirme na contratação.**
| Mensalidade | No Pix (1,19%) | No cartão nacional (3,99% + R$ 0,39) |
|---|---|---|
| R$ 79,90 | R$ 0,95 | R$ 3,58 |
| R$ 149,90 | R$ 1,78 | R$ 6,37 |
| R$ 299,90 | R$ 3,57 | R$ 12,36 |

- **Quando cai na conta:** Pix em 2 dias úteis; cartão em 30 dias. O primeiro repasse pode demorar mais.
- **Boleto** custa R$ 3,45 cada e não aceita devolução pela Stripe. Fica de fora.
- **Conta:** aceita pessoa física com CPF, sem CNPJ obrigatório, e pede conta corrente no mesmo CPF ou CNPJ. **Se pode vender assim, quem diz é o contador.**
- **Pix que se repete sozinho (Pix Automático):** a documentação diz que existe e não exclui conta brasileira, mas também não confirma. Outra página diz que o Pix no Brasil é só por convite. **Corrige a PG2,** que dizia que não existe. Só o painel da sua conta responde: é a primeira coisa a olhar depois de criar.
- **Se o Pix não for liberado,** a tela oferece só o cartão, e o Pix continua na mão, como hoje.

Fontes: [Pix](https://docs.stripe.com/payments/pix), [formas de pagamento por país](https://docs.stripe.com/payments/payment-methods/payment-method-support), [boleto](https://docs.stripe.com/payments/boleto), [avisos da Stripe](https://docs.stripe.com/webhooks), [taxas](https://stripe.com/br/pricing/local-payment-methods), [repasses](https://docs.stripe.com/payouts) e [abrir conta no Brasil](https://support.stripe.com/questions/brazil-specific-information-to-open-a-stripe-account).

## Escolhas para você
| | Pergunta | Recomendo |
|---|---|---|
| VP1 | **O que muda entre os planos?** Hoje a lista diz que o de R$ 79,90 não tem site, responsáveis, interessados, resultados nem campeonatos, mas **nada é bloqueado**: ele usa tudo | **Tudo em todos os planos, e o preço muda pelo número de alunos** (até 50, 200 e 500). É simples de explicar, é o que o app já faz, e academia com criança precisa dos responsáveis. **Custo:** quem tem até 50 alunos não tem motivo para subir. Bloquear por plano pede mais construção |
| VP2 | Passou do limite de alunos? | Avisa o dono e você, e a troca de plano é combinada. Nunca trava o cadastro |
| VP3 | Como a academia começa? | Fala com você, e a equipe cria o acesso com 14 dias de teste. Sem cadastro automático no começo: você conhece cada cliente |
| VP4 | Quando o contrato é aceito? | No primeiro acesso do dono, antes de cadastrar aluno. **Quem está no piloto continua com o termo assinado** |
| VP5 | Cartão automático (item 13) entra agora? | Sim, por último. Se apertar, sai depois, sem travar a venda |
| VP6 | Atrasou, suspende sozinho? | Não. Avisa os dois, e quem suspende é você, como hoje |
| VP7 | Quem paga os R$ 100 e depois sobe de plano recebe de volta? | Não. Mas se subir **antes** de pagar, a linha sai |
| VP8 | Personalizou depois da primeira fatura paga? | A linha entra na próxima fatura |
| VP9 | O preço aparece na página? | Sim, os três |
| VP10 | Que e-mail recebe os avisos de erro? | O da BeltFlow. Ele fica na configuração da nuvem, nunca no repositório |

## O que depende de você
| O quê | Para quê | Até quando |
|---|---|---|
| Aprovar o plano e as escolhas | Começar | Agora |
| "Pode" para o repositório do vigia | Item 2 | Antes de 08/01 |
| Conta do Resend, com o domínio | Itens 1, 3 e 12 | 29/12, já estava na lista |
| **Contador:** vender com CPF ou CNPJ, e **quem emite a nota fiscal** | Vender | Janeiro |
| Conta da Stripe, só da BeltFlow, e as chaves de **teste**, coladas por você no computador, nunca no chat | 21c | Quando a 21b terminar |
| Advogado: revisar o contrato da assinatura | 21b | Depois de 07/01, quando ele devolver o pacote do piloto |
| O número de WhatsApp das vendas | Item 15 | Com a 21d |

## Ordem
**21a → 21b → 21c → 21d.** Só a 21a entra antes da subida, porque protege o piloto. As outras são construídas em seguida e **só vão para o app do piloto com o seu "pode"**, fora da primeira semana (18 a 22/01). Meta: tudo pronto e testado até **05/02**, para vender a partir da segunda quinzena de fevereiro. A 21a, a 21d e o código da 21b não esperam ninguém; a 21c precisa das chaves de teste.

## Fora deste pacote
- **Nota fiscal automática:** no começo, emitida à mão. Depois se escolhe um serviço.
- Pagamento de aluno pela plataforma (PG1), WhatsApp automático, preço por resultado e cadastro automático de academia.
- Várias unidades, domínio próprio e automações, que o plano de negócio cita no Elite: **não existem e não serão anunciados.**

## Segurança
- Chaves da Stripe só no servidor. A de teste e a de verdade nunca se misturam: o app recusa subir com a trocada.
- O valor vem sempre do banco, nunca da tela. Só o dono paga a fatura da própria academia, com teste negativo entre academias.
- A Stripe recebe o nome da academia, o e-mail do dono e o valor. **Nenhum dado de aluno.** Ela entra no inventário de dados e no contrato.
- Migrations só acrescentam: aceite do contrato, linhas da fatura, avisos recebidos da Stripe e controle de repetição dos e-mails de erro.
- Cada parte passa por revisão independente e pelos dois testes obrigatórios.
