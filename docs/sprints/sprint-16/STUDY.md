# Estudo da Sprint 16

> 24/12/2026. Material de trabalho de quem constrói: quatro agentes leram o código, sem rodar nada, e um quinto conferiu. O plano é `docs/sprints/SPRINT_16_PLAN.md`; onde os dois divergem, vale o plano, e depois a conferência do fim deste arquivo. Os números de linha são do commit `f133222`.

## Chamada sem sinal

### Como é hoje

Caminhos a partir da raiz do repositório; os arquivos roll-* ficam em src/components/classes/. Li a cópia build60, igual ao repositório de hoje nessa pasta. Nada foi rodado.

O TOQUE. Cada toque aparece na hora, ganha um número de ordem da aba e entra na fila (roll-call.tsx:416-425; roll-store.ts:385-411), que sai por POST (roll-send.ts:46-54). Sem resposta, a linha volta ao que o banco tem e diz "Sem confirmação: Presente.", com Tentar de novo: a marcação pode ter chegado ou não (roll-state.ts:663-665, 717-740 e 1558-1564; roll-row.tsx:308-333). A fila fica na memória da aba, vale 12 horas e some quando a aba fecha (roll-store.ts:362-366; roll-tab.ts:5-6 e 52).

QUANDO O SINAL VOLTA. A tela lê o banco quando a conexão volta, quando a pessoa volta para a aba e a cada 45 s com a chamada aberta (roll-refresh.ts:17 e 89-92; roll-call.tsx:376-396). Se o banco não tem a marcação, a falha continua na linha (roll-state.ts:1011-1020), e nada é mandado de novo. O teste do navegador precisa tocar em Tentar todas (tests/e2e/attendance-mobile.spec.ts:607-611); o roteiro do fundador espera que saia sozinha (docs/TEST_SCRIPT.md:28).

FECHAR COM FALHA. "Confirmar e fechar" só trava com marcação a caminho, não com falha (roll-call.tsx:945 e 1031). Quem fecha assim dá falta a quem treinou (supabase/migrations/20270101000500_attendance_truth.sql:225-238).

"ONLINE" SEM INTERNET. A tela só leva o navegador em conta quando ele diz que NÃO há conexão (roll-refresh.ts:75). Se ele diz que há, a leitura falha em até 10 s e tenta de novo no próximo ciclo (roll-refresh.ts:17-19 e 78-82). A marcação espera 20 s e continua presa no ar (roll-state.ts:259 e 756-794). Enquanto houver uma presa, a tela não lê (roll-refresh.ts:30-32).

O REENVIO PODE PASSAR POR CIMA DE OUTRA PESSOA? PODE. Prova em supabase/migrations/20261222000100_attendance_ordering.sql, a definição em vigor de record_attendance:
- o número de ordem é guardado por aula, aluno e aba (linha 20), e a conferência só olha a mesma aba (147-153);
- passando dela, a gravação troca o que estiver lá, sem olhar quem marcou nem quando (179-186);
- se a primeira tentativa tinha chegado, a repetida é ignorada (150). Se nunca chegou, o reenvio vale como marcação nova.
O teste do banco mostra isso: o professor, com número 1, troca o Presente que o dono gravou antes (supabase/tests/database/20_attendance_ordering.sql:68 e 84-85).

Já acontece hoje sem toque: ao recarregar a página, a fila guardada sai sozinha, sem comparar nada (roll-store.ts:423-446). E Tentar todas manda tudo, sem dizer que outra pessoa mudou algum aluno (roll-state.ts:1533-1538). O motivo escrito na decisão 31, "um reenvio não passa por cima de outro aparelho" (docs/PENDING_DECISIONS.md:59), só vale quando a primeira tentativa chegou.

MESMA ABA. A ordem está protegida: a mais velha que chega depois é ignorada (147-153).

AULA FECHADA POR OUTRA PESSOA. O banco aceita a marcação e troca a falta do fechamento. Ele só recusa aula cancelada, aula futura e professor fora das 48 horas (53-58).

AULA CANCELADA POR OUTRA PESSOA. O banco recusa a marcação (53), e a tela apaga as que estavam paradas (roll-state.ts:972-975; roll-store.ts:375-382). Como ele não viu nenhuma, outra pessoa consegue cancelar a aula (supabase/migrations/20261220000100_classes_attendance.sql:694-696).

### Quem sente

Quarta, 17/02/2027, 19h, Adulto Noite. O professor Rafael marca 12 alunos e o Wi-Fi do tatame cai. Ele marca mais 8, que ficam "Sem confirmação", guarda o celular e dá a aula. Às 20h02 a internet já voltou, mas as 8 continuam paradas, esperando um toque em Tentar todas. Com pressa, ele toca em Fechar chamada e confirma. A Júlia e mais sete, que treinaram, levam falta. Em 22/02 o portal abre, e ela vê a falta.

O caso contrário, na sexta, 19/02: sem sinal, Rafael toca Falta no Pedro, que ainda não chegou. Pedro chega, e o mestre Sérgio marca Presente no computador. Quando a página do celular recarrega, a Falta do Rafael passa por cima, sem aviso. Isso já pode acontecer hoje.

### O menor conserto

A REGRA. Toda vez que a chamada consegue ler o banco, ela manda de novo o que ficou sem resposta. A leitura que deu certo prova que há internet e sessão; o aviso "online" do navegador só adianta a leitura. Sai sozinha só a marcação que:
1. ficou sem resposta (a recusada, não);
2. é Presente, Falta ou Justificada (desfazer e remover avulso continuam no toque);
3. é de um aluno que continua no banco como a tela mostrava na hora do toque;
4. é de chamada ainda aberta.
Vai com o mesmo número de ordem de hoje. A condição 3 é a trava: sem ela, não ligar o reenvio.

LIMITES. Um envio por leitura. Até 5 envios sozinhos por marcação e até 12 horas depois do toque; daí em diante, só no toque. Ler bem e falhar 5 vezes ao gravar não é falta de sinal. O reenvio espera 3 segundos sem toque na lista.

CHAMADA, aviso acima da lista, esperando o sinal: "8 marcações estão sem confirmação. Sem resposta do servidor. Deixe esta tela aberta: o envio recomeça sozinho quando o sinal voltar." O botão Tentar todas continua.

CHAMADA, linha do aluno que mudou nesse meio tempo (ela mostra o que está no sistema): "Sem confirmação: Presente. Este aluno mudou no sistema enquanto você estava sem sinal. Se a sua marcação é a certa, toque em Tentar de novo."

CHAMADA, depois de 5 envios: o texto de hoje, "Não foi possível falar com o servidor. Confira a conexão e tente de novo."

CHAMADA, no lugar de Marcar todos presentes: "Restam 8 marcações para salvar." Hoje esse texto manda tocar em Tentar todas.

FECHAR CHAMADA: ao tocar, a tela lê o banco e manda antes o que falta. Enquanto isso vale o texto de hoje: "Salvando as últimas marcações. Já dá para fechar quando terminar."

VOLTAR PARA A CHAMADA com marcação parada: lê e manda na hora, sem esperar os 45 s.

RECARREGAR A PÁGINA: a fila guardada já sai sozinha hoje e passa a obedecer à condição 3. Para isso, a aba guarda também a marcação que a tela mostrava antes do toque.

GUIA DO PROFESSOR: "Cada toque é salvo sozinho. Ficou sem internet? Deixe a chamada aberta na tela: o que faltou sai sozinho quando ela voltar. Se aparecer Tentar de novo mesmo com internet, toque nele."

ROTEIRO DO FUNDADOR, 3.4: "Desligue a internet do celular, marque dois alunos e ligue de novo, sem sair da chamada. Em até um minuto as duas aparecem salvas, sem tocar em mais nada."

No código: um campo novo em cada falha (o que a tela mostrava no toque), uma função que escolhe o que pode sair sozinho, um método de reenvio na memória da aba e a chamada dele logo depois da leitura (roll-call.tsx:389-394). Sem rota, tabela nem função de banco nova.

### O que já existe e serve

- src/components/classes/roll-refresh.ts:38-61 (fetchRollSnapshot): a leitura do banco que prova internet e sessão
- src/components/classes/roll-refresh.ts:68-102 (watchRoll): os gatilhos prontos, volta da conexão, volta para a aba e a cada 45 s (decisão N4, docs/DECISIONS.md:752)
- src/components/classes/roll-call.tsx:368, 398 e 447 (checkNow): a leitura na hora, que serve para Fechar chamada
- src/components/classes/roll-state.ts:1512-1538 (retriableRows, retryEntry, retryEntries): a mesma marcação com o mesmo número de ordem
- src/components/classes/roll-store.ts:385-411 (enqueue): já tem a linha do aluno na mão (392); é onde se anota o que a tela mostrava
- src/components/classes/roll-store.ts:423-446 (resume): o reenvio depois de recarregar já existe; falta só a comparação
- src/components/classes/roll-tab.ts:52: o limite de 12 horas já decidido para a fila
- supabase/migrations/20261222000100_attendance_ordering.sql:147-153: o banco já ignora a marcação repetida da mesma aba
- tests/unit/support/roll-world.ts:1467-1497: o mundo de teste já tem outro aparelho que marca, arquiva e fecha a chamada
- tests/unit/attendance-roll-refresh.test.ts:40-55: navegador de mentira com conexão e aba à vista
- tests/e2e/attendance-mobile.spec.ts:1398-1456: teste pronto com dois aparelhos na mesma chamada

### Arquivos

- src/components/classes/roll-state.ts
- src/components/classes/roll-store.ts
- src/components/classes/roll-tab.ts
- src/components/classes/roll-call.tsx
- src/components/classes/roll-row.tsx
- tests/unit/attendance-roll-state.test.ts
- tests/unit/attendance-roll-store.test.ts
- tests/unit/attendance-roll-tab.test.ts
- tests/unit/attendance-roll-ui.test.ts
- tests/unit/attendance-roll-model.test.ts
- tests/unit/support/roll-world.ts
- tests/e2e/attendance-mobile.spec.ts
- docs/guides/guia-professor.html
- docs/guides/guia-professor.pdf
- docs/TEST_SCRIPT.md
- docs/legal/DATA_INVENTORY.md
- docs/legal/lawyer/3-inventario-de-dados.docx
- docs/ARCHITECTURE.md
- docs/DECISIONS.md
- docs/CHANGELOG.md
- docs/PROJECT_MEMORY.md

### Banco

A trava fica na tela: ela acabou de ler o banco e só manda de novo o que ninguém mudou. O banco já recusa a aula cancelada e já ignora a marcação repetida da mesma aba. Sobra uma janela de cerca de um segundo entre ler e gravar. Para zerá-la, o banco teria de comparar o valor esperado antes de trocar, e isso pede migration e o "pode" do fundador para o beltflow-dev. Só vale a pena se o histórico do piloto mostrar uma troca assim.

### Termos e inventário

Sim, uma frase do inventário. A aba passa a guardar também a marcação que a tela mostrava antes do toque, para o reenvio depois de recarregar não passar por cima de outra pessoa. Muda a linha "Marcações da chamada ainda não confirmadas" (docs/legal/DATA_INVENTORY.md:277). O tipo de dado, a aba, as 12 horas e o "Sair" que apaga continuam iguais. O anexo 3 do advogado é gerado desse arquivo (docs/legal/lawyer/build.mjs:321-322) e precisa ser refeito antes de 04/01. O termo do piloto, o texto do portal e o do site não mudam. Se for melhor não tocar no inventário agora, o reenvio com a tela aberta funciona do mesmo jeito, mas recarregar a página continua podendo passar por cima, como hoje.

### Perguntas

- **O celular sem sinal e outra pessoa marcaram o mesmo aluno. Qual vale quando o sinal volta?** Recomendado: Fica a que já está no sistema, e a tela do professor pergunta. Um toque em Tentar de novo troca. Alternativa: Vale a que chegar por último, como hoje em Tentar todas e ao recarregar a página. Motivo: O celular não sabe quem marcou por último. Uma marcação das 19h05 não pode apagar sozinha a correção das 19h20. A decisão 31 já prometia que o reenvio não passa por cima de outro aparelho, e hoje isso só é verdade quando a primeira tentativa chegou.
- **A chamada foi fechada antes de as marcações do celular chegarem. Elas entram sozinhas?** Recomendado: Não. As linhas mostram a falta e pedem um toque em Tentar todas. Alternativa: Entram sozinhas e trocam a falta por presença. Motivo: Quem fechou viu o número de faltas, e chamada fechada já conta na frequência: não deve mudar sem alguém confirmar. O professor ainda corrige por 48 horas.
- **Guardar as marcações no celular mesmo depois de fechar o app?** Recomendado: Agora não. Perguntar ao mestre em 18/01 como é a internet no tatame e olhar se acontece na primeira semana. Alternativa: Guardar no aparelho por até 12 horas. Precisa entrar no inventário que vai ao advogado em 04/01. Motivo: Deixaria dado de aluno no celular do professor depois de fechar o app. E falta saber se é preciso: a folha impressa da conversa não pergunta da internet, embora docs/PILOT.md:2 mande perguntar.

