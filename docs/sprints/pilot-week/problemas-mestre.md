# Problemas do mestre

Capturas em `ensaio/mestre/telas/`. Caminhos de código a partir de `s18a/`.

## Rodada 1, seg 21/12, 18h50 a 19h01 (celular 390x844)

### Impede
Nenhum.

### Atrapalha

**M1. Não há como avisar o sistema de que um dia não terá aula (app, falta conhecida)**
- **Passos:** procurei em Turmas, Frequência, Configurações e Mural. `attendance?date=2026-12-24` volta para hoje: "Escolha um dia entre hoje e 30 dias atrás".
- **Efeito:** o Mural avisa as pessoas, mas não mexe na grade. Pela grade, 24, 25, 31/12 e 1º/01 têm 8 aulas (2 por dia) que devem virar "Aulas sem chamada", para responder uma a uma, com motivo. Isso eu li no código; a conferir nas rodadas 4 e 6.
- **Esperado:** marcar o dia sem aula para a academia toda, antes ou depois.
- **Já consta em** docs/sprints/SPRINT_18_PLAN.md:48 e sprint-17/STUDY.md, item 18, adiado porque não há feriado até 15/03. Neste ensaio pesa por causa do fim de ano.

**M2. No primeiro dia, "o aviso mais urgente" é uma lista de 56 graduações (app)**
- **Vi:** Ações abre com 56 avisos, todos "Pronto para avaliação" (51 prontos e 5 na passagem para o adulto), inclusive dois experimentais, Cecília e Flávio. "Ver o aviso mais urgente" leva à Mônica. Depois da última chamada, o destaque da Visão geral vira "MÔNICA cumpre os critérios... E mais 55 avisos".
- **Risco:** o mestre aprende a ignorar as Ações antes de surgir um aviso que importa. Só achei "Dispensar" aluno por aluno, ou desligar o sinal inteiro em Prazos e mensagens.
- **Depende dos dados:** falta a data do último grau em muitos (ver problemas-cadastro, 11).
- **Esperado:** graduação não ser chamada de urgente; juntar num aviso só ("51 prontos: ver a lista").
- **Captura:** 04-acoes, 24-urgente, 36-visao-fim. **Código:** src/app/app/[academySlug]/home-highlight.ts.

**M3. O botão principal do dono abre a chamada da aula de outro professor (app)**
- **Passos:** Visão geral, como Raul, às 18h50.
- **Vi:** "Infantil está acontecendo agora. Abrir chamada", que é da Lia. A dele, das 19h15, fica numa linha pequena. Às 18h53, "Continuar chamada" abria a chamada que a Lia estava fazendo. Às 19h00 o cartão mudou para a aula dele, certo.
- **Causa:** a ficha de quem vê só é lida quando o papel é professor; o dono que dá aula fica sem ela.
- **Esperado:** se o dono tem ficha de professor, a aula dele vem primeiro; a dos outros vem com o nome de quem dá.
- **Captura:** 01b-dobra, 23-visao-1900. **Código:** src/app/app/[academySlug]/page.tsx:167.

**M4. "Mãe" no Novo aluno não vira responsável legal (app; é o problema 3 do cadastro, agora em outra tela)**
- **Passos:** Novo aluno, menor, Veio experimentar, responsável novo, parentesco Mãe, sem tocar na caixa "É responsável legal".
- **Vi:** salva sem avisar. A ficha diz "Responsável: Patrícia, mãe" e, logo abaixo, "Vincule o responsável legal". Para acertar: Mudar parentesco, caixa, Salvar (3 toques, fora voltar à ficha).
- **Captura:** 18-theo-salvo, 21-parentesco. **Código:** src/components/students/guardian-fields.tsx:143, student-form.tsx:229. Na conversão de interessado a caixa já vem marcada (leads/[leadId]/convert/page.tsx:67).

