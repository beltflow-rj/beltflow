# Problemas: professor (Lia e Caio)

Capturas em `ensaio/professor/r1/`. Caminhos de código relativos a `s18a/`.

## Rodada 1, seg 21/12/2026

### P1. O início do Caio manda abrir a chamada do Raul (atrapalha, app; precisa de decisão)
- Passos: Caio, sem aula na segunda, entra no app às 18h56.
- Viu: "Oss, mestre Caio! Adulto noite, seg, qua e sex começa às 19:15." e o botão grande **Abrir chamada**. O cartão não diz que a turma é do Raul; isso só aparece mais abaixo, na agenda. Igual em 390 e em 320 px.
- Esperado: "Você não tem aula hoje", ou a próxima aula dele (terça, 19:15). A decisão S2 (`docs/DECISIONS.md:834`) diz que a turma de outro professor "nunca toma a frente".
- Risco: ele toca por curiosidade e abre a chamada do mestre. Não toquei. Pelo código, a aula continuaria no nome do Raul.
- Captura: `30-caio-inicio.png`, `50-caio-320.png`.
- Provável: `src/app/app/[academySlug]/home-highlight.ts:299`. O `next` não usa o filtro `notOthers`, que só vale para a hora da aula (linha 173). Aparece quando o professor não tem aviso nas Ações.
- Foi de propósito: o teste diz "Sem aviso, o destaque é o de antes" (`tests/unit/home-highlight.test.ts`, bloco "o professor com ficha ligada"). O código e a decisão S2 dizem coisas diferentes.

### P2. Criança que ninguém conhece: a busca de avulso não diz o que fazer (atrapalha, app e documento)
- Passos: na chamada, Incluir avulso, buscar "Kaique".
- Viu: "Nenhum aluno encontrado fora da lista. Veja se ele já está na turma ou em Afastados. Aluno inativo não aparece aqui...". Não fala em cadastrar.
- Esperado: um caminho para Novo aluno ("Primeira vez? Cadastre como Veio experimentar"). O guia do professor também não cobre o caso.
- O caminho existe: Novo aluno, Veio experimentar, turma Infantil. Depois a criança aparece na chamada. Do cadastro não há atalho de volta para a chamada aberta.
- Captura: `11-busca-0-Kaique.png`, `18-cadastrado.png`.
- Provável: `src/components/classes/roll-drop-in-search.tsx:41`; `docs/guides/guia-professor.html:65`.

### P3. Criança experimental cadastrada pela professora fica sem contato da família (atrapalha, app)
- Passos: Lia cadastra o Kaique, 8 anos.
- Viu: "Quem cadastra o responsável é o dono ou um administrador." O único campo é "Telefone do aluno (opcional)". Nada pede o nome ou o telefone da mãe, que está ali na porta.
- Esperado: dizer onde anotar o contato de quem trouxe a criança, ou lembrar a professora de passá-lo ao mestre. A tela de sucesso só fala em avisar o dono se o aluno já se matriculou.
- Consequência: a ficha ficou sem contato nenhum, e o mestre não tem para quem ligar.
- Captura: `16-menor.png`, `18-cadastrado.png`. Provável: `src/components/students/student-form.tsx:401`.

### P4. 56 avisos no primeiro dia para a Lia (atrapalha, app)
- Viu: Ações com 56, todos "Prontos para avaliação". Fechada a chamada, o cartão do início vira "MÔNICA cumpre os critérios para avaliação... E mais 55 avisos".
- Esperado: um aviso só, resumido, para a graduação. Do jeito que está, a primeira ausência vai disputar espaço com 56 avisos.
- Só acontece com quem aprova graduação. O Caio tem 0.
- Captura: `21-inicio.png`, `22-acoes.png`. A conta bate: 51 prontos + 5 na passagem = 56.

### P5. O guia não explica "Justificada" (pequeno, documento)
- O pai avisa que o filho está machucado. O guia cita o botão, mas não diz quando usar. A ficha diz "Não registre dados de saúde" e o guia não diz o que fazer com o aviso do pai.
- Esperado: uma frase, como "Avisou que não vem? Justificada. Não escreva o motivo de saúde; conte ao mestre."
- Provável: `docs/guides/guia-professor.html:58`.

### P6. Recado novo não aparece para o professor (pequeno, app)
- Raul publicou "Fim de ano: dias sem aula" às 18h56. Lia e Caio só veem se abrirem o Mural: não há sinal no menu nem no início. O guia do professor não cita o Mural.
- Captura: `51-mural-lia.png`, `50-caio-320.png`.

### P7. Graduações é uma página enorme no celular (pequeno, app)
- Cerca de 42.600 px de altura em 390 px de largura (umas 50 telas). Há filtros e busca no alto, mas a lista abre inteira. O guia manda o professor olhar essa tela.

### P8. Frase repetida no cartão do início (pequeno, texto)
- "MÔNICA cumpre os critérios para avaliação. Cumpre os critérios de graduação. A avaliação é do mestre."
- Provável: `home-highlight.ts:270` junta o título e o resumo do aviso.

