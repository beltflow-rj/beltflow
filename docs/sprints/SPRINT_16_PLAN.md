# Sprint 16 — Do cadastro ao portal (plano)

> 24/12/2026. **Aprovado pelo fundador em 24/12/2026, com as cinco recomendações ("Aprovo com todas").** Contrato: `docs/sprints/sprint-16/CONTRACT.md`. Três consertos com data marcada no piloto, estudados no código por quatro agentes e conferidos por um quinto. **Sem mudança no banco nem na nuvem.** Três construtores em paralelo, um por parte, depois que a Sprint 15 entrar no `develop`. O estudo inteiro, com arquivo e linha, está em `docs/sprints/sprint-16/STUDY.md`.

## Para quê
Três cenas do piloto, com nomes inventados:

- **06/02, a planilha entra.** Carla e Jorge são de famílias diferentes, mas estão com o mesmo e-mail. O app junta os dois num só, sem avisar, e o telefone do Jorge se perde. Em março, a cobrança do filho dele abre no WhatsApp da Carla.
- **17/02, o Wi-Fi do tatame cai.** O professor marca oito alunos sem sinal. A internet volta, mas as marcações ficam paradas até alguém tocar em "Tentar todas". Quem fecha com pressa, mesmo com o aviso na tela, dá falta a quem treinou.
- **22/02, o portal abre.** Para convidar 24 crianças, o mestre abre 24 fichas. A mãe que entra antes de ele conferir o vínculo não vê nada, e nenhuma tela avisa que ela está esperando.

**Um erro que já existe:** se o celular do professor ficou com uma marcação sem confirmar e a página recarrega, ela pode passar por cima do que outra pessoa marcou depois. O conserto disso entra primeiro.

## O que entra
1. **Chamada sem sinal.** Quando a tela volta a conseguir falar com o banco, manda sozinha o que ficou sem resposta. **Trava:** só sai sozinha a marcação de um aluno que ninguém mudou nesse meio tempo; nos outros, a tela mostra o que está no sistema e pergunta. "Fechar chamada" manda antes o que falta.
2. **Planilha com e-mail repetido.** A prévia mostra quem fica e quem não entra, com o número das linhas, e diz como corrigir. Vale também para dois alunos adultos com o mesmo e-mail. Entram juntos dois defeitos da mesma família: telefone com ramal, que hoje vira outro número, e responsável de aluno com 18 anos ou mais, que some sem uma palavra.
3. **Convidar para o portal.** Uma tela em Alunos, por turma, com um cartão por pessoa: quem está sem e-mail, quem falta conferir, quem falta convidar, quem já entrou. O convite abre o WhatsApp com o texto pronto, e quem manda é a pessoa. A Visão geral avisa quando alguém entrou e espera a conferência.
4. **Papéis do piloto:** roteiro do cadastro, guias impressos e as três linhas do inventário que mudam, com os anexos do advogado refeitos antes de 04/01.

## Decisões para o fundador
| # | Pergunta | Recomendação | Alternativa |
|---|---|---|---|
| D-S16-1 | Quem só treina em alguns dias leva falta nos outros. O que fazer? | **Perguntar ao mestre até 18/01** (a folha já pergunta). Se os alunos têm dias certos, cadastrar uma turma para cada grupo de dias: o app já aceita, e a frequência sai certa | Dias de treino na ficha de cada aluno. Muda o banco e o inventário; vale a pena se houver mais de três combinações na mesma turma |
| D-S16-2 | Convidar o responsável antes de conferir o vínculo? | **Conferir primeiro**, a partir de 15/02, na porta do treino. Quem entra já vê o filho. Custo: com pressa, alguém pode dizer que conferiu sem conferir | Qualquer ordem. A pessoa entra, vê uma tela de espera e procura o mestre |
| D-S16-3 | O celular sem sinal e outra pessoa marcaram o mesmo aluno de jeitos diferentes. Qual vale? | **A que já está no sistema.** A tela do professor pergunta, e um toque troca. Chamada fechada nunca muda sozinha | A última a chegar, como hoje |
| D-S16-4 | Guardar as marcações no celular mesmo depois de fechar o app? | **Agora não.** Deixaria dado de aluno no aparelho; ver antes como é a internet no tatame | Guardar por até 12 horas. Muda o que o advogado recebe |
| D-S16-5 | E se o mestre só souber a frequência de antes em alunos por aula? | **Dividir pelos matriculados na turma:** 15 de 30 dá 50%. É a conta que o BeltFlow faz | Deixar vazio, como você aprovou na Sprint 12. Em 15/03 a frequência aparece sem o antes |

## Critérios de aceitação
**Chamada**
- Celular sem internet, oito alunos marcados, internet de volta e a chamada na tela: as oito ficam salvas em até um minuto, sem tocar em nada, uma vez cada.
- A marca Falta sem sinal; B marca Presente no mesmo aluno; o sinal de A volta: continua Presente, e a tela de A pergunta. O mesmo quando a página de A recarrega.
- Chamada fechada ou aula cancelada nesse meio tempo: nada muda sozinho.

**Planilha**
- Duas crianças com responsáveis diferentes e o mesmo e-mail: a prévia cita as duas linhas, e a ficha gravada é igual ao que a prévia mostrou.
- "Maria Souza" e "MARIA SOUZA" não geram aviso; "Maria de Souza" gera, e a frase diz que, se for a mesma pessoa, pode importar.

**Convite**
- Cada pessoa aparece uma vez por turma, e irmãos ficam no mesmo cartão. **Se o parentesco é diferente entre as crianças, a pergunta é uma por criança.** É a segunda barreira: se o aviso da planilha for ignorado, ninguém vê o filho de outra família.
- Quem foi conferido antes de aceitar entra e já vê o filho, provado com uma conta nova.
- No limite de 30 convites por hora, a tela diz a hora em que volta, e nenhum convite aberto é derrubado.
- Professor, financeiro e outra academia não veem a tela.

**Tudo:** nada é enviado nem mudado sozinho, fora a marcação do próprio professor. Testado no computador e no celular, nas três versões visuais.

## Riscos
- **A chamada é a parte mais testada do app.** Primeiro a trava, com o teste que falha sem ela; o reenvio vem depois. Um construtor só nela.
- **Wi-Fi ligado sem internet** pode demorar mais que um minuto: medir num celular de verdade antes de prometer.
- **Falta de e-mail é o que mais segura o portal.** A mensagem ao mestre e a folha já pedem um e-mail por pessoa.
- **Quem importa em 06/02 é a BeltFlow, e não o mestre.** Apareceu o aviso, para e pergunta a ele antes de importar.

## Se apertar, sai nesta ordem
O atalho na página da turma e o aviso nos formulários; depois a tela de convites inteira, porque convidar pela ficha já funciona; por último, o reenvio sozinho. A trava da chamada e o aviso da planilha ficam.

## Fora
Enviar convite sozinho (WhatsApp automático está em stand-by), conferir a turma inteira de uma vez, modo offline, reconhecer responsável sem e-mail e completar e-mails reenviando a planilha.