**M5. Quem se matricula hoje fica com a cobrança desde dezembro (app)**
- **Passos:** Novo aluno, Já se matriculou, plano Mensal, sem mexer em "Começa em".
- **Vi:** vem 21/12/2026; todos os outros planos começam em 01/01/2027. A ficha diz "Não falta nada. A mensalidade de dezembro de 2026 sai em Gerar mensalidades". O texto avisa que o mês vem cheio.
- **Risco:** se alguém gerar dezembro, o Jonas é cobrado em R$ 180 por 10 dias. O padrão pode ser o certo para outra academia: é decisão do mestre.
- **Esperado:** oferecer "a partir do mês que vem", como na planilha.
- **Captura:** 14-sem-ciencia, 15-dobra. **Código:** src/components/finance/student/plan-fields.tsx.

**M6. O material do mestre não ensina a chamada (documento)**
- **Vi:** o guia do mestre não tem as palavras "chamada" nem "frequência". No PILOT_TRAINING, a chamada só está no bloco 2, do professor. Raul dá 6 das 13 aulas da semana.
- **Esperado:** um passo de chamada no guia do mestre, com "esqueceu de abrir" e "não houve aula".

### Pequeno

- **M7. A aula das 7h esquecida não chama atenção no mesmo dia.** Às 18h50 ela aparece na Agenda como "Não aberta", com o mesmo botão da aula das 19h15, que ainda não começou. Nada diz que já passou. Raul acha porque é a primeira da lista. Captura 01.
- **M8. Se ninguém abrir nenhuma chamada no primeiro dia, o dia seguinte não avisa.** "Aulas sem chamada" só conta a partir do dia da primeira chamada aberta. Li no código, não testei. Evita barulho, mas a academia que mais precisa do lembrete não o recebe. src/lib/data/attendance.ts:536.
- **M9. Segundo irmão: a mãe é procurada numa lista de 27 nomes.** "Cadastrar outro aluno" abre vazio; é preciso tocar em "Já cadastrado", achar a Patrícia (há duas), repetir o parentesco e a caixa. Um "Cadastrar irmão" resolveria. Captura 19.
- **M10. Sábado 19/12 sem saída para "não houve aula".** Quem abre esse dia lê "1 aula do dia sem chamada. Abra a chamada"; o cartão só tem "Abrir chamada". Captura 05-sabado.

## O que funcionou
- Aula do Feminino de 19/12: **não gerou aviso** nenhum, nem depois das chamadas de hoje. Raul não precisa fazer nada.
- Chamada atrasada: 8 toques, da Visão geral ao fechamento.
- O aluno novo entrou na lista das 19h15 sem mais nada.
- Fechar antes da hora avisa ("ainda não terminou: vai até 20:30") e diz quantos vão ficar com falta.
- Esquecer a caixa de ciência não apaga o que foi digitado.
- Mural: 5 toques, e o texto copiado para o WhatsApp sai pronto.

## Erros dos meus scripts (não são do app)
Busca errada do botão "Já se matriculou" e uma função minha que não aceitava expressão regular. Refeitos pela tela.

## Rodada 2, ter 22/12, 19h05 a 19h10

### Impede
Nenhum.

### Atrapalha

**M11. A busca de Alunos não acha pelo responsável (app)**
- **Passos:** a mãe liga: "sou a Neide". Alunos, buscar "Neide"; depois, buscar o telefone novo dela.
- **Vi:** "0 alunos para Neide", e zero também para o telefone. Só achei a ficha pelo nome da filha. No Financeiro, a mesma busca pela mãe funciona (ver problemas-financeiro, "O que está certo").
- **Esperado:** achar por nome e telefone do responsável, como no Financeiro.
- **Captura:** 59-busca-neide. **Código:** src/app/app/[academySlug]/students/page.tsx.

**M12. Criança sem responsável não aparece em lugar nenhum (app)**
- **Passos:** procurar quem está com cadastro incompleto. O Kaique, 8 anos, estava sem responsável e sem telefone.
- **Vi:** Visão geral e Ações não dizem nada. Alunos → "Para completar" responde "Nenhum aluno para completar": o filtro só olha Ativos sem turma ou plano. Na lista de Experimentais, o Kaique é igual aos outros. Só a ficha avisa.
- **Risco:** a criança treina e a academia não tem para quem ligar.
- **Esperado:** "Para completar" incluir menor sem responsável legal, seja qual for o status.
- **Captura:** 44-completar, 44b-experimental.