### Critérios

- Celular sem internet, 8 alunos marcados, internet religada sem tocar em nada e com a chamada na tela: as 8 ficam salvas em até 1 minuto, uma vez cada.
- Celular que se diz conectado, mas sem internet: o envio recomeça quando a leitura do banco volta a funcionar, sem depender do aviso do navegador.
- Sem sinal, A marca Falta; B marca Presente no mesmo aluno; o sinal de A volta: o banco continua com Presente, e a tela de A explica e oferece Tentar de novo.
- O mesmo vale quando a página de A recarrega.
- Correção da própria pessoa sai sozinha: Presente já salvo, Falta tocada sem sinal, ninguém mexeu no aluno.
- Chamada fechada por outra pessoa nesse meio tempo: nada muda sozinho, e Tentar todas troca as faltas com um toque.
- Aula cancelada nesse meio tempo: nada é gravado, nem se ela for reaberta depois.
- Fechar chamada com a internet de volta e marcações paradas: elas são salvas antes, e quem foi marcado não leva falta.
- Desfazer marcações, Remover avulso e marcação recusada não saem sozinhos com a chamada na tela. Depois de 5 envios sem resposta, só no toque.
- Com toques seguidos na lista, o reenvio espera 3 segundos de pausa.
- O teste de modelo da chamada ganha a regra: o reenvio sozinho nunca troca o que outro aparelho gravou e a leitura já mostrava. Desligar a trava faz o teste falhar.
- Testado no celular, no Chrome e no motor do Safari, e o passo 3.4 do roteiro do fundador passa sem tocar em mais nada.

### Riscos

- Entre ler e gravar sobra uma janela de cerca de um segundo. Se outra pessoa marcar o mesmo aluno bem aí, vale a que chegar por último, como dois toques juntos hoje. A troca fica no histórico de alterações.
- Wi-Fi fraco com requisição presa: enquanto o navegador a segura, a tela não lê nem reenvia, e isso pode levar minutos. Já é assim hoje, e a tela diz.
- Cada linha com falha tem um botão a mais; quando as falhas somem, a lista sobe. Sem a pausa de 3 segundos, o próximo toque pode cair no aluno errado.
- Cinco testes do navegador contam com a falha parada depois de religar e vão mudar (tests/e2e/attendance-mobile.spec.ts, os que começam em 386, 577, 647, 766 e 887). Ali está a maior parte do trabalho.
- É a parte mais delicada do app: primeiro a regra no teste de modelo, depois a tela.
- Sessão encerrada no meio: a leitura falha, nada sai, e o aviso continua falando em sinal. Tocar em Tentar de novo mostra Entrar de novo.
- O guia do professor é impresso: o texto novo precisa estar pronto antes do treino de 12/02.

### Fora

- Abrir ou fazer a chamada sem internet (modo offline): espera a conversa com o mestre (docs/sprints/SPRINT_03_PLAN.md:18).
- Guardar as marcações depois de fechar o app: é a terceira decisão.
- Reenviar com a chamada fora da tela: o aviso no topo já chama de volta, e agora basta entrar, sem tocar em mais nada.
- Cortar no navegador a requisição presa depois de um tempo: só se um teste num celular de verdade, com Wi-Fi sem internet, mostrar espera longa.
- O banco comparar o valor esperado antes de gravar: pede migration.

### Sem prova

Tudo veio de leitura do código; não rodei nada. Não medi num celular quanto tempo o Chrome e o Safari seguram uma requisição presa, nem se o aviso "online" chega sempre. A janela de cerca de um segundo é estimativa. Não confirmei se a lista sobe debaixo do dedo no iPhone quando as falhas somem; a pausa de 3 segundos é prudência. Os números 5 envios e 3 segundos são proposta minha, sem medida. Não sei como é a internet no tatame desta academia. O tamanho "pequeno" vale para o código; os testes pesam mais que ele.

## E-mail repetido na planilha

### Como é hoje

Base dos caminhos: . "SQL" é supabase/migrations/20270101001100_import_classes_plans.sql, a versão em vigor de import_students (nenhuma migration posterior a recria). "TELA" é src/components/import/student-import-flow.tsx. "REGRAS" é src/lib/import/students.ts. Tudo por leitura; nada foi executado.

1. DOIS RESPONSÁVEIS DIFERENTES, MESMO E-MAIL, NA MESMA PLANILHA
- Com e-mail, a chave do responsável é só o e-mail. Sem e-mail, é nome + telefone (SQL:502-503).
- A segunda linha acha a primeira no mapa e não cadastra ninguém: o insert só roda sem id (SQL:504 e 535-541). O nome e o telefone do segundo não ficam em tabela nenhuma. O registro da importação só guarda contagens (SQL:600-603).
- O aluno é ligado ao primeiro com o parentesco do segundo, e o primeiro vira responsável legal dele (SQL:485 e 542-543). A ficha passa a dizer "Carla Prado, Pai".
- Nenhum aviso sai. A nota "já cadastrado" só vale para quem estava na academia antes (SQL:505-513). Dentro do arquivo, a marca é existing=false (SQL:540 e 545-547).
- A prévia mostra o que está na planilha: nome e contato vêm da linha (REGRAS:1167-1185, TELA:803-807), com o rótulo "Será criado" (REGRAS:833). Depois de gravar, "Linha por linha" repete o nome errado com "Criado" (TELA:1450-1452).
- O próprio código diz que isso não pode acontecer ("sem nunca juntar dados de duas pessoas", REGRAS:342-343; docs/DECISIONS.md:616), mas só cuida das colunas da mãe e do pai.
- Testes: há o de irmãos com o mesmo responsável (supabase/tests/database/42_student_import.sql:160-162) e o de quem já estava cadastrado com outro nome (45_pilot_review_fixes.sql:201-223). Não achei teste de dois nomes no mesmo arquivo.

2. AS VARIAÇÕES
- Irmãos, mesmo responsável escrito de dois jeitos ("Maria Souza" e "Maria de Souza"). Com e-mail: uma ficha só, com o nome da primeira linha. Está certo, mas a prévia mostra o segundo jeito. Sem e-mail: nome diferente é outra chave, e a mesma pessoa vira duas fichas (SQL:503).
- Mesmo nome e e-mail, telefones diferentes: vale o da primeira linha, sem aviso. Se a primeira está sem telefone, o da segunda também se perde (SQL:534-544). O cadastro manual completa o telefone vazio (20270101000900_people_records.sql:73-74); a importação não.
- Responsável que já estava cadastrado: a ficha é reaproveitada e não muda. O rótulo diz "com o responsável que já está cadastrado" (REGRAS:829-832), mas o nome e o telefone na linha são os da planilha (TELA:803-807). Se o parentesco é avó ou "outro", nem o rótulo fala, porque a nota já foi ocupada (SQL:490 e 513).
- Criança que já estava cadastrada: o responsável da planilha não é usado (a parte dele está só no caminho de quem entra agora, SQL:481-549). Depois de importar, corrigir a planilha e reenviar não conserta.
- Aluno adulto e responsável com o mesmo e-mail: nada se mistura. A busca é só na tabela de responsáveis (SQL:506-509), e as duas fichas ficam como na planilha. No portal, a mesma conta pode ser aluno e responsável, porque a trava é por tabela (20270101000800_access_and_invites.sql:361-362 e 370-371). O pai que treina funciona: não precisa de aviso.

3. O QUE ISSO CAUSA DEPOIS
- Falta e cobrança do menor vão para o responsável legal da ficha (20261228000400_actions_review_fixes.sql:229-237; texto em src/lib/actions/messages.ts:75-76): a mensagem de uma família abre no WhatsApp da outra.
- No portal, a pessoa errada vê a criança se alguém confirmar o vínculo sem reparar no nome (20270101000800:462-471).
- Se o e-mail repetido é o de acesso do mestre, o BeltFlow entende que as crianças são filhas dele: ele não confirma a faixa delas (20261226000300_portal_review_fixes.sql:76-80 e 20270101001000_starting_belt_batch.sql:405) nem confere o vínculo (20270101000800:427-431).
- Consertar por "Editar" piora: os dados valem para todos os alunos ligados àquele responsável (src/app/app/[academySlug]/guardians/[guardianId]/edit/page.tsx:89).

4. OUTROS DEFEITOS DA MESMA FAMÍLIA, PROVADOS PELA LEITURA
a) Aluno de 18 anos ou mais com responsável na planilha: o banco ignora (SQL:366-367; teste em 42_student_import.sql:149-150). A prévia só não mostra (TELA:803), e o aviso de colunas não usadas também não fala, porque a coluna está ligada (REGRAS:417-423). O dado some sem uma palavra.
b) Telefone com ramal: "(21) 3333-4444 ramal 2" vira "(21) 33334-4442". O app junta os dígitos antes de mandar (REGRAS:570-574 e src/lib/students/domain.ts:141-152), e 11 dígitos passam. O banco recusaria a letra (SQL:340 e 385), mas nunca a vê, embora docs/DATABASE.md:758 prometa que "nada é apagado em silêncio". A prévia mostra o número trocado, sem marca.
c) Responsável só com telefone vira outra ficha a cada envio: a busca na academia só acontece com e-mail (SQL:505; preso no teste 45_pilot_review_fixes.sql:230-231). O roteiro manda três alunos primeiro e depois todos (docs/ASSISTED_SETUP.md:44), então o irmão que chega no segundo envio duplica o responsável. É decisão tomada (docs/DECISIONS.md:482), mas a prévia não diz.
d) A mesma pessoa com e-mail numa linha e sem e-mail em outra vira duas fichas no mesmo envio (SQL:502-503), sem aviso.

### Quem sente

Sábado, 06/02/2027. A BeltFlow importa a planilha da Maré Alta, 140 alunos (nomes inventados). Na linha 12 está a Lia Prado, 8 anos: responsável Carla Prado, mãe, (21) 99999-0001, familia@exemplo.test. Na linha 57 está o primo dela, Davi Rocha, 10 anos: responsável Jorge Rocha, pai, (21) 98888-0002, com o mesmo e-mail, que quem montou a lista repetiu.

A prévia mostra na linha 57 "Será criado" e "Responsável: Jorge Rocha (pai), (21) 98888-0002". Parece certo, e a importação é confirmada. O que fica na ficha do Davi é "Carla Prado, Pai, Responsável legal", com o telefone da Carla. O Jorge não existe no BeltFlow.

Em 19/02 a planilha é apagada, e não há mais de onde tirar o telefone do Jorge. Em 08/03, com a mensalidade de 05/03 vencida, o botão do WhatsApp em Ações abre a conversa com a mãe da Lia: "Oi, Carla! Aqui é da Maré Alta. A mensalidade de Davi, de R$ 130,00, venceu em 05/03/2027." A Carla fica sabendo da dívida da outra família, e o Jorge não recebe nada. Se o Davi se machucar no treino, o professor também liga para a Carla.

A versão pior: a lista antiga repetia um e-mail só para preencher a coluna, em 40 crianças. As 40 ficam com o mesmo responsável, e 39 nomes e telefones se perdem. Se for o e-mail com que o mestre entra no app, em 12/02 ele não consegue confirmar a faixa de nenhuma delas.

### O menor conserto

Nada muda no banco e nada trava. Antes de mostrar a prévia, o app calcula, com a mesma regra do banco, quem fica e o que se perde. A tela passa a mostrar quem vai ficar na ficha, e não quem está na planilha. Nenhuma decisão muda: o mesmo e-mail continua sendo a mesma pessoa (R10).

O CÁLCULO (arquivo novo src/lib/import/guardians.ts, função pura)
- Conta só a linha que cria um aluno menor e tem e-mail de responsável. Linha com erro, repetida ou de quem já está cadastrado não conta, nem como "a primeira".
- Fica quem já tem ficha na academia com o e-mail (a mais antiga). Se ninguém tem, a primeira linha da planilha.
- Perde-se o nome, quando é outro (sem contar acento, maiúscula e espaço), e o telefone, quando é outro (sem contar o +55). O telefone também se perde quando quem fica está sem telefone.
- O e-mail é comparado sem caractere invisível colado, como o banco faz.

