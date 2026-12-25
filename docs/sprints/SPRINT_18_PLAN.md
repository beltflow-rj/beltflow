# Sprint 18 — O primeiro mês sem atrito (plano)

> 25/12/2026. Escolhida e começada pelo Claude com a permissão geral que o fundador deu ao sair ("Você vai ter permissão para tudo. Pode fazer os sprints"). **As escolhas S1 a S6 esperam a confirmação dele.** Tudo vem da fila de `docs/sprints/sprint-17/STUDY.md`, já estudada e conferida no código. Uma migration pequena.

## Por que agora
As Sprints 15 a 17 fecharam o caminho da primeira chamada à primeira cobrança. O que sobrou é o atrito de todo dia: aviso já respondido que não sai da frente, convite que vence antes de a mãe abrir, tela que salva e não mostra, e tela presa quando o Wi-Fi está sem internet. São coisas pequenas, mas que o mestre encontra toda semana. E a cópia de segurança de sexta, com 11 passos à mão, é fácil de pular.

## O que entra
**18a. O dia a dia mais leve (telas)**
1. **Aviso respondido descansa 3 dias.** Depois de "Sim, mandei" ou de registrar o contato, ele vai sozinho para **Lembrar depois**. Volta se nada mudou, e fecha se a pessoa treinou ou pagou, como já é.
2. **Na hora da aula, a chamada vem primeiro.** De 30 minutos antes até o fim da aula, o destaque da Visão geral é **Abrir chamada**; o aviso vira o link menor ao lado.
3. **"Salvo" onde a pessoa está.** Nos formulários compridos, a confirmação aparece à vista, e não só no alto da página.
4. **Tela que não prende.** Sem resposta em 30 segundos, o formulário volta e diz o que fazer. Planilha, fotos e lotes, que demoram de verdade, têm o próprio limite.
5. **Cada um com a sua conta.** Se outra pessoa entrou no aparelho, registrar e estornar pagamento, abrir chamada, aula extra e "Não houve aula" são recusados, com **Entrar de novo**, como já é ao fechar a chamada.
6. **Alunos para completar.** A Visão geral do dono e do administrador diz quantos alunos Ativos estão sem turma ou sem plano, e leva a eles. Quem o professor matricula ficava sem plano até alguém abrir o Financeiro. Achado no uso da Sprint 17.
7. **A busca do Financeiro também acha pelo responsável,** como a tela de vários pagamentos já faz.
8. **Sobras pequenas:** o Cancelar que ainda vale durante o envio em Ações, Campeonatos e Interessados; a pergunta a mais depois de **Marcar todos presentes** com leitura perdida; a mensagem que não diz de que turma fala; e a frase das aspas na planilha.

**18b. O convite do portal vale 30 dias** (migration). O da equipe continua em 7. O link continua funcionando uma vez só, e só para quem confirma o e-mail do cadastro.

**18c. A cópia da semana num comando só** (`npm run cloud:weekly`), no terminal do fundador: confere o que precisa, copia, sai da conta também quando algo falha, testa a cópia, anota o resultado e oferece apagar as de mais de 30 dias. Não muda o app.

## Escolhas (a confirmar)
| # | Escolha | Alternativa |
|---|---|---|
| S1 | O aviso respondido descansa **3 dias**. Quem passa de 15 dias sem treinar volta antes, como já é | Não descansar, ou 7 dias |
| S2 | Na hora da aula, a chamada fica na frente do aviso. Muda a ordem aprovada na Sprint 08 | Deixar o aviso na frente |
| S3 | O convite do portal vale **30 dias**. Mudam os 7 aprovados na Sprint 07 | 15 dias |
| S4 | Os formulários esperam **30 segundos** pela resposta | 60 segundos |
| S5 | Pagamento com a conta de outra pessoa no aparelho é recusado | Aceitar e registrar em nome de quem está conectado, como hoje |
| S6 | A cópia da semana só apaga pastas que ela mesma criou, e só com um "sim" | Apagar sozinha |

## Critérios de aceitação
- Aviso respondido sai da lista e do número do menu, aparece em **Lembrar depois** com a contagem, volta no prazo e fecha se a causa acabou.
- Às 18h45, com aula às 19h, **Abrir chamada** aparece sem rolar na Visão geral do celular de 320 px. Às 22h, volta a ser o aviso.
- Em Configurações, no celular, tocar em Salvar no fim da página mostra a confirmação sem rolar, com leitor de tela e teclado certos.
- Aluno matriculado pelo professor aparece para o dono em "para completar" e sai quando ganha turma e plano. O administrador não fica sabendo de dinheiro.
- Com o Wi-Fi sem internet, nenhum formulário fica preso mais que o limite dele, e nada entra em dobro quando a pessoa repete.
- Com a sessão de outra conta, nenhum pagamento nem chamada é gravado em nome dela.
- Convite criado agora vence em 30 dias; o de antes continua com a data que tinha; os textos e o guia do portal dizem o prazo certo.
- `cloud:weekly` nunca deixa a conta aberta, recusa a pasta do projeto e a do OneDrive e nunca apaga o que não criou. Ensaiado sem nuvem, com o login simulado.
- Testado no computador, no celular e no motor do Safari, nas três versões visuais, e com duas academias.

## Como construir
Três partes ao mesmo tempo, com arquivos separados, cada uma revisada por quem não a escreveu e corrigida por um terceiro. A 18b entra no `beltflow-dev` antes do merge.

## Fora
Foto na chamada (esperar as primeiras aulas), feriado para todas as turmas, WhatsApp automático (em stand-by), pagamento online (09b) e tudo o que depende do domínio.