**M13. O interessado do site fica no fim da Visão geral (app)**
- **Passos:** enviar o formulário do site e abrir a Visão geral.
- **Vi:** "1 novo" só no penúltimo cartão, quase 3 telas abaixo. O destaque e as Ações não mudam: Ações seguem com os 56 de graduação, e o aviso de interessado só nasce depois do prazo em horas.
- **Efeito:** quem não rola a tela não descobre.
- **Esperado:** interessado novo subir para perto do topo ou aparecer no menu.
- **Captura:** 64-visao-lead. Soma ao M2.

**M14. Trancar ou desistir não para a cobrança já gerada (app; é o problema 10 do financeiro, visto pelo mestre)**
- **Passos:** Vinícius para Afastado, Priscila para Cancelado.
- **Vi:** a tela avisa bem, antes de salvar, e com o link do mês. Mas janeiro já tinha sido gerado, e os dois seguem com R$ 180 em aberto. São mais três passos: cancelar a mensalidade, voltar à ficha, Anular ligação. Não fiz: ficou para a Bete.
- **Falta também:** não há data de volta. "Tranca por 2 meses" só cabe no motivo, e não achei onde pedir para ser lembrado.
- **Captura:** 57-cancelar, 56-afastado.

### Pequeno

- **M15. Não dá para deixar a graduação de sexta pronta.** A data só vai até hoje. O passo de confirmação é claro (72-confirma), mas é um aluno por vez, no dia. Com data futura, a tela ainda abre um campo "Justificativa" que não tem a ver com o erro (71-sexta).
- **M16. Os 56 avisos não ajudam a escolher.** Não há ordem por tempo nem por presença; as aulas são "0 ou 1, dados parciais". A tela de Graduações ajuda mais: mostra o tempo desde o último grau.
- **M17. Contagens que não batem.** Priscila saiu e Graduações caiu para 55, mas Ações continuou em 56: o cálculo dos avisos de graduação roda uma vez por dia (src/lib/data/actions.ts, refreshGraduationAlerts). Na turma, o topo diz 24 alunos e a lista diz 25, porque a lista conta a cancelada.
- **M18. Salvar telefone do responsável ou nome do aluno volta à ficha sem dizer "salvo".** Os dados foram gravados. Captura 61-manoela.
- **M19. Depois de "Mudar status", a mensagem é só "Status atualizado".** O que ainda falta (o plano) está no topo da ficha, fora da tela. Captura 52-status-ok.
- **M20. "Matrículas" com dois números.** No mesmo momento, a Visão geral dizia 7 com data em dezembro e Resultados dizia 1 nova. Devem ser regras diferentes; não li qual.

### Voltou a acontecer
- **M3:** o botão principal abriu a chamada do Caio, num dia em que o Raul nem dá aula.
- **M5:** Clarice entrou com o plano desde 22/12, e dezembro voltou a oferecer cobrança.
- **M9:** a terceira irmã pediu de novo mãe, parentesco e caixa.

### O que funcionou
- Fichas de ontem: os três fechamentos e os 72,4% dos Resultados batem com a minha conta e a da Lia. A Visão geral em si só mostra o 72%; o resto está em Frequência → Ontem.
- Agendar aula experimental num dia sem aquela turma: avisa e deixa seguir se for aula extra.
- Corrigir o nome do filho e o telefone da mãe é simples depois de achar a ficha.

### Erros dos meus scripts
Dois campos "Começa em" confundidos e um botão coberto pelo próprio campo. Refeitos.

### Correção da rodada 1
O total de janeiro que escrevi (R$ 13.030,00) ignorava duas mudanças da Bete. O certo naquele momento era R$ 12.952,00.

## Rodada 3, qua 23/12, 19h20 a 19h24