### P9. "20 alunos na chamada" na Frequência e 21 dentro da chamada (pequeno, app)
- A lista do dia não conta o avulso no total, mas conta nos presentes ("14 presentes, 20 alunos na chamada"). Captura: `23-frequencia.png`.

## Erro meu, não do app
- O primeiro cadastro do Kaique parou porque o script tocou no texto da opção, e não na opção. Nada foi gravado naquela tentativa.

## Rodada 2, ter 22/12/2026

### P4, de novo e mais grave: os avisos escondem a chamada esquecida (atrapalha, app)
- Passos: Lia deu a Juvenil às 18h, não abriu a chamada e entra no app às 19h05, cinco minutos depois do fim.
- Viu: o cartão do início fala da MÔNICA e de "mais 55 avisos". A Juvenil só aparece na agenda, abaixo da dobra em 320x568, como "Não aberta". Nada diz que ficou sem chamada.
- Esperado: "A aula de Juvenil das 18:00 ficou sem chamada" na frente. A frase já existe no código, mas só aparece para quem não tem aviso.
- Captura: `60-lia-inicio.png`. Provável: `src/app/app/[academySlug]/home-highlight.ts:270` (o `urgent` retorna antes do trecho das aulas sem chamada).

### P10. Ao tirar da turma um aluno já marcado presente, a tela manda marcar Justificada (atrapalha, app)
- Passos: chamada aberta com o William **Presente**. Na ficha dele, Remover da turma de ter/qui.
- Viu: "...ainda aparece na chamada de hoje. Se a chamada fechar assim, conta falta: antes de fechar, marque Justificada."
- Isso é falso nesse caso: fechei sem mexer e ele ficou presente. Se o Caio obedecer, apaga uma presença verdadeira.
- Esperado: só avisar de falta quando o aluno ainda não tem marcação na chamada de hoje.
- Captura: `97-william-remover.png`. Provável: `src/components/classes/class-view.ts:106` (`takesAbsence` olha o status do aluno, não a marcação).

### P11. Troca de turma são duas ações, e o guia não cobre (pequeno, documento e app)
- O Caio consegue sozinho: matricular na nova e remover da antiga, 6 toques a partir da busca. Quem fizer só a primeira parte deixa o aluno nas duas turmas, levando falta na antiga.
- Provável: `docs/guides/guia-professor.html`, seção 6.

### P12. "Aulas nesta faixa" conta a chamada ainda aberta; a frequência, não (pequeno, app)
- Com a chamada aberta, a ficha do Adriano dizia "Presenças 1" e "Aulas nesta faixa: 2". Fechada a chamada, as duas dizem 2.

### P13. Os números de aulas confundem quem treina há anos (pequeno, texto)
- Natália treina desde 2023 e a ficha diz "Aulas desde o último grau: 1, dados parciais". A nota "antes da primeira chamada registrada, as aulas não contam" está certa, mas não dá a data (21/12/2026).
- "4º grau na branca: Pronto para avaliação" aparece para o Caio sem a frase "a avaliação é do mestre", que existe em outras telas. Ele pode prometer o grau.
- Captura: `95-natalia-grau.png`, `95-adriano-grau.png`.

## Erro meu, não do app (rodada 2)
- A primeira tentativa da correção da Lia parou porque o script procurava "segunda-feira" num botão que diz "Ontem".

## Rodada 3, qua 23/12/2026

### P14. A professora não vê quem vem fazer aula experimental (atrapalha, app)
- Passos: o Raul marcou a aula experimental do Otto (site) para hoje, 18h, Infantil. Às 19h20 a Lia abre a chamada.
- Viu: nada sobre o Otto na chamada, na busca de avulso, em Alunos, nas Ações nem no Mural. A área de interessados não abre para professor (decisão D-S7-11).
- O Otto só apareceu depois que o Raul o matriculou, minutos mais tarde. Aí ela o marcou normalmente.
- Esperado: na chamada, algo como "Aula experimental hoje: Otto, 9 anos".
- Risco: sem saber dele, a Lia usa Novo aluno, e o mestre pode criar a mesma criança de novo ao converter o interessado.
- Captura: `120-infantil.png`, `121-otto.png`, `122-alunos-otto.png`. É decisão de produto.

### P15. O substituto não é lembrado de trocar o professor, e o guia não ensina (atrapalha, app e documento)
- O Caio abre a chamada da turma do Raul sem barreira, mas a aula fica no nome do Raul. Para registrar que ele deu a aula: Trocar, escolher Caio Ferraz, Salvar professor.
- Funciona e ficou gravado. Mas nada na tela pergunta "Foi você quem deu a aula?", e o guia do professor não cita o botão. Quem não notar deixa o registro errado, sem aviso.
- Captura: `111-qua-aberta.png`, `113-trocar.png`, `130-professor-caio.png`. Provável: `src/components/classes/roll-instructor-form.tsx`; `docs/guides/guia-professor.html`, seção 2.

