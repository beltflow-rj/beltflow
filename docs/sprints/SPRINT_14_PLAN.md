# Sprint 14 — Mural de recados (plano)

> 24/12/2026. O fundador pediu para seguir construindo sem pedir permissão ("Siga construindo"). Escolhida pelo PRD: o portal do aluno e do responsável prevê **avisos** na fase do piloto, e a Sprint 07 os deixou fora por não haver módulo. As decisões abaixo esperam a confirmação dele.

## Para quê
"Sábado não tem treino", "exame de faixa dia 20", "o Kids mudou de horário". Hoje isso vai para o grupo do WhatsApp e se perde. No mural, o recado fica no portal até o dia em que deixa de valer, e só para quem interessa.

## O que entra
1. **Mural** no menu da academia. Dono e administrador escrevem: título, texto, para quem (toda a academia ou turmas escolhidas) e até quando vale. Podem editar e tirar do mural. Professor e financeiro leem.
2. **Portal:** os recados que valem hoje aparecem no Início do aluno e do responsável, só os da academia toda e os das turmas daquele aluno. Página com todos.
3. **Copiar para o WhatsApp:** o texto pronto para colar no grupo. O BeltFlow não envia nada.
4. Exportação, histórico de alterações e exclusão da academia incluem os recados.

## Decisões (a confirmar)
| # | Decisão | Por quê |
|---|---|---|
| M1 | O nome é **Mural**, e cada item é um **recado** | "Aviso" já é o nome dos itens de Ações |
| M2 | Só dono e administrador escrevem | Fala em nome da academia. Professor por turma pode vir depois |
| M3 | Todo recado tem fim: 7 dias por padrão, até 90 | Mural velho ninguém lê |
| M4 | Só no app, sem e-mail nem notificação | E-mail em massa pede consentimento, domínio e limite próprios |
| M5 | A tela pede para não escrever nome, dinheiro nem saúde de ninguém | Todos os alunos leem |
| M6 | Não mostra quem leu | Seria mais um dado sobre o aluno, sem uso combinado com o mestre |

## Critérios de aceitação
- Recado de turma só aparece para quem está matriculado nela hoje, e para o responsável com vínculo conferido. Outra academia nunca vê, nem pela API.
- Vence no fim do dia escolhido, no fuso da academia; tirado, some na hora.
- Duas pessoas editando: quem abriu antes não grava por cima.
- Academia suspensa lê, e não escreve.
- Texto simples: HTML aparece como texto. Quebras de linha são mantidas.
- pgTAP com negativos entre academias e papéis, sabotagens, unitários, navegador no computador e no celular, e contraste nas três versões.

## Fora
Imagem, anexo, link clicável, agendar para o futuro, resposta, curtida, e recado automático de aula cancelada.