### Impede
Nenhum.

### Atrapalha

**M21. Aluno repetido com o nome um pouco diferente entra sem aviso (app)**
- **Passos:** Novo aluno, "Carlos E. Pacheco", com o mesmo nascimento e o mesmo telefone do Carlos Eduardo Pacheco (0017).
- **Vi:** "Aluno cadastrado. Não falta nada", com turma e plano. Com o nome igual (testei "carlos eduardo pacheco"), o aviso aparece, não salva e leva à ficha certa.
- **Causa:** a procura exige o mesmo nome, ou o mesmo responsável, no mesmo nascimento. O telefone e o e-mail do próprio aluno não contam, então para adulto só o nome vale.
- **Esperado:** mesmo nascimento com o mesmo telefone ou e-mail também avisar.
- **Captura:** 87-dobro, 91-aviso-igual. **Código:** src/lib/data/students.ts:471 (findSameStudents).

**M22. Horário novo de turma vale na hora; não dá para marcar "a partir de janeiro" (app)**
- **Passos:** Turmas, Feminino, Editar, 10:00 para 10:30, Salvar.
- **Vi:** não há campo de data nem aviso de quando passa a valer. O site público já mostra 10:30 hoje, e a aula de 26/12, ainda às 10h, passa a constar às 10:30.
- **O passado ficou certo:** 19/12 continua às 10:00, com o aviso "Este horário já saiu da grade. Só abra se houve aula".
- **Contorno:** mudar só depois da última aula no horário antigo. A tela não diz isso.
- **Captura:** 92-feminino, 95-salvo, 96-sabado-19.

**M23. Não há como dizer que alunos vão viajar (app)**
- **Procurei** na ficha, em Ações e em Prazos e mensagens. Não há ausência combinada nem data de volta, e nada para várias pessoas de uma vez.
- **O que existe:** passar para Afastado, um por um, e depois voltar um por um (o plano continua cobrando); ou esperar o aviso nascer (7 dias sem treinar) e usar "Lembrar depois", também um por um.
- **Efeito provável:** 6 avisos "Sem treinar" por volta de 30/12, a conferir na rodada 5.
- **Esperado:** "Ausência combinada até" na ficha. Resolveria também a data de volta do Vinícius (M14).

### Pequeno

- **M24. Arquivar não fala do plano.** Antes de confirmar, a tela só diz "O histórico fica guardado". Depois, a ficha avisa: "Aluno arquivado com plano aberto". Pelo código, arquivado não entra em Gerar mensalidades. A ficha repetida continua na lista da turma: 16 alunos no topo, 17 na lista (como no M17). Captura 88, 89.
- **M25. Não há excluir nem juntar fichas.** Arquivar resolve o caso, mas o que entrasse na ficha repetida (presença, pagamento) ficaria nela.
- **M26. "Virou aluno" quase todo preenchido, menos o que o app já sabe.** A turma aparece como "Pediu: Infantil", sem vir marcada, e o plano começa hoje (M5 de novo).

### Voltou a acontecer
- **M7, pior hoje:** a aula das 7h ficou sem chamada. O destaque da Visão geral lembra que "a chamada de Infantil continua aberta", mas não diz nada da que nem foi aberta. Ela só aparece como "Não aberta" na Agenda. Capturas 80, 97.
- **M2:** 55 avisos de graduação seguem na frente.

### O que funcionou
- Acompanhar de casa: a Visão geral mostra na Agenda quem deu cada aula e quantos foram marcados. Trocou o nome para Caio Ferraz assim que ele abriu a chamada.
- Limite: com a chamada aberta, aparece "23 de 23 marcados", e não os presentes. Para saber que foram 18 é preciso abrir a chamada (1 toque).
- Priscila fora da chamada e Vinícius em Afastados, como devia. O William entrou.
- "Virou aluno" avisa antes que as observações serão apagadas, já traz o pai como responsável legal e liga tudo num envio.

## Rodada 4, sex 25/12, 10h00 a 10h04