A PRÉVIA NO SERVIDOR (src/features/students/import-actions.ts)
- Havendo linha assim, lê os responsáveis com e-mail da academia. Se a leitura falhar, não mostra a prévia: "Não foi possível conferir os responsáveis já cadastrados. Tente de novo em instantes."

TELA "CONFERIR E IMPORTAR": aviso amarelo, o primeiro da etapa, só quando o nome é outro
"No BeltFlow, o mesmo e-mail é a mesma pessoa. Estes responsáveis da planilha usam o e-mail de outro e não entram:
familia@exemplo.test: fica Carla Prado (linha 12), e não entra Jorge Rocha (linha 57).
Se for a mesma pessoa, pode importar. Se não for, corrija antes de importar: troque o e-mail na planilha, ou apague e deixe só o telefone, e envie de novo."
- Quem já tem ficha: "familia@exemplo.test: fica Carla Prado (já tem ficha na academia), e não entra Jorge Rocha (linha 57)."
- Um item por e-mail. Muitos nomes: três e "mais 36". Muitos e-mails: cinco e "mais 2 e-mails, marcados nas linhas".

NA LINHA DO ALUNO
"Responsável: Carla Prado (pai), (21) 99999-0001, familia@exemplo.test"
Embaixo, com o ícone de aviso que a linha já usa para o grau:
- outro nome: "Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 12."
- outro nome, já cadastrado: "Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, que já tem ficha na academia."
- só o telefone: "O telefone (21) 98888-0002 não entra: vale o da linha 12." Se a linha 12 não tem telefone: "O telefone (21) 98888-0002 não entra: Carla Prado fica como está na linha 12, sem telefone." Se já cadastrada: "O telefone (21) 98888-0002 não entra: a ficha de Carla Prado fica como está."

TELA "IMPORTAÇÃO CONCLUÍDA"
- "Linha por linha" usa as mesmas frases no passado ("não entrou", "era de", "ficou").
- Em Próximos passos, só quando o nome é outro: "1 aluno ficou com um responsável de outro nome, porque o e-mail era o mesmo: Davi Rocha. Se não for a mesma pessoa, na ficha do aluno cadastre o responsável certo, com outro e-mail ou só o telefone, e depois desvincule o outro. Não troque o nome em Editar: ele vale para todos os alunos desse responsável."

"BAIXAR A PRÉVIA" E "BAIXAR O RESULTADO": coluna Motivo, sem nome, e-mail nem telefone de responsável
"O e-mail do responsável é o mesmo da linha 12, e vale o responsável da linha 12." ou "O e-mail do responsável já é de outra ficha da academia, e vale essa ficha."

JUNTO, SE A DECISÃO 3 FOR SIM: na linha do aluno de 18 anos ou mais com responsável na planilha, "Tem 18 anos ou mais: o responsável da planilha não entra."

TEXTO PARA O MESTRE (sem código, pronto antes de 01/02, quando ele começa a juntar os dados)
- docs/ASSISTED_SETUP.md, na mensagem para ele: "Cada e-mail é de uma pessoa só. Se o casal divide o e-mail, ou se você não tem, deixa em branco: basta o telefone."
- docs/ASSISTED_SETUP.md, no passo dos três primeiros alunos: "Se algum dos três tem irmão na planilha, leve o irmão junto."
- docs/PILOT_TRAINING.md:31: trocar "repita o e-mail da mãe ou do pai" por "repita o mesmo responsável, com o e-mail dele".

Se precisar cortar: a parte de quem já estava cadastrado pode sair com a frase sem nome ("este e-mail já é de outra ficha da academia"), sem a leitura nova.

### O que já existe e serve

- Base dos caminhos: 
- src/features/students/repeated-records.ts:66-68: o aviso que o app já dá ao converter um interessado ("O e-mail do responsável já é de X... use outro e-mail ou deixe só o telefone"). Mesmo sentido e mesma saída, para a importação falar igual
- src/lib/students/guardian-messages.ts:34-43 (lostFields): a ideia serve, a função não serve como está. Ela não conta o telefone perdido quando a ficha está sem telefone, porque o cadastro manual o preenche; a importação não preenche
- src/lib/students/domain.ts:278 (nameKey): compara nomes como o banco e tira caractere invisível; serve também para o e-mail
- src/lib/students/domain.ts:217 (phoneHref): dá o mesmo resultado com e sem +55, bom para comparar telefones; formatPhoneBR em 171
- src/lib/students/domain.ts:97 (isMinor) com o dia da academia que a prévia já lê: src/features/students/import-actions.ts:341-344 e 422-428
- src/components/import/import-parts.tsx:39-64 (ImportNote, tom de aviso): o aviso amarelo do alto. Os itens cabem em span com quebra, sem mudar o componente
- src/components/import/student-import-flow.tsx:834-839: o ícone e o estilo do aviso dentro da linha
- src/components/import/student-import-flow.tsx:1094-1096: onde os avisos da etapa já ficam
- src/components/import/student-import-flow.tsx:1189-1201 (discountText): o jeito de citar nomes com "mais N" em Próximos passos
- src/lib/import/students.ts:985-989 (listText) e 1353-1366 (a coluna Motivo dos dois arquivos)
- src/lib/data/students.ts:315-347 (listPhotoTargets): leitura em páginas de 1.000. listGuardians (489-504) para em 500 e findGuardianByEmail (527) busca um de cada vez
- src/features/students/import-actions.ts:379-400 e src/features/students/import-schemas.ts:80: o padrão de "não deu para carregar, tente de novo"
- tests/unit/import-preview.test.ts:28 (previewOf) e tests/unit/student-import-actions.test.ts: os andaimes de teste já prontos

### Arquivos

- src/lib/import/guardians.ts (novo): quem fica, o que se perde e as frases
- src/lib/import/students.ts: importResultCsv recebe o motivo de cada linha
- src/lib/data/students.ts: ler os responsáveis com e-mail da academia, em páginas, do mais antigo ao mais novo
- src/features/students/import-actions.ts: calcular depois da prévia do banco e mandar à tela só o que se perde
- src/features/students/import-schemas.ts: a frase de falha na leitura
- src/components/import/student-import-flow.tsx: aviso do alto, linha do aluno, resultado e Próximos passos
- tests/unit/import-guardians.test.ts (novo)
- tests/unit/import-preview.test.ts
- tests/unit/import-download.test.ts
- tests/unit/student-import-actions.test.ts
- tests/unit/students-dal.test.ts
- tests/unit/pilot-static.test.ts: o arquivo novo entra na lista dos que só importam código do projeto
- supabase/tests/database/61_import_classes_plans.sql: só teste, prende o que o banco faz com o segundo responsável
- tests/e2e/pilot.spec.ts: a ficha gravada igual à prévia
- docs/ASSISTED_SETUP.md e docs/PILOT_TRAINING.md
- docs/DATABASE.md, docs/DECISIONS.md, docs/CHANGELOG.md e docs/PROJECT_MEMORY.md

### Banco

O banco já diz quais linhas entram, e a regra de quem fica é simples e fixa: a ficha mais antiga da academia com o e-mail ou, sem ela, a primeira linha da planilha. O app tem as linhas e pode ler as fichas com a sessão de quem importa (a leitura já é liberada a todos os membros da academia, 20261219000100_students.sql:306-307). Só faria falta migration para o banco devolver o nome de quem fica, preencher o telefone vazio de uma ficha ou reconhecer responsável sem e-mail. Nenhuma das três é necessária para avisar, e cada uma pediria o "pode" do fundador para aplicar no beltflow-dev. O teste novo do banco não muda função nenhuma.

### Termos e inventário

Não. Nenhum termo muda, e nada novo é coletado, guardado ou enviado. O nome e o telefone de quem já tem ficha aparecem só para dono e administrador, que já os veem (docs/legal/DATA_INVENTORY.md:118).

Um cuidado mantém assim: a coluna Motivo dos dois arquivos baixados não leva nome, e-mail nem telefone de responsável. Se levasse, a linha 292 do inventário teria de mudar antes de 04/01, quando o pacote vai ao advogado.

Achado à parte: essa linha 292 já parece incompleta. Ela cita linha, nome, nascimento, resultado e motivo, mas os arquivos também trazem turma e plano (src/lib/import/students.ts:1350-1351). Vale acertar antes de mandar o pacote.

### Perguntas

- **O aviso só avisa, ou trava a importação?** Recomendado: Só avisa: no alto da prévia, na linha do aluno e de novo em Próximos passos. Alternativa: Pedir a marcação "Conferi: é a mesma pessoa" antes do botão Importar. Motivo: Irmãos com o nome do responsável escrito de dois jeitos devem ser o caso mais comum, e neles está tudo certo. Travar faria a pessoa marcar sem ler.
- **"Maria Souza" e "Maria de Souza" com o mesmo e-mail também aparecem no aviso?** Recomendado: Sim, e a frase diz que, se for a mesma pessoa, pode importar. Alternativa: O app ignorar "de", "da", "dos" e nomes do meio. Motivo: O app não sabe quem é quem. Um palpite errado esconde justamente a troca, e ler uma linha a mais custa pouco.
- **Avisar junto quando o aluno tem 18 anos ou mais e a planilha traz um responsável?** Recomendado: Sim, com uma frase na linha: "Tem 18 anos ou mais: o responsável da planilha não entra." Alternativa: Deixar como está, e o dado some sem aviso. Motivo: É o mesmo tipo de defeito, na mesma tela e sem mexer no banco. A regra não muda, só passa a ser dita.
- **Responsável que só tem telefone vira outra ficha a cada envio. Mudar isso agora?** Recomendado: Não. Nos três primeiros alunos, levar os irmãos juntos. Alternativa: Reaproveitar também quando nome e telefone são iguais. Pede migration e o "pode" para aplicar no beltflow-dev. Motivo: A regra "sem e-mail, cria um novo" já foi confirmada em 21/12 (docs/DECISIONS.md:482). Nada se perde: são duas fichas da mesma pessoa, com o telefone certo, e devem ser poucas.

### Critérios

- Duas crianças novas, responsáveis "Carla Prado" e "Jorge Rocha", mesmo e-mail: o aviso do alto cita as duas linhas, a linha do Davi mostra "Responsável: Carla Prado (pai)" com o telefone dela, e diz que Jorge e o telefone dele não entram.
- Depois de importar, a ficha do Davi mostra exatamente o que a prévia mostrou, conferido no navegador.
- Apagado o e-mail da segunda linha e deixado só o telefone, o aviso some e nascem dois responsáveis.
- "Maria Souza" e "MARIA  SOUZA": sem aviso. "Maria Souza" e "Maria de Souza": com aviso, e importar assim cria uma ficha só.
- Mesma pessoa com dois telefones: a linha diz qual não entra, inclusive quando a primeira linha está sem telefone. O mesmo número com e sem +55 não gera aviso.
- Quem já tem ficha na academia com o e-mail e outro nome aparece pelo nome da ficha, também quando o parentesco é avó ou "outro".
- Pai que treina: o mesmo e-mail no aluno adulto e no responsável não gera aviso, e ficam as duas fichas, como hoje.
- Linha com erro, repetida ou de aluno já cadastrado não entra na conta, nem como "a primeira".
- O mesmo e-mail em 40 crianças vira um item só, com três nomes e "mais 36".
- Se não der para ler os responsáveis já cadastrados, a prévia não aparece, e a tela pede para tentar de novo.
- "Baixar a prévia" e "Baixar o resultado" trazem o motivo com o número da linha, sem nome, e-mail nem telefone de responsável.
- Um teste do banco prende a regra que a tela copia: com dois nomes e um e-mail, fica o primeiro, com o parentesco de cada linha, e a chave de aviso vem vazia.
- Só dono e administrador veem, a academia vem do endereço, e responsável de outra academia nunca aparece.
- Conferido no computador, no celular e nas três versões visuais.

### Riscos

- Prazo de verdade: o conserto precisa estar na versão que sobe em 05/02, não em 06/02.
- A regra fica escrita em dois lugares, no banco e no app. Se um mudar sozinho, a prévia volta a enganar. Por isso o teste do banco e o do navegador que compara a ficha com a prévia.
- Alarme falso com a mesma pessoa escrita de dois jeitos. A frase diz que pode importar.
- Quem tem pressa importa mesmo assim. Depois, reenviar a planilha não conserta: resta a ficha de cada aluno, ou desfazer a importação em até 7 dias.
- Quem ficar só com o telefone não recebe convite do portal em 22/02 até ganhar um e-mail próprio.
- Linha com erro só entra na conta no envio seguinte: um aviso novo pode aparecer depois de corrigir a planilha.
- Se alguém cadastrar o mesmo e-mail entre a prévia e a gravação, a linha pode dizer uma coisa e gravar outra. É raro.

