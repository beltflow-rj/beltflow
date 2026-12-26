# Sprint 20 — O aplicativo da academia e os avisos no celular (plano)

> 26/12/2026. Ideia do fundador: "teria a logo da academia, o nome (...) a gente não vai criar um aplicativo por academia, não, já tem a BeltFlow (...) e aí a gente usa a notificação no celular, em vez de pegar o WhatsApp". E o foco: "o professor receberia o aviso que aquele aluno atrasou (...) vai abrir o WhatsApp já com a mensagem pronta, e aí ele mesmo já envia". **Aprovado em 26/12/2026** ("Show, gostei da ideia"), com o preço da personalização confirmado por ele: A7 e A8. As outras recomendações foram entendidas como aceitas, e isso foi dito a ele. Nada foi construído.

## A ideia
Um sistema só, a BeltFlow, que se instala no celular com **o ícone, o nome e a cor de cada academia**. A equipe BeltFlow configura, o mestre manda um link no grupo, e o aluno instala pelo navegador, sem loja. Os avisos chegam como notificação, com o nome da academia.

## 20a — O aplicativo da academia
| # | O quê | Pronto quando |
|---|---|---|
| 1 | **Aparência do aplicativo,** na Plataforma: nome curto, ícone a partir do logo, cor e uma prévia de como fica no celular | A equipe configura uma academia em 5 minutos. Sem configurar, vale o ícone da BeltFlow |
| 2 | **Instalável por academia:** cada uma tem o próprio endereço, nome e ícone, e abre direto no portal dela | Duas academias no mesmo celular viram dois ícones diferentes |
| 3 | **Página "Baixe o aplicativo"** da academia, com o passo a passo para iPhone e Android e o QR Code para o mural do tatame | Uma mãe instala sozinha em até 1 minuto |
| 4 | **Mensagem pronta** para o mestre colar no grupo | Um toque para copiar |
| 4b | **O pedido de material** ao mestre: logo em boa qualidade, nome curto do aplicativo, cor e quem aprova | Uma mensagem só, com o que falta marcado na Plataforma |
| 4c | **Personalização na primeira fatura** da academia, como valor único, com motivo | R$ 179,90 no primeiro mês e R$ 79,90 nos outros, sem mexer na mensalidade |

## 20b — As notificações
| # | O quê | Pronto quando |
|---|---|---|
| 5 | **Quem atrasou, para quem dá baixa:** o dono, o financeiro e os professores liberados recebem um aviso por dia, "2 mensalidades atrasaram. Toque para ver". O toque abre a lista, com o WhatsApp e a mensagem prontos em cada aluno | Do aviso à mensagem enviada em até 3 toques. Quem pagou some da lista. O professor não liberado não recebe |
| 6 | **Permitir avisos:** o aluno ou responsável liga dentro do aplicativo e escolhe quais quer | Desligar vale na hora. Sair da conta desliga aquele aparelho |
| 7 | **Avisos do aluno e do responsável:** mensalidade vence em 2 dias, mensalidade em atraso, recado novo no Mural, dia sem aula, e faixa ou grau novo | Cada um sai uma vez só. Quem pagou, saiu ou perdeu o vínculo não recebe |
| 8 | **A academia escolhe** quais avisos ligar, e vê quantas pessoas têm o aplicativo e quem não tem | O mestre sabe para quem ainda precisa mandar WhatsApp |
| 9 | **E-mail de reserva** para quem não ligou as notificações | Só lembrete de mensalidade e dia sem aula |

## 20c — Recado para o aluno
| # | O quê | Pronto quando |
|---|---|---|
| 10 | **Recado para o aluno,** na ficha: o professor escreve, e o aluno (ou o responsável do menor) lê no aplicativo e recebe um aviso | Fica separado das observações da equipe, que continuam internas. Antes de enviar, a tela mostra quem vai ler |

Pede migration (aparelhos, preferências e registro de envio) e uma tarefa agendada. Não pede servidor novo, chip nem conta da Meta.

## Regras
- **Na tela bloqueada não aparece nome de criança nem valor:** "Uma mensalidade vence em 2 dias. Toque para ver."
- **As observações que já existem nunca aparecem para o aluno.** O recado é um campo novo, sem passar nada de um para o outro.
- Os avisos do aluno só vão para quem tem conta no portal: aluno adulto e responsável legal conferido.
- Horário: das 9h às 20h, no fuso da academia.
- Muda a D-S8-4 ("nenhuma mensagem sai sem a pessoa apertar enviar") **só para estes avisos**. WhatsApp continua com um toque.

## Escolhas para você
| | Pergunta | Recomendo |
|---|---|---|
| A1 | O nome da BeltFlow aparece no aplicativo da academia? | Pequeno, no rodapé: "Feito com BeltFlow". Cada aluno vira propaganda |
| A2 | Quem configura o ícone e o nome? | A equipe BeltFlow, como no site. O dono aprova antes de publicar |
| A3 | O aviso de atraso vem ligado? | Não. A academia liga quando a baixa dos pagamentos estiver em dia, senão cobra quem já pagou |
| A4 | A equipe da academia também usa o ícone dela? | Sim, o mesmo aplicativo |
| A5 | E-mail de reserva? | Sim, para quem não ligou as notificações |
| A6 | Quem escreve recado ao aluno? | Dono, administrador e professor. O aluno não responde por ali: evita virar outro chat |
| A7 | Quanto custa a personalização? | **R$ 100, uma vez só,** no plano de R$ 79,90. Grátis nos de R$ 149,90 e R$ 299,90, para puxar a academia para cima, e grátis no piloto. **Confirmado pelo fundador** |
| A8 | E quem não quer pagar por ela? | Usa o aplicativo com o ícone e o nome da BeltFlow, com os mesmos avisos. **Confirmado:** "ninguém deixa de fechar por causa dos R$100" |
| A9 | Entra antes do piloto? | Sim, logo depois da 19. É o que mais ajuda a vender. **Mas não atrasa o primeiro dia (18/01):** se não estiver pronta e testada até 06/01, entra na semana de 25/01 |

## Limites
- **Não fica na App Store nem na Play Store.** Na loja, o ícone seria o mesmo para todas as academias; um por academia pediria uma publicação para cada.
- **iPhone:** precisa do iOS 16.4 ou mais novo, instalado na tela inicial, e a pessoa tem de tocar em "Permitir". Sem isso, não chega aviso.
- **Quem não instala não recebe:** para esses ficam o e-mail e o WhatsApp com um toque.
- **Trocar o ícone depois** pode não mudar em quem já instalou. Por isso o dono aprova antes.

## Primeiro passo, antes de construir tudo
Uma prova pequena em celulares de verdade, um iPhone e um Android: dois ícones de academias diferentes e uma notificação recebida. **Preciso do seu celular por 10 minutos.** Se algo não funcionar como descrito, o plano volta para você.