### Impede
**M27. O certificado do Breno ou da Beatriz não pode ser emitido (regra do app, sem explicação na tela)**
- **Passos:** aprovar um grau; Graduações → Certificados.
- **Vi:** "Nenhuma troca de faixa no período. Os certificados aparecem aqui depois que o mestre aprova a graduação". Ele acabou de aprovar duas. A ficha também não diz nada.
- **Por quê:** é decisão do projeto (SPRINT_06A, C3): só troca de faixa gera certificado. Grau só com "Certificado também nos graus", que fica na Plataforma, com a BeltFlow. Não liguei.
- **Esperado:** a tela dizer que grau não gera certificado, e com quem pedir. O fundador precisa saber disso antes da conversa.
- **Captura:** 121-certificados.

### Atrapalha

**M28. Não há resposta pronta para "como foi a semana?" (app)**
- **Presença:** só o total do mês, em Resultados (76,0%, 111 de 146). Não achei recorte por semana.
- **Quem faltou:** a lista de Resultados → Frequência tem 146 linhas, uma por aluno e aula, com presentes e faltas juntos, sem filtro que eu tenha visto. Para saber quem faltou às duas aulas, é preciso abrir aula por aula. As Ações só avisam depois de 7 dias.
- **Quanto entrou:** o Financeiro abre em dezembro, "Nenhuma mensalidade", e a Visão geral repete isso. Os R$ 2.502,00 estão em "Recebido em janeiro de 2027", embora tenham entrado em 22 e 23/12 (ver problemas-financeiro, 8).
- **Esperado:** um resumo da semana: aulas dadas, presença, quem faltou a todas, entradas, saídas, dinheiro recebido e pendências.
- **Captura:** 110-visao, 112-result, 118-freq-registros, 119-fin.

**M29. O recesso é resolvido aula por aula, e só depois (app; completa o M1)**
- **Medido:** em "Aulas sem chamada", 2 toques e o motivo escrito por aula. No próprio dia não há "Não houve aula": é preciso abrir a chamada e cancelar, 3 toques e o motivo.
- **Recesso inteiro (8 aulas):** 16 toques e 8 motivos, se ele esperar o dia seguinte de cada data. O motivo não se repete sozinho.
- **Antes do dia:** não dá. As datas da tela param em hoje.
- **Captura:** 113-nao-houve, 115-cancelar.

**M30. O repetido arquivado conta como matrícula nova (app)**
- **Vi:** Resultados → Novas matrículas mostra 6, e uma é o "Carlos E. Pacheco", a ficha repetida que arquivei. O certo são 5: Jonas, Clarice, Lara, Theo e Otto.
- **Risco:** é o número que se compara com "5 por mês" de antes.
- **Esperado:** poder marcar a ficha como repetida, ou não contar a arquivada sem nenhuma presença.

### Pequeno

- **M31. Preencher o e-mail de um adulto tira o mestre da lista de convites.** Depois de salvar, cai na ficha. O link de corrigir o e-mail do responsável leva a página de volta (`from`); o do aluno, não. Dá para convidar pela ficha, mas lá não há "Abrir WhatsApp", só copiar. Captura 106 a 108.
- **M32. O aviso "Pronto para avaliação" continuou na ficha da Beatriz logo depois de aprovar.** Sumiu quando abri as Ações (55 para 53).
- **M33. "Experimentais sem plano: Cecília entrou há 1023 dias".** Conta da data de matrícula antiga. Como sinal de quem precisa decidir, confunde.

### O que Resultados diz com uma semana
- **Frequência:** a conta está certa (111/146 = 76,0%), mas compara 8 aulas de três dias com um mês do caderno (55%). Não dá para dizer que melhorou.
- **Inadimplência e Retenção:** "Sem dados", o que é honesto.
- **Conversão:** 100%, de 1 interessado. Certo e sem significado.
- **Novas matrículas:** errado por 1 (M30).
- Falta marcar "desde quando usa o BeltFlow". A tela pede; não marquei, é do fundador com o mestre.