### Fora

- Reconhecer responsável sem e-mail por nome e telefone (decisão 4)
- Mesma pessoa com e-mail numa linha e sem em outra: vira duas fichas, mas nada se perde. Deve aparecer como "sem e-mail" na tela de convites por turma, a próxima da fila
- Preencher o telefone vazio de uma ficha que já existe, como o cadastro manual faz: pede migration
- Telefone com ramal, que junta os dígitos e grava outro número: conserto pequeno e separado, em normalizeImportPhone
- Dois alunos adultos com o mesmo e-mail: o segundo convite do portal é recusado (20270101000800_access_and_invites.sql:361-362). Assunto do convite por turma
- Completar o responsável de quem já está cadastrado, e trazer mãe e pai da mesma planilha
- Corrigir na lista, sem voltar à planilha
- Mudar a regra de que o mesmo e-mail é a mesma pessoa

### Sem prova

- Nada foi rodado: tudo é leitura da cópia, inclusive o caso do ramal, que deduzi pela regra dos dígitos.
- Não sei se a planilha do mestre tem e-mail de responsável. Se tiver só telefone, o defeito principal não acontece, e o que pesa é a ficha repetida da decisão 4. Vale perguntar na conversa até 18/01, sem ver dado de aluno.
- Não sei com que frequência o e-mail se repete em planilha de academia. "E-mail repetido só para preencher a coluna" é hipótese.
- A data 08/03 da cena supõe vencimento no dia 5 e o aviso no padrão de 3 dias.
- A quebra dos textos no celular e nas três versões visuais é suposição: não vi a tela.
- Não abri os PDFs dos guias nem os .docx do advogado. Não conferi se a linha 292 do inventário aparece igual no pacote.
- Célula sobrando depois da última coluna do cabeçalho é descartada sem aviso (src/lib/import/csv.ts:154-156). Acho que arquivo salvo pelo Excel ou pelo Google não cai nisso, mas não testei.

## Convite do portal por turma

### Como é hoje

Raiz dos caminhos: . As migrations ficam em supabase/migrations/. Li o código; não rodei nada.

**Como o convite nasce.** Uma pessoa por vez, dentro de uma ficha.
- Aluno adulto: ficha do aluno (src/app/app/[academySlug]/students/[studentId]/page.tsx:617).
- Responsável: página "Editar responsável" (src/app/app/[academySlug]/guardians/[guardianId]/edit/page.tsx:135). Chega-se nela pelo "Editar" da ficha da criança (students/[studentId]/guardians-section.tsx:155).
- Só vale o e-mail do cadastro, e menor é recusado (20261231000100_pilot_readiness.sql:815-826).
- O app não envia nada: mostra o link e a mensagem para copiar (src/components/portal-access/portal-access-panel.tsx:193-229). O texto está em src/features/portal/form-data.ts:46-58. O painel não abre o WhatsApp, embora o link com texto pronto já exista em Ações (src/lib/actions/messages.ts:258-263).

**Quem pode.** Dono e administrador convidam e conferem; o professor só vê a situação (src/lib/permissions/roles.ts:96-98). O banco confere de novo (20261231000100_pilot_readiness.sql:803; 20270101000800_access_and_invites.sql:420).

**Prazo e reenvio.**
- Vale 7 dias e uma vez (20261226000100_portal.sql:46).
- O link aparece só na hora de criar (portal-access-panel.tsx:216-219).
- Com convite aberto, o banco recusa outro (20261231000100_pilot_readiness.sql:828-832): é preciso revogar e convidar de novo (portal-access-panel.tsx:129 e 245-258).
- Vencido: "Convidar" funciona direto (20261231000100_pilot_readiness.sql:834-836).

**Limite de 30 por hora.**
- É por academia, não por pessoa (20261231000100_pilot_readiness.sql:805), e dividido com os convites da equipe (20270101000800_access_and_invites.sql:192).
- A conta é por hora cheia, das 19h às 20h (20261231000100_pilot_readiness.sql:56-61). Tentativa recusada não conta (:82-83).
- Dá para cumprir em lotes sem migration: 100 a 200 pessoas ocupam de 4 a 7 horas cheias, e 30 às 19h50 mais 30 às 20h já funciona.
- A mensagem de hoje erra: "Espere alguns minutos" (src/lib/errors.ts:183), quando pode faltar quase uma hora.

**O que o responsável vê antes da conferência.**
- Aceita, entra e lê "A academia ainda precisa confirmar o seu vínculo" (src/app/portal/page.tsx:34-48; src/components/portal/portal-empty.tsx:50-66). O banco entrega só o nome da academia (20270101000800_access_and_invites.sql:496-507).
- Nada avisa a academia. Procurei verified_at em src: só as duas fichas (src/lib/data/portal-access.ts:138, 168 e 191) e a exportação (src/lib/export/academy.ts:280).

**Conferência.**
- O botão "Confirmar vínculo" está só em "Editar responsável" (page.tsx:176-180), uma vez por filho (src/components/portal-access/guardian-links.tsx:110-124). O roteiro de treino manda procurar na ficha do aluno (docs/PILOT_TRAINING.md:57).
- O banco aceita conferir antes do convite e do aceite (20270101000800_access_and_invites.sql:409-438). O aceite só apaga a conferência feita pela própria conta que aceita (:374-375).

**Filtro "Acesso ao portal".** Olha só a conta do próprio aluno (src/lib/data/students.ts:94-104), e os pendentes são só convites de aluno (src/lib/data/portal-access.ts:206-219). Criança aparece sempre em "Sem acesso", mesmo com o pai já dentro.

**Casos.**
- **Sem e-mail:** o painel manda preencher o cadastro (portal-access-panel.tsx:173-189). Reenviar a planilha não completa e-mail, só turma, plano e faixa (20270101001100_import_classes_plans.sql:403-451).
- **Irmãos:** mesmo e-mail é a mesma ficha de responsável (20270101000900_people_records.sql:58-65; 20270101001100_import_classes_plans.sql:499-511). É um convite só, com uma conferência por filho.
- **Aluno que também é responsável:** a conta pode ser um aluno e um responsável por academia (20261226000100_portal.sql:77-79). São dois convites, com a mesma conta.
- **Dois alunos adultos com o mesmo e-mail:** o cadastro aceita (20261219000100_students.sql:61), mas o segundo aceite é recusado (20270101000800_access_and_invites.sql:361-363).
- **Quem já entrou:** convite novo é recusado (20261231000100_pilot_readiness.sql:827).
- **O próprio mestre:** quem criou o convite não o aceita (20270101000800_access_and_invites.sql:345), e ninguém confere o próprio vínculo (:427-432).
- **Corrigir o e-mail depois:** derruba o convite, desliga a conta e, no responsável, apaga a conferência (aluno: 20261226000300_portal_review_fixes.sql:105-118; responsável: 20270101000800_access_and_invites.sql:388-405). Nenhum dos dois formulários avisa (guardian-form.tsx:57-68; src/components/students/student-form.tsx:264-271).

**Quem pediu.** docs/PILOT_CALENDAR.md:35 (22/02, turma por turma) e docs/sprints/SPRINT_07_PLAN.md:194 ("convidar a turma inteira sem abrir ficha por ficha"). O guia impresso do mestre não ensina a convidar para o portal.

### Quem sente

Segunda, 22/02/2027, 19h. O mestre Rogério abre Alunos no celular para convidar a turma Infantil, de 24 crianças. Filtra "Sem acesso" e vêm as 24, até o Davi, cujo pai já entra no portal desde sábado.

Para convidar a Patrícia, mãe do Theo e da Nina, ele abre a ficha do Theo, toca em Editar no cartão dela, desce até "Acesso ao portal", toca em Convidar, copia a mensagem, vai ao WhatsApp, procura a Patrícia e cola. Repete tudo para a próxima família. A Joana não tem e-mail no cadastro, e ele só descobre ao chegar lá.

Na quarta, a Patrícia escreve: "Entrei, e só aparece que a academia precisa confirmar". O Rogério achava que o convite bastava. A conferência fica naquela mesma página de edição, uma vez para o Theo e outra para a Nina, e nenhuma tela avisou.

### O menor conserto

**Onde mora.** Alunos → **Convidar para o portal** (`/app/<academia>/students/portal`), junto de Importar planilha e Enviar fotos, que já são telas de lote dentro de Alunos. Só dono e administrador; para os outros a página não existe.

##### 1. A tela nova
**Título:** "Convidar para o portal"
**Texto:** "Quem entra é o aluno adulto ou o responsável legal da criança. O BeltFlow não envia nada: você cria o link e manda."
**Turmas em pílulas,** com quantos faltam: "Infantil (8)", "Adulto Noite (12)", "Sem turma (1)". Abre na primeira turma com gente por fazer.
**Resumo:** "Infantil: 24 pessoas. 6 já entraram, 4 com convite aberto, 14 por fazer."
**Limite:** "Ainda dá para criar 22 convites até as 20:00." No teto: "A academia já criou 30 convites nesta hora, o limite. Dá para criar mais a partir das 20:00. Confirmar vínculo continua funcionando."

**Um cartão por pessoa:** nome, "Aluno" ou "Mãe de Theo e Nina" (todos os filhos menores, mesmo de outra turma), o e-mail de quem está por fazer, a situação e **um botão só**.

| Situação | Etiqueta | Botão |
|---|---|---|
| Já entrou, vínculo não conferido | "Entrou, falta conferir" | Confirmar vínculo |
| Responsável por conferir | "Falta conferir" | Confirmar vínculo |
| Conferido, ou aluno adulto | "Sem convite" ou "Convite vencido" | Criar convite |
| Sem e-mail | "Sem e-mail" | Preencher o e-mail |
| Dois alunos adultos com o mesmo e-mail | "Mesmo e-mail de Rita Lima" | Corrigir o e-mail |
| Criança sem responsável legal | "Falta o responsável legal" | Abrir a ficha |
| O e-mail é o de quem está usando | "É você" | Nenhum. "Outra pessoa, dono ou administrador, precisa conferir e convidar." |
| Convite aberto | "Criado em 22/02, vale até 01/03, 19:41" | Criar outro link |
| Tudo certo | "Já entrou" | Nenhum |

- **Grupos:** "Entraram e esperam você" (no alto, da academia toda, qualquer que seja a turma), "Por fazer", "Convite aberto" e "Já entraram" (fechado). *(Depois do uso, "Por fazer" virou "Falta conferir", "Falta convidar" e "Precisa de acerto": vale o contrato.)*
- **Confirmar vínculo** abre no próprio cartão: "Você conferiu pessoalmente quem é esta pessoa, a relação com Theo e Nina e o e-mail patricia@exemplo.com?" Botões **Sim, conferi** e Cancelar. Uma pergunta para os irmãos, um registro por filho.
- **Criar convite** mostra ali mesmo: "Convite criado. Agora mande." com **Abrir WhatsApp** (no número do cadastro, com o texto que já existe) e **Copiar mensagem**. Embaixo: "O link aparece só agora e funciona uma vez, até 01/03, 19:41."
  - Sem telefone: "Sem telefone no cadastro: copie a mensagem e mande por onde preferir."
  - Marcado como "não contatar": "Pediu para não receber mensagens. Entregue o link pessoalmente."
- **Criar outro link** (link perdido) pergunta: "Criar outro link? O de antes deixa de funcionar." Antes de derrubar o antigo, o servidor confere se há vaga na hora.
- A tela nunca diz "enviado": o app não sabe se a pessoa mandou.
- **Aluno que também é responsável:** dois cartões, com a linha "Também é aluno: são dois convites, com a mesma conta."

##### 2. Alunos
- Embaixo do filtro, o link **Convidar para o portal**, para dono e administrador.
- "Sem acesso" passa a trazer só adultos, com a frase: "Criança não tem conta: quem entra é o responsável."

##### 3. Página da turma
Botão **Convidar para o portal**, que já abre naquela turma.

##### 4. Visão geral (dono e administrador, só quando houver)
"2 responsáveis já entraram no portal e esperam você conferir o vínculo." Botão **Conferir agora**.

##### 5. Editar responsável e Editar aluno
Embaixo do e-mail, quando já há convite, conta ou conferência: "Trocar o e-mail tira esta pessoa do portal: será preciso convidar de novo." No responsável, também "e conferir o vínculo outra vez". Quem veio da tela nova para preencher o e-mail do responsável volta para ela ao salvar. O adulto cai na própria ficha, que já tem o botão Convidar.