### P1, complemento
- Hoje o cartão do Caio ("Adulto noite, seg, qua e sex está acontecendo agora... Abrir chamada") foi útil, porque ele era o substituto. O cartão continua sem dizer que a turma é do Raul. Dizer o nome do professor serve aos dois casos.

### P4, de novo
- Às 19h20 a Lia tinha a Infantil das 18h sem chamada, e o início mostrou outra vez a MÔNICA e "mais 55 avisos". Captura: `110-lia-inicio.png`.

### Conferido e sem defeito: internet ruim e dois aparelhos
- Sem internet, a linha diz "Sem confirmação" e a tela avisa quantas faltam. Quando o sinal volta, sai sozinho.
- Fechar sem internet não fecha: "Sem resposta do servidor: a chamada continua aberta."
- Marcações diferentes da Lia e do Caio: a linha mostra as duas e pergunta qual vale. "Tentar de novo" ficou com a do Caio.
- Se o toque cai logo depois de a lista andar, não conta, e a tela avisa: "A lista andou na hora do toque. Toque de novo." Custou 1 toque a mais.

## Erro meu, não do app (rodada 3)
- Na primeira tentativa, cinco marcações não entraram (Júlio, Olavo, Quintino, Rodrigo, Sérgio). O script tocava a cada 60 ms, logo após a volta do sinal, e a proteção acima descartou os toques. Com cerca de 1 segundo entre toques, nenhuma se perdeu.
- Fechei o aparelho do Caio com o conflito do Diogo e do Everton ainda aberto. Refiz: o do Diogo eu resolvi pela tela. O do Everton entrou sozinho com a marcação do Caio, porque a Lia tinha voltado ao valor anterior.

## Rodada 5, seg 28/12/2026

### P16. O prazo de 48 horas da aula de sábado acaba antes da próxima aula da Lia (atrapalha, app; decisão de produto)
- Passos: Lia deu o Feminino no sábado, 26/12, 10:30 às 11:30, e esqueceu a chamada. Ela volta ao app na segunda, às 18h50.
- Viu, em Frequência: "Aulas sem chamada 1: Feminino... Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir." O prazo acabou às 11:30 de segunda.
- A mensagem está clara e diz a quem pedir. Mas a Lia só dá aula de novo na segunda à noite, então todo sábado esquecido passa do prazo. Já tinha acontecido com o Feminino de 19/12.
- A tela inicial dela, na segunda, não fala do Feminino. Só a Frequência mostra.
- Não vi nenhum meio de a Lia mandar ao Raul, pelo app, a lista de quem treinou. Fica por fora (papel, WhatsApp).
- Esperado: o fundador avaliar um prazo até o próximo dia de aula do professor, ou o aviso no início enquanto ainda dá tempo.
- Consequência: até o Raul lançar, a Mônica aparece como "Não treina há 7 dias". Neste ensaio ela treinou no sábado.
- Captura: `161-lia-freq.png`, `162-2026-12-26.png`, `160-lia-inicio.png`. Regra: decisão D-S3-4 (`docs/DECISIONS.md:55`).

### P15, complemento
- Dá para consertar depois de fechar: Ver ou corrigir, Trocar, Caio Ferraz, Salvar professor (4 toques). Dentro do prazo, funciona. A chamada fechada não avisa que quem fechou não é o professor da aula.

### P1, complemento
- Com um aviso nas Ações (Everton sem treinar), o início do Caio deixou de oferecer a turma do Raul. O cartão muda conforme haja aviso, não conforme a aula.

### Conferido e sem defeito
- Correção da quarta: o Caio vê a chamada sem botões, com a frase "O prazo de 48 horas para o professor terminou. O dono ou um administrador ainda podem corrigir."

## Rodada 6, sex 01/01/2027

### P17. No feriado, o app se comporta como dia normal (pequeno para o piloto, app)
- Lia e Caio veem "2 aulas hoje" e "Abrir chamada" em 1º/01, embora o Mural diga que não há aula. É o mesmo que o M1 do mestre.
- Captura: `180-lia-inicio.png`, `180-caio-inicio.png`.

### P9, complemento
- O total da lista do dia encolhe depois que um aluno sai: o Feminino de 26/12 mostra "7 alunos na chamada", mas a chamada tem 8 marcações. Com a Mônica cancelada, 21/12 de manhã caiu de 15 para 14.
- Nada se perdeu: dentro da chamada, a presença dela continua lá e conta. Captura: `184-dia-2026-12-26.png`, `185-2026-12-26.png`.

### P4, correção
- Eu temia que a ausência disputasse espaço com as graduações. Não disputa: "Raquel está sem treinar" vem na frente dos 53 avisos de graduação. Continua verdade que os avisos escondem a chamada esquecida.

### Conferido e sem defeito
- As chamadas de dezembro abrem em janeiro, só para leitura para o professor. "Últimos 7 dias" e "Outro dia" atravessam a virada do ano.