### O que funcionou
- **Convites:** responsável, 3 toques; adulto com e-mail, 1; adulto sem e-mail, 5. Mais 1 para abrir o WhatsApp. Uma conferência só valeu para os 3 filhos da Patrícia.
- "Aulas sem chamada" listou exatamente as 3 que faltavam, e a Visão geral avisou, embaixo da Agenda.
- "Não houve aula" explica como desfazer.
- Chamada atrasada de quarta: 14 toques.
- Conferi a aprovação dos dois graus na frase de confirmação antes de tocar.

## Rodada 5, seg 28/12, 18h50 a 18h55

### Impede
Nenhum.

### Atrapalha

**M34. Não há gesto que baixe os 53 avisos de graduação (app)**
- **Passos:** Ações → Prazos e mensagens → desmarcar "Pronto para avaliação" → Salvar prazos (2 toques).
- **Vi:** "Configuração salva", e as Ações continuam com os 53. O destaque da Visão geral também. Dispensar é um por um (3 toques ou mais em cada).
- **No dia seguinte:** pelo código, nada muda: "o aviso aberto de um tipo desligado só fecha quando a condição acaba". Desligar só impede avisos novos. **A conferir na rodada 6**; deixei desligado.
- **Contradiz a tela:** "Desligue o que não ajuda a sua academia".
- **Esperado:** desligar tirar da lista os que estão abertos, ou um "Dispensar todos deste grupo".
- **Captura:** 138-desligar, 139-acoes-limpas. **Código:** supabase/migrations/20261228000400_actions_review_fixes.sql:320.

**M35. Chamada esquecida vira mensagem errada para quem treinou (app; processo)**
- **Passos:** a Mônica treinou no Feminino de 26/12, mas ninguém abriu essa chamada. Na segunda, ela apareceu em "Sem treinar: não treina há 7 dias". Raul mandou "Sentimos sua falta" (no ensaio, sem enviar). Só depois veio o recado da Lia.
- **Vi:** o cartão do aviso não diz que há uma aula da turma dela sem chamada. Isso estava só na Visão geral e em Frequência.
- **Esperado:** no aviso, "o Feminino de 26/12 está sem chamada: confira antes de escrever".

**M36. Reativar para corrigir o passado cria "matrícula nova" (app)**
- **Passos:** Mônica já Cancelada; fazer a chamada de sábado. Ela não aparece na lista nem em "Incluir avulso", mesmo estando na turma naquele dia. A tela manda ativar na ficha. Ativei, marquei presente, cancelei de novo.
- **Vi:** Resultados → Novas matrículas foi para 7, com "MÔNICA PRESTES DUARTE, 28/12/2026, Matrícula nova". São 5 de verdade (soma ao M30).
- **Esperado:** a chamada de um dia passado listar quem estava na turma naquele dia; e volta no mesmo dia da saída não contar.
- **Captura:** 142-avulso.

**M37. Quem nunca veio não tem botão de mensagem (app)**
- **Vi:** "Ainda não vieram" é uma lista certa e útil, mas cada linha só abre a ficha. "Sem treinar" tem Abrir WhatsApp e Registrar contato. São justamente os que mais precisam de um contato: 8 pessoas, contra 4 (2 de verdade) em "Sem treinar".
- **Captura:** 132-dobra.

### Pequeno

- **M38. "Já são 7 dias" no recesso.** A mensagem pronta é gentil e serve, mas conta 24 e 25/12, quando não houve aula. No fim de ano pode soar como cobrança; Raul pode editar antes de enviar.
- **M39. O aviso demora alguns minutos para notar a presença.** Hugo e Leonardo foram marcados presentes às 18h50 e ainda estavam em "Sem treinar". Saíram quando salvei os prazos. O código fala em 10 minutos.
- **M40. O e-mail de alguém da equipe não se troca no app.** Equipe só tem papel e remover; Minha conta mostra o e-mail sem editar. OPERATIONS.md prevê a troca pela BeltFlow, só para o dono. Uma linha em Equipe ("para trocar o e-mail, fale com a BeltFlow") evitaria a busca.
- **M41. O link trocado ainda abre a página normal do convite.** A família não lê ali que ele não vale mais. Não fui até o aceite para ver quando ela descobre. No banco, o primeiro convite está revogado.
- **M42. Desligar "Aprova graduações" vale no primeiro toque; ligar pede confirmação.** Faz sentido por segurança, mas um toque sem querer tira a permissão. A mensagem aparece na hora. Captura 153.