##### No celular (375 px)
Uma coluna, um cartão embaixo do outro. As pílulas das turmas rolam na faixa delas, e a página não rola para o lado. Botão principal na largura do cartão, com 44 px. O cartão não muda de lugar enquanto o link está à vista. São dois toques, criar e depois abrir o WhatsApp: abrir sozinho depois da resposta do servidor pode ser bloqueado pelo navegador.

##### O limite, sem migration
A tela conta os convites criados na hora cheia, lendo a data de criação nas duas tabelas de convites, que dono e administrador já podem ler. Assim ela mostra quantos faltam e a hora em que volta.

##### Documentos
- Corrigir docs/PILOT_TRAINING.md:57.
- Pôr no guia do mestre o passo "Convidar para o portal".
- Na mensagem que pede a planilha (docs/ASSISTED_SETUP.md:76-79): "Sem e-mail, a pessoa não entra no portal."

**Se apertar,** saem primeiro o botão da turma (3) e o aviso dos formulários (5). A tela, o filtro e o aviso da Visão geral ficam.

### O que já existe e serve

- Criar o convite: src/features/portal/actions.ts:62-98 e a função do banco em supabase/migrations/20261231000100_pilot_readiness.sql:791-847, sem mudança no banco
- Conferir o vínculo: src/features/portal/actions.ts:158-180 e supabase/migrations/20270101000800_access_and_invites.sql:409-438. Repetir a conferência não muda nada (linha 433), então a dos irmãos pode ser refeita sem estrago
- Revogar o convite aberto, para "Criar outro link": src/features/portal/actions.ts:101-122
- Mensagem pronta, com o e-mail escondido e a validade: src/components/portal-access/view.ts:40-54
- Pergunta da conferência: src/components/portal-access/view.ts:125-128 (ganha os nomes dos filhos)
- Link do WhatsApp com texto: src/lib/actions/messages.ts:258-263; textos de "não contatar" e "sem telefone": src/lib/actions/domain.ts:219-224
- Bloco "Convite criado", com copiar: src/components/portal-access/portal-access-panel.tsx:193-221, que pode virar uma peça usada na ficha e na tela nova
- Pergunta em dois passos no próprio lugar: src/components/portal-access/confirm-action.tsx:31
- Situação do acesso (sem acesso, pendente, ativo): src/lib/data/portal-access.ts:37-49
- Modelo da consulta de todos os alunos com o responsável legal: src/lib/data/students.ts:315-347 (Enviar fotos)
- Modelo da página de lote, com 404 por papel e academia suspensa: src/app/app/[academySlug]/students/photos/page.tsx:29-34
- Turmas e quem está treinando: src/lib/data/classes.ts:32-36 e 402-417; leitura em páginas: src/lib/paging.ts:20
- Pílulas que rolam no celular: src/components/actions/filter-nav.tsx:10
- Hora em que o limite volta: src/lib/export/academy.ts:647-654 (falta usar o fuso da academia)
- Modelo do aviso da Visão geral: src/components/leads/home-card.tsx:48-79; modelo da contagem: src/lib/data/portal-access.ts:182-198
- Leitura já liberada para dono e administrador: portal_invitations em supabase/migrations/20261226000100_portal.sql:300-304 (com índice por academia e data na linha 67) e academy_invitations em 20261218000100_foundation.sql
- Dados de demonstração já têm os casos: já entrou, entrou sem conferência, convite aberto, vencido e responsável só com telefone (supabase/seed.sql:624-648)

### Arquivos

- src/app/app/[academySlug]/students/portal/page.tsx (nova)
- src/components/portal-access/portal-people.tsx (nova: a lista e o cartão)
- src/lib/students/portal-people.ts (nova: situação, grupos e textos, sem servidor)
- src/lib/data/portal-access.ts (lista das pessoas, convites da hora, quantos esperam conferência)
- src/features/portal/actions.ts (conferir irmãos com o e-mail visto, criar outro link, link do WhatsApp, hora do limite, atualizar a tela nova)
- src/components/portal-access/view.ts
- src/components/portal-access/portal-access-panel.tsx (separar o bloco do link criado)
- src/app/app/[academySlug]/students/page.tsx (link e frase do filtro)
- src/lib/data/students.ts ("Sem acesso" só com adultos)
- src/app/app/[academySlug]/classes/[classId]/page.tsx (botão)
- src/app/app/[academySlug]/page.tsx (aviso)
- src/app/app/[academySlug]/guardians/[guardianId]/edit/page.tsx
- src/app/app/[academySlug]/guardians/[guardianId]/edit/guardian-form.tsx
- src/app/app/[academySlug]/students/[studentId]/edit/page.tsx
- src/components/students/student-form.tsx
- src/lib/students/domain.ts (o caminho de volta aceita a tela nova)
- src/features/students/actions.ts (volta para a tela nova depois de salvar o responsável)
- tests/unit/portal-people.test.ts (novo)
- tests/unit/portal-actions.test.ts
- tests/unit/staff-portal-access-view.test.ts
- tests/e2e/portal-invites.spec.ts (novo, computador e celular)
- tests/e2e/tap-targets.spec.ts
- docs/PILOT_TRAINING.md
- docs/ASSISTED_SETUP.md
- docs/guides/guia-mestre.html
- docs/guides/guia-mestre.pdf
- docs/legal/DATA_INVENTORY.md
- docs/TEST_SCRIPT.md
- docs/test-data/alunos-ficticios.csv (hoje sem coluna de e-mail: no teste do fundador, todos cairiam em "Sem e-mail")
- docs/DECISIONS.md
- docs/CHANGELOG.md
- docs/PROJECT_MEMORY.md

### Banco

Tudo o que a tela lê já está liberado para dono e administrador, e tudo o que ela grava usa funções que existem: criar, revogar e conferir. O banco já aceita conferir antes do convite. O limite de 30 por hora fica como está: a tela conta os convites da hora pelas datas de criação, sem ler o contador interno. Só haveria migration se o fundador preferir aumentar o limite (decisão 4), e aplicá-la no beltflow-dev pediria o "pode" dele.

### Termos e inventário

**Inventário: sim, uma linha.** Na seção 4.14 (docs/legal/DATA_INVENTORY.md:291), o convite do portal hoje é "link que a pessoa copia e manda". Com o botão, ele passa a abrir o WhatsApp do aparelho levando o telefone, o nome da academia, o e-mail com as letras escondidas, a validade e o link de uso único. Quem envia continua sendo a pessoa, e o texto é o mesmo de hoje. O número e o texto passam pela Meta, como já acontece nos avisos de Ações.

**Termos do portal: não.** **Dado novo guardado: nenhum,** nem no banco nem no navegador.

**Texto do advogado: nenhum muda.** O pacote sai em 04/01: se isto for aprovado antes, a linha já vai nele; se não, vai como complemento. Sugestão: pôr o texto do convite no anexo 2, que hoje não o traz.

### Perguntas

- **Fazer antes da subida (05/02) ou só até 22/02?** Recomendado: Antes da subida. Alternativa: Entre 15/02 e 22/02, com a academia já usando. Motivo: A tela já serve em 06/02, quando a planilha entra: mostra quem ficou sem e-mail, e sobram duas semanas para pedir. A partir de 15/02 o mestre pode conferir os vínculos na porta do treino. E publicar com a academia usando ainda não tem caminho escrito (docs/research/PILOT_GAPS_24_12_2026.md:103).
- **Dá para convidar o responsável antes de conferir o vínculo?** Recomendado: Nesta tela, não: o botão Criar convite só aparece depois da conferência. Pela ficha continua como hoje. Alternativa: Deixar convidar em qualquer ordem, com o aviso de que a pessoa vai entrar e não ver nada. Motivo: Quem entra antes vê uma tela de espera e procura o mestre. O banco já aceita esta ordem, e a regra da conferência presencial (D-S7-1) não muda.
- **Conferir um por um ou a turma toda de uma vez?** Recomendado: Um por um, com o e-mail à vista. Irmãos do mesmo responsável vão na mesma pergunta, com os nomes. Alternativa: Um botão "Conferi todos desta turma". Motivo: É a conferência que impede um estranho de ver dados de criança, e é o que dizemos ao advogado e aos pais. É a mesma lógica das faixas: um por um, sem "marcar todos" (D-10d-4).
- **O limite de 30 convites por hora fica?** Recomendado: Fica, com a tela mostrando quantos faltam e a hora em que volta. Alternativa: Subir para 100 por hora, com uma migration pequena e o seu "pode" no beltflow-dev. Motivo: Turma de até 30 pessoas cabe numa hora cheia, e o contador zera na virada. Se atrapalhar no uso, o aumento entra na próxima migration.

### Critérios

- Em cada turma, cada pessoa aparece uma vez: o adulto, ou cada responsável legal da criança. Irmãos ficam no mesmo cartão, mesmo em turmas diferentes.
- Criança nunca aparece como "sem acesso". Sem responsável legal, o cartão é dela, com "Falta o responsável legal".
- Responsável sem vínculo conferido não tem o botão Criar convite nesta tela.
- A conferência vale para o e-mail que estava na tela: se alguém o trocou nesse meio-tempo, é recusada e mostra o novo.
- Quem foi conferido antes do aceite entra e já vê o filho, provado com uma conta nova no navegador.
- O link fica no mesmo cartão, que não muda de lugar. Um erro depois não o apaga.
- Abrir WhatsApp leva ao número do cadastro com o texto pronto. Sem telefone ou com "não contatar", só Copiar mensagem, com o motivo. Nada sai sozinho.
- No 31º convite da hora, nada é criado, nenhum convite aberto é derrubado, e a tela diz a hora em que volta.
- Convite vencido volta para "Por fazer" e cria outro com um toque. Criar outro link derruba o anterior.
- Duas pessoas ao mesmo tempo: a segunda é avisada, e o cartão passa a mostrar o convite que já existe.
- O filtro "Sem acesso" de Alunos não traz mais criança.
- A Visão geral diz quantos responsáveis esperam conferência e some quando chega a zero.
- Professor, financeiro e outra academia recebem "página não encontrada". Academia suspensa vê só o aviso.
- Telefone e data de nascimento não vão na lista para o navegador; o telefone só entra no link do WhatsApp, depois de criar.
- No celular de 375 px, sem rolar para o lado, com botões de 44 px, nas três versões visuais.

### Riscos

- **Falta de e-mail é o gargalo de verdade.** Sem ele não há portal, e reenviar a planilha não completa e-mail: seria digitar um por um. Pedir já na conversa de 18/01 e na mensagem da planilha.
- **Conferir no automático.** O mestre pode tocar em "Sim, conferi" sem conferir. O que segura é ser um por um, com o e-mail à vista e o registro de quem conferiu.
- **Link perdido.** Ao voltar do WhatsApp, o celular pode recarregar a página, e o link não aparece de novo. Por isso cada convite é criado na hora de mandar, e não a turma toda de uma vez. "Criar outro link" resolve, e gasta um dos 30.
- **E-mail de confirmação.** Cada conta nova recebe um. O Resend gratuito manda 100 por dia: assinar o Pro no mês ou convidar menos de 100 por dia (docs/CLOUD_RUNBOOK.md:25).
- **Tudo nas mãos do mestre.** Se ele for o único dono e não houver administrador, ninguém confere nem convida por ele, nem para os próprios filhos.
- **Convites que vencem.** Os de 22/02 param em 01/03. A tela põe os vencidos em "Por fazer", mas alguém precisa voltar a ela.
- **Irmãos sem e-mail em duas importações.** Um nos três primeiros e outro na planilha inteira podem virar duas fichas da mesma mãe. Na segunda, o e-mail é recusado como repetido, e a saída é vincular a primeira ficha ao outro filho.
- **A Sprint 15 também mexe na Visão geral.** Começar depois que ela entrar em develop.

### Fora

- Enviar sozinho por WhatsApp ou e-mail (WhatsApp automático está em stand-by)
- Um link ou QR só para a turma toda. Resolveria tudo numa mensagem ao grupo, mas pede migration, revisão de segurança e muda a regra "conta só por convite" (docs/sprints/SPRINT_07_PLAN.md:40)
- Botão para conferir ou convidar a turma inteira de uma vez
- Campo de e-mail dentro do cartão. É o primeiro a acrescentar se, em 06/02, muita gente entrar sem e-mail
- Completar e-mails reenviando a planilha
- Mensagem pronta para pedir o e-mail ou lembrar quem não aceitou: a tela só mostra desde quando o convite está aberto
- Pergunta "Mandou?" e registro de envio
- Professor convidar ou conferir (D-S7-4 já deixou com dono e administrador)
- Um convite só para quem é aluno e responsável
- O filho que faz 18 anos durante o piloto
- Aumentar o limite de 30 por hora

### Sem prova

- **Nada foi rodado.** Li código, migrations, testes e documentos da cópia. As linhas citadas são dela.
- **Conferir antes do aceite:** pela leitura da função, a conferência fica de pé, mas não achei teste que prenda essa ordem com uma conta nova. Por isso ela virou critério.
- **Quantos estarão sem e-mail:** depende da planilha do mestre. Se forem muitos, o campo de e-mail no cartão deixa de ser extra.
- **Se haverá administrador** na academia do piloto além do mestre: não achei escrito.
- **"Pessoalmente":** não sei se o advogado aceita que o mestre confirme quem ele já conhece há anos sem a pessoa na frente. O texto da pergunta fica como está.
- **Contagem do limite:** o contador do banco não é legível pelo app. A conta pelas datas pode dar um convite a menos se a BeltFlow gerar um convite de dono na mesma hora; o banco continua decidindo.
- **Consulta única** com aluno, turmas, vínculos e responsáveis: as partes já existem separadas no código; a junção toda não foi testada.
- **WhatsApp no celular:** que o navegador bloqueie a abertura automática depois da resposta do servidor, e que a aba possa recarregar na volta, é suposição minha. O desenho já conta com as duas.

## Dias de treino de cada aluno

### Como é hoje

Li só o código, na cópia . Os caminhos abaixo partem dela e são os mesmos do repositório.

**Em uma frase:** fechar a chamada dá falta a quem está na turma e ficou sem marcação, seja ou não o dia dele.

- **Matrícula:** guarda a turma, o início e o fim. Não há dia de treino (supabase/migrations/20261220000100_classes_attendance.sql:83-97).
- **Falta:** ao fechar, o banco grava falta para todo matriculado na data, ativo ou experimental, sem marcação (supabase/migrations/20270101000500_attendance_truth.sql:225-238). A tela avisa: "Quem ficou sem marcação vai ficar com falta." (src/components/classes/roll-call.tsx:992). A falta fica gravada, então mudar a regra depois não apaga as antigas.
- **Conta:** presenças ÷ (presenças + faltas), só de chamada fechada (supabase/migrations/20261220000100_classes_attendance.sql:733-739; 20270101000500_attendance_truth.sql:83-91). "Justificada" sai da conta, mas é um toque por aluno, em toda aula.
- **Onde aparece:**
  - na ficha (src/app/app/[academySlug]/students/[studentId]/attendance-section.tsx:44-53);
  - no portal (src/components/portal/home.tsx:134-146), com "Falta" aula por aula (src/components/portal/attendance-list.tsx:89-107);
  - na Frequência média da Visão geral (20270101000500_attendance_truth.sql:43-50);
  - em Resultados (supabase/migrations/20270101000600_alerts_and_results.sql:513-522).
- **Graduação:** conta presenças. Falta e porcentagem não entram (supabase/migrations/20270101001800_rehearsal_fixes.sql:567-578; 20270101000920_graduation_rules.sql:243-265).
- **Ações, turma:** "Turma com baixa frequência" abre com 4 chamadas fechadas e menos de 50% nas últimas 4 semanas (20270101001800_rehearsal_fixes.sql:235-261; padrões em 20261228000100_actions.sql:68-69). Exemplo: 30 alunos, 8 de todo dia e 22 só de terça e quinta, vindo a 85% dos treinos deles. A turma marca 48% e entra no aviso no fim da primeira semana.
- **Ações, aluno:** "Sem treinar" abre com 7 dias sem presença e uma aula perdida em qualquer dia da turma (20270101001800_rehearsal_fixes.sql:188-202). Quem vem terça e quinta sem faltar não cai nele. Quem só vem na sexta, numa turma de segunda a sexta, cai toda sexta até ser marcado. A decisão R2 queria evitar isso, mas só resolve quando a turma tem um dia só (docs/DECISIONS.md:555).
- **Portal:** Próximo treino e Horários usam todos os dias da turma (20270101000500_attendance_truth.sql:158-173; 20261226000200_portal_today_pending.sql:108-125).
- **Números de antes:** a tela pede "De cada 100 presenças esperadas, quantas vieram" (src/components/results/baseline-form.tsx:103). O BeltFlow mede outra coisa: de cada 100 da turma, quantos vieram. Os dois números ficam no mesmo cartão (src/components/results/metric-card.tsx:112-160).
- **Decisões já tomadas:** a D-S3-3 conta as "aulas realizadas em que estava matriculado" (docs/DECISIONS.md:54). A falta de quem ficou sem marcação também foi confirmada (docs/DECISIONS.md:175 e 500). A saída (c) respeita as duas; a (b) muda as duas.
- **A folha do mestre não pergunta isso.** Ela pede os dias da turma, os planos e a frequência em % ou em alunos por aula (docs/guides/folha-conversa-mestre.html:31, 105 e 234), mas não se o aluno vem em todos os dias. O roteiro da entrevista também não (docs/PILOT.md:2).

### Quem sente

Terça, 23/02/2027, um dia depois de o portal abrir. A Renata, mãe do Davi, abre a frequência dele. O Davi treina terça e quinta no Infantil, que tem aula de segunda a sexta, e não perdeu nenhum treino dele. A tela diz "33% de presença, 2 presenças em 6 aulas", e a lista marca Falta em quatro dias que nunca foram dele. Ela liga para o mestre.

Em 15/03, na conversa de decisão, o mestre Paulo abre Resultados. A turma tem 30 alunos: 12 vêm todo dia e 18 só terça e quinta. Eles vieram a 85 de cada 100 treinos deles, igual a antes. O BeltFlow mostra 54%, ao lado dos 85% que ele informou. Parece que a academia piorou, e ninguém faltou mais.

### O menor conserto

**Em um minuto.** Quem está na turma e não é marcado leva falta. Numa turma de segunda a sexta, quem só treina terça e quinta fica com 40% sem ter faltado nunca. Isso só acontece se, na academia do mestre, parte da turma vem só em alguns dias, e a folha da conversa não pergunta. Proposta: perguntar até 18/01 e, se for o caso, cadastrar uma turma para cada grupo de dias. O app já aceita, e o banco não muda.

**A pergunta ao mestre:** "Nas turmas com aula em vários dias, o aluno tem dia certo para vir ou vem quando dá?"
- **Vem em todos:** o problema não existe. Nada a fazer.
- **Tem dia certo:** uma turma para cada grupo de dias, a saída (c).
- **Vem quando dá:** nenhuma saída conserta. Ver a decisão 2.

**O que muda, tela por tela (saída c)**
1. **Folha da conversa**, embaixo da tabela de turmas:
   - "O aluno vem em todos os dias da turma dele? ☐ Sim ☐ Não, tem dias certos ☐ Não, vem quando dá"
   - "Em quais turmas, e quantos alunos: ______"
2. **Roteiro do cadastro** (docs/ASSISTED_SETUP.md):
   - Na mensagem ao mestre: "Turma, plano e dia de vencimento. Se o aluno só vem em alguns dias, escreva os dias junto da turma: Adulto noite, ter e qui."
   - Em Turmas e horários: "Quem está na turma leva falta em toda aula dela. Se parte dos alunos só vem em alguns dias, cadastre uma turma para cada grupo: 'Adulto noite (seg, qua e sex)' e 'Adulto noite (ter e qui)'."
   - Em Importar planilha: "Quem vem todo dia entra nas duas: escolha a primeira e toque em Adicionar outra turma. Depois, confira em Turmas o número de alunos de cada uma."
3. **Nova turma e Editar turma**, embaixo de "Grade semanal": "Quem está na turma leva falta em toda aula dela. Se os alunos se dividem por dia ou horário, faça uma turma para cada grupo."
4. **Informar os números de antes**, só se a decisão 3 for sim: "De cada 100 presenças esperadas, quantas vieram. Só sabe alunos por aula? Divida pelos matriculados na turma: 15 de 30 dá 50."

Chamada, ficha, portal, Ações e Resultados não mudam. Passam a mostrar o número certo porque a matrícula fica certa.

**As três saídas lado a lado**

| | (a) Deixar como está | (b) Dias de treino na matrícula | (c) Uma turma por grupo de dias |
|---|---|---|---|
| Quem só vem terça e quinta e não falta | 40% e 3 faltas por semana | 100% | 100% |
| Quem vem fora do dia dele | Já está na lista | Grupo à parte na chamada, a um toque | Entra em Incluir avulso, pelo nome |
| Banco | Nada | Uma coluna, uma função nova e quatro refeitas | Nada |
| Graduação | Conta presenças: não muda | Não muda | Não muda: o avulso também conta |
| Ações | Turma pode parecer com baixa frequência sem estar. Quem vem 1 vez por semana entra em Sem treinar toda semana | Certo, se o Sem treinar mudar junto | Certo para a turma. O Sem treinar só acerta se a turma tiver só os dias da pessoa |
| Portal | Falta, próximo treino e horários em dias que não são dele | Certo, se próximo treino e horários mudarem junto | Certo |
| Números de antes | Contas diferentes: parece que piorou | Mesma conta | Mesma conta |
| Trabalho | Nenhum | Médio, mais os dias de cada aluno à mão ou outra mudança na importação | Pequeno: folha, roteiro e uma ou duas frases no app |
| Não resolve | Nada | Quem vem quando dá; turma com dois horários no mesmo dia | Quem vem quando dá; muitas combinações de dias |

**Se você preferir a (b):**
- Na turma e na ficha, ao lado do aluno: "Treina todos os dias" e o botão "Mudar dias". Vazio vale todos os dias.
- Na chamada, um grupo recolhido, no molde de Afastados: "Não treinam hoje (18)" e "Não levam falta ao fechar. Alguém veio? Toque em Presente."
- No portal, próximo treino e horários só dos dias dele.

**Se só descobrir depois de 15/02:** cadastre as turmas novas, arquive a antiga e envie a planilha de novo, com os dias escritos junto da turma, enquanto ela existe (até 19/02). Pelo código, quem só estava na turma arquivada entra nas novas. Depois disso, é um aluno por vez. As faltas já gravadas ficam, e corrigir é aula por aula. Por isso a resposta do mestre precisa vir antes do cadastro.

### O que já existe e serve

- A importação já põe um nome da planilha em até 5 turmas: src/components/import/links-step.tsx:312-370 (botão Adicionar outra turma na 356), src/lib/import/links.ts:20, supabase/migrations/20270101001100_import_classes_plans.sql:85-102 e 496
- Há teste no banco para aluno em duas e em cinco turmas: supabase/tests/database/61_import_classes_plans.sql:204 e 219
- A falta só nasce para quem está matriculado naquela turma na data: supabase/migrations/20270101000500_attendance_truth.sql:225-238
- A frequência do aluno já soma as turmas dele: supabase/migrations/20270101000500_attendance_truth.sql:83-91
- Quem treina fora da turma dele entra como avulso e conta como presença: src/components/classes/roll-call.tsx:681-711; o guia do professor já ensina (docs/guides/guia-professor.html:65)
- Próximo treino e Horários do portal saem da matrícula: supabase/migrations/20270101000500_attendance_truth.sql:158-173 e 20261226000200_portal_today_pending.sql:108-125
- Turma arquivada não conta como turma ao reenviar a planilha: supabase/migrations/20270101001100_import_classes_plans.sql:409-410 e 444; teste em supabase/tests/database/61_import_classes_plans.sql:429
- O dono já muda o limite do aviso de turma, de 10% a 90%: src/components/actions/view.ts:444-447, src/app/app/[academySlug]/actions/page.tsx:168-175, src/lib/actions/domain.ts:120
- Os números de antes já guardam de onde saíram: src/components/results/baseline-form.tsx:94-99
- Só para a (b): o grupo Afastados da chamada já é o de quem nunca leva falta ao fechar: src/components/classes/roll-call.tsx:808-858 e src/lib/classes/roll.ts:69-73
- Só para a (b): o texto dos dias (Seg, Qua e Sex) já existe: src/lib/classes/format.ts:110-134

### Arquivos

- docs/guides/folha-conversa-mestre.html
- docs/guides/folha-conversa-mestre.pdf (gerado por docs/guides/render.mjs)
- docs/ASSISTED_SETUP.md
- src/components/classes/class-form.tsx (duas frases em Grade semanal, linhas 307-310)
- src/components/results/baseline-form.tsx (só se a decisão 3 for sim, linha 103)
- tests/e2e/batch-enrollment.spec.ts (um caso novo: um nome da planilha em duas turmas, e falta só no dia certo)
- docs/DECISIONS.md
- docs/CHANGELOG.md
- docs/PROJECT_MEMORY.md