### Quem sumiu: minha conta e a do app

| Grupo | À mão | No app |
|---|---|---|
| Última presença em 21/12 ou antes, ativo, com aula perdida | Everton e Mônica (Hugo e Leonardo até eu fechar a chamada das 7h) | Os mesmos 4 |
| Nunca veio, primeira falta em 21/12 | Alan, Arthur, Daniel, Henrique, Kátia, Sérgio, Sofia, Valentina | Os mesmos 8 (7 depois da correção do Alan) |
| Primeira falta em 22/12 | Paula, Tomás, Uriel, Vicente, Yago, Yuri | Não aparecem: completam 7 dias amanhã |
| Só faltas justificadas | Pedro | Não aparece, certo |
| Viajantes | Treinaram em 23/12 | Não aparecem hoje; devem aparecer em 30/12 |

- Wagner tinha só justificadas e levou falta hoje: deve entrar em "Ainda não vieram" depois.
- **Visibilidade:** nas Ações, "Sem treinar" vem antes dos 54 de graduação, com filtro próprio. Boa ordem. "Ainda não vieram" fica depois deles ou num filtro que some para a direita no celular.

### O que funcionou
- "Mandou a mensagem? Sim, mandei / Não mandei" e "O aviso volta em 31/12 se nada mudar". Mensagem: 2 toques. Resposta registrada: 4 toques.
- Convite perdido: a lista mostra "Criar outro link" e avisa que o de antes deixa de funcionar (2 toques).
- "Conferiu por engano? Desfazer" explica o efeito antes de confirmar. Para quem já entrou, o caminho é outro: "Revogar acesso" na ficha do responsável, ou desvincular na ficha da criança. Não executei.
- Corrigir a chamada do Alan, de 5 dias atrás, levou 1 toque na chamada.

### Erros dos meus scripts
Peguei o cartão de graduação da Mônica no lugar do de "Sem treinar", e errei o botão da marca da Lia, que ficou desligada por alguns segundos a mais. Refeitos.

## Rodada 6, sex 01/01/2027, 9h00 a 9h02

### Atrapalha
- **M34 confirmado.** Quatro dias depois de desligar o aviso, os 53 de graduação continuam nas Ações. O interruptor segue desligado.
- **M43. Voltar do recesso enche a lista de sumidos (app).** "Sem treinar" foi de 0 para 16, com "não treina há 9 dias". Dos 16, 15 perderam uma única aula; só o Everton perdeu três. Os dias sem aula contam. Os seis viajantes estão entre eles (M23). A conta do app segue a regra e bate com a minha: 16 e 13. Captura 162.

### Pequeno
- **M44. As saídas de dezembro não aparecem em Resultados.** Saíram duas (Priscila e Mônica). Retenção diz "Sem dados", porque ninguém estava ativo em 1º/12, e não há contagem de saídas. Em fevereiro acontecerá o mesmo: quem começa no meio do mês só vê retenção no mês seguinte.
- **M1/M29, total medido:** 13 aulas de recesso (24/12 a 1º/01), 31 toques e 13 motivos escritos. Hoje: 9 aulas, 21 toques.

### O que funcionou
- Virada do mês e do ano: nada quebrou. A Visão geral passou para janeiro sozinha, e o cartão de Mensalidades agora mostra os R$ 2.502,00. Resultados de janeiro diz "Sem dados" onde não há, com dezembro a um toque.
- "Aulas sem chamada" trouxe as 7 certas, com o ano nas datas.
- O login valeu sem entrar de novo.