### Banco

A saída recomendada usa o que o banco já tem. Só a (b) pediria uma migration: uma coluna de dias em class_enrollments (vazio vale todos os dias), uma função para mudar os dias e quatro funções refeitas (close_session, refresh_alerts_core, portal_overview e portal_schedule), mais o texto dos dias no Histórico. Ela só acrescenta, não apaga nada, e pede o "pode" do fundador para entrar no beltflow-dev.

### Termos e inventário

Não, na saída recomendada. Turma, horários e matrícula já estão no inventário (docs/legal/DATA_INVENTORY.md:125-126), e a planilha também (linha 239).

A (b) mudaria: os dias de treino de cada aluno, inclusive criança, entrariam na linha 126, e na 239 se viessem pela planilha. O pacote vai ao advogado em 04/01, e a conversa com o mestre é até 18/01 (docs/PILOT_CALENDAR.md:19 e 21). Escolhida depois disso, a (b) pede mandar uma correção a ele.

### Perguntas

- **Quem não vem em todos os dias da turma: o que fazer?** Recomendado: Perguntar ao mestre até 18/01. Se os alunos têm dias certos, cadastrar uma turma para cada grupo de dias em 05 e 06/02. O banco não muda. Alternativa: (b) Dias de treino na matrícula de cada aluno: muda o banco, pede o seu "pode" para o beltflow-dev e uma correção no inventário do advogado. Eu iria por ela se o mestre tiver mais de três combinações de dias na mesma turma; precisaria ficar pronta entre 18/01 e 05/02. Ou (a) deixar como está. Motivo: O app já põe um nome da planilha em várias turmas. Com isso, a chamada, o portal, o aviso de turma e a comparação com os números de antes ficam certos juntos. O levantamento de 24/12 recomendava a (b); lendo o código, achei este caminho mais barato. E, se o problema não existir na academia dele, quase nada foi gasto.
- **E se o mestre disser que o aluno vem quando dá?** Recomendado: Manter a conta como está e ler o número pelo que ele é: de cada 100 da turma, quantos vieram. Se uma turma aparecer com baixa frequência sem estar, o dono baixa o limite de 50% em Ações, Prazos e mensagens, que já existe. Alternativa: No portal, trocar a porcentagem pelo número de treinos do mês. É pequeno e não muda o banco, mas mexe numa tela já pronta. Motivo: Sem dia certo não existe falta de verdade, e nem a (b) nem a (c) resolvem. Quem some continua aparecendo em Sem treinar, que olha os dias sem presença.
- **Como anotar a frequência de antes, se o mestre só souber alunos por aula?** Recomendado: Dividir pelos matriculados na turma: 15 de 30 dá 50%. A tela passa a explicar isso. Alternativa: Deixar vazio, como hoje. Em 15/03 a frequência aparece sem o antes. Motivo: É praticamente a mesma conta do BeltFlow, então dá para comparar o antes e o depois. Atenção: isso muda uma linha do plano da Sprint 12, que você aprovou e que mandava deixar vazio (docs/sprints/SPRINT_12_PLAN.md:22).

### Critérios

- A folha impressa pergunta se o aluno vem em todos os dias da turma e continua em duas páginas, sem aviso do render.mjs.
- No ensaio, com dados fictícios, a planilha traz "Adulto noite" e "Adulto noite, ter e qui": o primeiro nome vai para as duas turmas, e o segundo para uma só.
- Na segunda, quem só vem terça e quinta não está na chamada e não leva falta ao fechar. Na terça, está.
- Quem foi a todos os treinos dele tem 100% na ficha e no portal, sem nenhuma Falta na lista, e o Próximo treino cai num dia dele.
- Quem vem todo dia tem uma frequência só, somando as duas turmas.
- Quem treina fora do dia dele entra como avulso, e a presença conta na frequência e na graduação.
- Nova turma e Editar turma explicam que quem está na turma leva falta em toda aula dela. Testado no computador e no celular, nas três versões visuais.
- Na academia em que todos vêm em todos os dias, nenhum número muda.
- Nada muda sozinho: nenhuma matrícula, situação ou falta é alterada.

### Riscos

- O mestre pode não saber os dias de cada um até 06/02. Aí todos entram numa turma só, e as faltas erradas das primeiras semanas não somem depois.
- Quem vem segunda e quinta não cabe em nenhum grupo: fica nas duas turmas e leva falta nos outros dias. Com muitos casos assim, é a hora da (b).
- Se alguém esquecer a segunda turma de quem vem todo dia, ele some da chamada de terça. Por isso o roteiro manda conferir o número de alunos de cada turma.
- Quem treina fora do dia dele depende de o professor tocar em Incluir avulso. Se ninguém marcar, a presença não conta para a graduação.
- Turmas de nome parecido aparecem no site, no Mural e em Interessados. Um recado para o Adulto noite precisa marcar as duas.
- Aluno que troca de dias sai de uma turma e entra na outra: são dois passos.
- O número de antes pode ter saído de outra conta. Anotar de onde ele veio ajuda a não comparar errado em 15/03.

### Fora

- Dias de treino na matrícula, até o mestre responder.
- Meta de vezes por semana, para quem treina duas vezes em dias soltos.
- Ligar o plano "2x por semana" à frequência, ou travar quem treina mais que o plano.
- Apagar em lote faltas já gravadas.
- Descobrir os dias de cada aluno pelas presenças.
- Mostrar a média de alunos por aula em Resultados.

### Sem prova

- **Se o problema existe na academia do piloto:** não sei. Não achei a pergunta em docs/.
- **Nada foi rodado.** Tudo é leitura do código. As contas de 33%, 40%, 48% e 54% são minhas, com turmas inventadas.
- **Espaço na folha impressa:** calculei uns 20 mm livres na página 1 pelas medidas do guides.css. Não consegui abrir o PDF; só o render.mjs confirma.
- **Um nome da planilha em duas turmas:** há teste no banco e unitário (tests/unit/import-links-step.test.ts:94 e tests/unit/import-links.test.ts:186), mas não achei teste de tela. Vale ensaiar antes de 06/02.
- **Arquivar a turma e reenviar a planilha:** li no código e há um teste do banco para turma arquivada, mas não achei esse caminho ensaiado pelas telas.
- **Tamanho da (b):** é estimativa. Ela mexe na chamada, a parte mais testada do app, em três consultas de src/lib/data/attendance.ts e em quatro funções do banco.
- **Mais de três combinações de dias:** é um corte meu para escolher a (b), não uma regra medida.
- **Sprint 15, em construção:** não conferi se ela mexe nos mesmos arquivos.

## Conferência

### Afirmações derrubadas ou sem prova

- **Chamada sem sinal, errado:** A função enqueue (roll-store.ts:385-411) é o lugar de anotar o que a tela mostrava na hora do toque.
  - Prova: src/components/classes/roll-call.tsx:416-425 aplica o toque na tela antes de pôr na fila, e src/components/classes/roll-state.ts:394-407 já troca shown pela escolha nova. Em roll-store.ts:391-396 a linha já mostra a marcação nova.
  - Correção: Guardar row.saved (o que o banco tinha, até onde a tela sabia) num campo próprio da falha e da fila. Uma leitura nova não pode mexer nesse campo: roll-state.ts:999 troca saved a cada leitura, e a segunda leitura liberaria o reenvio por cima do outro. Contar também como 'ninguém mudou' a marcação que esta mesma aba mandou antes e que acabou chegando; senão a tela diz que o aluno mudou quando foi a própria pessoa.
- **Chamada sem sinal, sem prova:** Celular que se diz conectado, mas sem internet: o envio recomeça quando a leitura do banco volta a funcionar.
  - Prova: Com uma requisição presa, a tela nem tenta ler: src/components/classes/roll-refresh.ts:30-32 e roll-call.tsx:370-378. A marcação conta como presa depois de 20 segundos (roll-state.ts:756) e só sai disso quando o navegador desiste. O texto da própria tela fala em 'alguns minutos' (roll-state.ts:265-266). O estudo admite isso nos riscos, mas o critério de aceitação promete o contrário.
  - Correção: O prazo de 1 minuto só vale para o modo avião. Wi-Fi ligado sem internet é um caso provável no tatame: medir num celular antes de prometer. Se demorar, dá para cortar a requisição aos 20 segundos e reenviar. Hoje ela é um fetch (src/components/classes/roll-send.ts:46-54), que aceita cancelamento, e o banco já ignora a repetida da mesma aba. O motivo antigo para não cortar era a Server Action (docs/DECISIONS.md:256), que saiu desse caminho em 19/12 (docs/DECISIONS.md:297).
- **Chamada sem sinal, sem prova:** Não precisa de migration, e o tamanho é pequeno.
  - Prova: Sem migration está certo: a leitura já existe (src/app/app/[academySlug]/attendance/[sessionId]/marks/route.ts, GET) e o banco já recusa aula cancelada (20261222000100_attendance_ordering.sql:53). O tamanho não: muda o estado mais testado do app, e pelo menos cinco testes de tests/e2e/attendance-mobile.spec.ts esperam a falha parada (386, 577, 647, 766 e 887; abri os cinco).
  - Correção: Tratar como médio, com um construtor só nele. Incluir tests/unit/attendance-roll-footer.test.ts, que não está na lista de arquivos do estudo e deve cobrir a caixa de fechar (não abri esse teste).
- **E-mail repetido na planilha, errado:** O aviso conta só criança com e-mail de responsável; aluno adulto com e-mail repetido é assunto do convite.
  - Prova: Para o adulto, a importação só confere o formato do e-mail (20270101001100_import_classes_plans.sql:338), e a coluna aceita repetido (20261219000100_students.sql:61). No portal, o segundo aceite é recusado (20270101000800_access_and_invites.sql:361-363). E, se o e-mail repetido for o de entrada do mestre, o banco trata esses adultos como o próprio mestre (20261226000300_portal_review_fixes.sql:72-75): em 12/02 ele não confirma a faixa deles (20270101001000_starting_belt_batch.sql:405) e lê 'É o seu registro ou o de um filho' (src/lib/graduation/starting-belts.ts:215).
  - Correção: Pôr os adultos no mesmo aviso amarelo, no mesmo arquivo novo: 'familia@exemplo.test aparece em 12 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem.' Também é sem migration.
- **E-mail repetido na planilha, errado:** Telefone com ramal pode ficar fora: conserto pequeno e separado.
  - Prova: src/lib/import/students.ts:570-574 junta os dígitos antes de mandar. Simulei só essa regra, fora do projeto: '(21) 3333-4444 ramal 2' vira 21333344442, que o banco aceita como outro número. O banco recusaria o texto original (20270101001100_import_classes_plans.sql:340 e 384-385; teste em 45_pilot_review_fixes.sql:140-141), mas nunca o recebe.
  - Correção: Entra junto. É o mesmo tipo de defeito (o telefone errado do responsável de uma criança), tem o mesmo prazo e fica num arquivo que o mesmo construtor já abre. Se houver dígito depois de letra, mandar o texto como veio: o banco recusa e a linha diz por quê. '(21) 99999-0001 Ana' continua passando.
- **E-mail repetido na planilha, errado:** O aviso na prévia chega a quem sabe responder se é a mesma pessoa.
  - Prova: Em 06/02 quem importa é a BeltFlow, sozinha (docs/ASSISTED_SETUP.md:39-44). Em 12/02 o mestre reenvia a mesma planilha (linha 54), mas os alunos já existem, e o responsável só é tratado para quem entra naquela hora (20270101001100_import_classes_plans.sql:499-514 e 534-543). O aviso não aparece de novo para ele.
  - Correção: Escrever no roteiro do cadastro: 'Apareceu o aviso de e-mail repetido? Não importe. Mande as linhas ao mestre e espere a resposta.'
- **Convite do portal por turma, errado:** Irmãos do mesmo responsável podem ser conferidos numa pergunta só ('Mãe de Theo e Nina').
  - Prova: O parentesco é de cada vínculo, não da pessoa (20270101001100_import_classes_plans.sql:542-543). O defeito da planilha cria justamente alguém que é 'mãe' de uma criança e 'pai' de outra. Um único 'Sim, conferi' abriria no portal os dados do filho de outra família (20270101000800_access_and_invites.sql:461-471).
  - Correção: Juntar numa pergunta só quando o parentesco é o mesmo em todos. Se for diferente, uma pergunta por criança, com o parentesco escrito e um aviso para conferir. É a segunda barreira se o aviso da planilha for ignorado.
- **Convite do portal por turma, sem prova:** Esconder 'Criar convite' até conferir o vínculo resolve o problema de quem entra e não vê nada.
  - Prova: Resolve a tela de espera, mas cria outro risco. A pergunta afirma que a pessoa conferiu pessoalmente (src/components/portal-access/view.ts:125-128), e é o que dizemos no termo (docs/legal/PILOT_TERMS_DRAFT.md:52). Com o botão preso, o caminho mais curto para mandar 24 convites é tocar 'Sim, conferi' sem conferir. E pela ficha continua dando para convidar antes (src/components/portal-access/portal-access-panel.tsx:129): duas regras para a mesma ação.
  - Correção: É decisão do fundador, com esse custo dito. Se ficar preso, pôr no calendário uma linha entre 15 e 22/02: 'conferir os responsáveis na porta do treino'. Hoje docs/PILOT_CALENDAR.md:35 só marca o dia de convidar.
- **Convite do portal por turma, errado:** Para o advogado, muda só uma linha do inventário.
  - Prova: Os anexos em Word são gerados por docs/legal/lawyer/build.mjs:318-325, e o 3 sai do inventário. O estudo cita só o .md. O anexo 2 hoje não traz a mensagem do convite: appTexts (linha 59 em diante) junta os termos do portal e os textos de Ações.
  - Correção: Refazer os anexos 2 e 3 depois de mudar o texto. Três estudos mexem no mesmo inventário: linha 277 (chamada), 291 (convite) e 292 (planilha, que já está incompleta: os arquivos levam turma e plano, src/lib/import/students.ts:1350-1351). Uma pessoa, uma vez, antes de 04/01, mesmo que o código fique pronto depois.
- **Dias de treino de cada aluno, errado:** Se alguém esquecer a segunda turma de quem vem todo dia, basta conferir o número de alunos de cada turma.
  - Prova: Conferir mostra o erro, mas reenviar a planilha não conserta: ela só dá turma a quem não está em nenhuma (20270101001100_import_classes_plans.sql:409-410 e 444). Pela turma, a matrícula é um aluno por vez (src/components/classes/enroll-search.tsx). Desfazer a importação deixa de valer para quem já teve a faixa confirmada, em 12/02 (20270101001500_undo_student_import.sql:293-294).
  - Correção: Entre os três primeiros alunos da importação, pôr um que vem todo dia e conferir as duas turmas dele antes de mandar a planilha inteira.
- **Dias de treino de cada aluno, sem prova:** Quem treina fora do dia dele entra em Incluir avulso, pelo nome, e a presença conta.
  - Prova: Conta, mas só com internet. A busca do avulso vai ao servidor (src/components/classes/roll-drop-in-search.tsx:116-119) e fica bloqueada enquanto houver uma marcação presa (linha 111 e roll-call.tsx:706). O reenvio sozinho não ajuda quem nem entrou na lista.
  - Correção: Com turmas separadas por dia, a chamada passa a depender mais dessa busca. Então a internet no tatame pesa também na escolha entre turmas separadas e dias por aluno, em que a pessoa já estaria na lista. A folha da conversa não pergunta da internet, só do celular (docs/guides/folha-conversa-mestre.html:139), embora docs/PILOT.md:2 mande perguntar.

### Afirmações certas, com ressalva

- **Chamada sem sinal:** O reenvio pode passar por cima da marcação de outra pessoa, e isso já acontece hoje ao recarregar a página. Ressalva: É um defeito de hoje, não um risco do recurso novo. A trava (só sai sozinha a marcação do aluno que ninguém mudou) é a parte obrigatória; o reenvio sozinho vem depois dela. Ao recarregar, vale também a condição 4 (chamada aberta), que o estudo não cobra nesse caminho. Sem ela, a marcação de um aluno do grupo Afastados, que não leva falta no fechamento, ainda entraria sozinha numa chamada já fechada.
- **Chamada sem sinal:** 'Confirmar e fechar' não trava com marcação que falhou, e quem fecha assim dá falta a quem treinou. Ressalva: O plano não pode dizer que isso acontece em silêncio. O ganho é trocar um aviso que a pessoa com pressa ignora por um envio que acontece antes de fechar.
- **E-mail repetido na planilha:** Dois responsáveis com o mesmo e-mail viram um só, sem aviso, e dá para avisar sem migration. Ressalva: A leitura do app precisa do mesmo desempate do banco: por data de criação e depois por id (linha 509).
- **Convite do portal por turma:** A tela por turma não precisa de migration: dá para conferir antes do convite e contar o limite de 30 por hora pelas datas. Ressalva: Falta a prova: os testes que abri conferem sempre depois do aceite (30_portal_review.sql:119-121, 55_access_and_invites.sql:315-318, tests/e2e/portal.spec.ts:462-481). Pôr um caso no teste do banco: outra pessoa confere, depois convida, a mãe aceita e já vê o filho.
- **Convite do portal por turma:** Fazer antes da subida (05/02), e não só até 22/02. Ressalva: Vale para os quatro assuntos: 05/02 é o prazo de todos. Se o convite não couber, não trava o piloto, porque convidar pela ficha já funciona hoje.
- **Dias de treino de cada aluno:** Cadastrar uma turma para cada grupo de dias não muda o banco e deixa chamada, portal e avisos certos. Ressalva: Ainda não foi ensaiado pelas telas: fazer com dados inventados antes de 06/02.

### O que ninguém tinha visto

**Em ordem de peso:**

1. **Dois defeitos que se somam.** A planilha junta duas famílias num responsável só. Depois, a tela de convites pergunta uma vez por todos os "irmãos". O resultado é um estranho vendo os dados de uma criança. Nenhum estudo ligou as duas pontas. São precisas as duas barreiras: o aviso na prévia e uma pergunta por criança quando o parentesco é diferente.

2. **Duas ordens contrárias na mesma mensagem ao mestre** (docs/ASSISTED_SETUP.md:70-79). O da planilha manda deixar o e-mail em branco; o do convite avisa que sem e-mail ninguém entra no portal; o dos dias muda a linha da turma. Proposta de texto único: "E-mail: um por pessoa, de quem vai usar o portal (o aluno adulto ou o responsável da criança). Não repita o da academia nem o do casal. Não tem? Deixe em branco e mande o telefone: a pessoa entra no portal quando tiver um e-mail. Se o aluno só vem em alguns dias, escreva os dias junto da turma: Adulto noite, ter e qui."

3. **O e-mail do mestre usado para preencher a coluna.** Trava a faixa das crianças, o que o estudo viu, e também a dos adultos, o que ninguém viu.

4. **A própria Visão geral pede ao dono para fechar chamada de outro dia** (src/app/app/[academySlug]/home-highlight.ts:60-61). Se o celular do professor ainda guarda 8 marcações, o dono fecha, os 8 levam falta, e nada na tela dele avisa. O reenvio sozinho não cobre isso. Uma frase no guia do mestre ajuda: "Antes de fechar a chamada de outra pessoa, pergunte se ficou marcação sem confirmar no celular dela."

5. **"Não quer mensagens" pode estar no aluno ou no responsável.** Em Ações, qualquer um dos dois bloqueia (supabase/migrations/20261228000400_actions_review_fixes.sql:207). O convite precisa da mesma regra.

6. **Um arquivo de teste serve a todos.** docs/test-data/alunos-ficticios.csv não tem coluna de e-mail. Refazer uma vez, com e-mails, um repetido entre famílias, um repetido entre adultos, um ramal e alguém em duas turmas.

7. **Com turmas separadas por dia, a mesma pessoa aparece em duas pílulas** da tela de convites. O total precisa contar pessoas, não a soma das turmas.

**Decisões já tomadas que os estudos tocam:**
- Dividir alunos por aula pelos matriculados contraria o plano da Sprint 12, aprovado (docs/sprints/SPRINT_12_PLAN.md:22). O estudo avisou. Só com o sim do fundador.
- O motivo da decisão 31 (docs/PENDING_DECISIONS.md:59), "um reenvio não passa por cima de outro aparelho", só é verdade quando a primeira tentativa chegou. Corrigir o texto junto com a trava.
- O reenvio sozinho muda o que a Sprint 03 decidiu sobre a falha (docs/DECISIONS.md:201 e 238), em que a pessoa toca em Tentar de novo. Registrar a troca.

**São 14 perguntas ao fundador nos quatro estudos; é muito.** Só cinco parecem dele:
- turmas por grupo de dias, se o mestre disser que há dia certo;
- convidar só depois de conferir, ou em qualquer ordem;
- com duas marcações diferentes, fica a que está no sistema, e chamada fechada não muda sozinha;
- a conta dos números de antes;
- guardar marcação no celular depois de fechar o app (recomendo não).

As outras podem ir como escolhas de construção, registradas.

**O que não conferi:** nada foi rodado, e não abri os PDFs nem os .docx. Não olhei a cópia de trabalho da Sprint 15: deduzi os arquivos dela pelo plano. Quanto tempo o Chrome e o Safari seguram uma requisição presa continua sem medida.

### Como dividir

**Hoje, sem esperar a Sprint 15 (um agente, só documentos)**
- **Folha da conversa** (html e PDF): duas perguntas novas, "O aluno vem em todos os dias da turma dele?" e "Como é a internet no tatame?". Ela pode ser usada a qualquer momento até 18/01, por isso é o mais urgente.
- **Mensagem ao mestre** em docs/ASSISTED_SETUP.md, com um texto só para e-mail e dias. Prazo: 01/02.
- **Inventário e anexos 2 e 3 do advogado**, depois das decisões. Prazo: 04/01.

**Sprint 16, "Do cadastro ao portal", pronta antes de 05/02: três frentes**

| Frente | Quando começa | Arquivos só dela |
|---|---|---|
| **A. Chamada** (média) | Já, se a Sprint 15 não mexer em roll-call.tsx. Perguntar antes: o formulário "Cancelar aula" mora lá (linha 1226), e "Não houve aula" pode precisar dele | src/components/classes/roll-*.ts e roll-*.tsx, testes attendance-roll-*, tests/e2e/attendance-mobile.spec.ts, guia-professor |
| **B. Planilha** (pequena) | src/lib/import/guardians.ts e o teste dele, já. O resto, depois da Sprint 15, que muda textos em src/components/import/student-import-flow.tsx:1273 e src/lib/import/students.ts:1213 | src/lib/import/*, src/features/students/import-actions.ts e import-schemas.ts, student-import-flow.tsx, src/lib/data/student-import.ts, src/components/classes/class-form.tsx, testes de importação, supabase/tests/database/61_import_classes_plans.sql, tests/e2e/pilot.spec.ts e batch-enrollment.spec.ts |
| **C. Convite** (a maior) | Tela, regras e ações, já. A Visão geral por último, depois da Sprint 15 | Página nova students/portal, src/lib/students/portal-people.ts, src/lib/data/portal-access.ts e students.ts, src/features/portal/actions.ts, src/components/portal-access/*, lista de alunos, página da turma, formulários de aluno e de responsável, src/features/students/actions.ts, src/lib/students/domain.ts, [academySlug]/page.tsx |

**Para as frentes não se cruzarem**
- A planilha pretendia ler os responsáveis em src/lib/data/students.ts, que o convite também muda. Essa leitura vai para src/lib/data/student-import.ts.
- A frente B leva junto: adultos com e-mail repetido, ramal, a frase de quem tem 18 anos ou mais e as duas frases de Nova turma.
- Uma pessoa só, no fim, muda o que todos mudariam: ASSISTED_SETUP, PILOT_TRAINING, TEST_SCRIPT, DATABASE, ARCHITECTURE, DATA_INVENTORY com os .docx, guia-mestre (a Sprint 15 também mexe), alunos-ficticios.csv, DECISIONS, CHANGELOG e PROJECT_MEMORY.
- Os testes de navegador rodam um de cada vez: mesma porta e mesmo banco.
- Entram no develop na ordem dos prazos: B (06/02), A (15/02) e C (22/02).

**Se apertar, cortar nesta ordem**
1. O botão na página da turma e o aviso nos dois formulários (frente C).
2. A frente C inteira: convidar pela ficha já funciona.
3. Da frente A, o reenvio sozinho. A trava que impede passar por cima de outra pessoa fica: é conserto de defeito.

**Fica para depois**
- **Dias de treino na matrícula de cada aluno:** só com a resposta do mestre, se houver muitas combinações de dias. Pede migration, o "pode" para o beltflow-dev e uma correção ao advogado, e mexe em roll-call.tsx: não cabe ao mesmo tempo que a frente A. A janela vai da resposta do mestre (até 18/01) a 05/02.
- A frase dos números de antes, até o fundador dizer sim.
- Guardar marcações depois de fechar o app, subir o limite de 30 convites, conferir a turma inteira de uma vez e completar e-mails reenviando a planilha.
