# Lacunas para as primeiras quatro semanas do piloto

> 24/12/2026. Cinco agentes levantaram, um sexto conferiu cada uma no código e nas decisões, e juntou as repetidas. O plano que saiu daqui: `docs/sprints/SPRINT_15_PLAN.md`.

## Ficaram de pé

### Gerar mensalidades mostrando quem está afastado, quem ficou sem plano e quanto vai sair

Valor alto; esforço pequeno.

Acontece em 01/03, na primeira cobrança pelo sistema. Quem foi marcado como Afastado depois da importação é cobrado inteiro, e a tela só cita inativos e cancelados. A importação e o guia impresso do mestre dizem o contrário: afastado não é cobrado. No outro sentido, o aluno novo cadastrado pelo professor ou pelo administrador nasce sem plano, porque só dono e financeiro ligam plano, e nenhuma tela lista os ativos sem plano. A confirmação também só diz quantas serão geradas: nem o total, nem o valor por plano, nem o vencimento. O mínimo é mostrar, em Gerar mensalidades, 'Afastados que serão cobrados' e 'Ativos sem plano', com nome e link, mais o total e os vencimentos antes de confirmar. Ao mudar alguém para Afastado, uma linha avisa que o plano continua. Do pedido de desfazer a geração entrou só essa conferência antes de gravar; o desfazer em lote ficou fora.

**Do fundador:** Nada para os avisos. Só para o app parar de cobrar sozinho: quem tranca não paga nada, ou paga uma parte?

*Onde conferir:* Conferido lendo o código, sem rodar. A geração só pula arquivado e ligação anulada: supabase/migrations/20270101000700_invoice_due_dates.sql:105-111. O aviso só vale para inativo e cancelado: src/lib/finance/domain.ts:212-214 e src/lib/data/finance.ts:657-660; o teste confirma em tests/unit/finance-domain.test.ts:255. A prévia só traz contagens: src/components/finance/invoices/view.ts:234-257; a confirmação está em src/components/finance/invoices/generate-invoices.tsx:221-227. O que o app promete: src/components/import/student-import-flow.tsx:1273, docs/guides/guia-mestre.html:103 e a decisão D-10d-7 em docs/DECISIONS.md:655. Procurei 'sem plano' em src e supabase/migrations: só aparece na ficha, no fim da importação e na assinatura da BeltFlow.

### Convidar a turma para o portal numa tela só, já com a conferência do responsável

Valor alto; esforço medio.

Está marcado para 22/02, com 100 a 200 alunos. Hoje o convite só nasce dentro de uma ficha, e o do responsável fica na página de edição dele. O filtro 'Acesso ao portal' olha só a conta do próprio aluno, então criança aparece sempre como Sem acesso. O responsável que aceita antes da conferência entra e não vê nada, e nada avisa a academia. O plano da Sprint 07 já pedia convidar a turma sem abrir ficha por ficha, e o filtro não entregou isso. O mínimo é uma tela por turma, com uma linha por pessoa: o adulto, ou o responsável legal da criança. Cada linha mostra a situação (sem e-mail, sem convite, enviado, vencido, falta conferir, já entrou), deixa confirmar o vínculo antes do convite, o que o banco já aceita, e cria o convite abrindo o WhatsApp com o texto pronto. Quem envia é a pessoa; nada sai sozinho. O caso do filho que faz 18 anos ficou fora, por ser raro em quatro semanas.

**Do fundador:** Nada para a tela. Turma com mais de 30 pessoas passa do limite de 30 convites por hora: aumentar pede migration, e aplicá-la no beltflow-dev pede o 'pode'.

*Onde conferir:* Pedem: docs/PILOT_CALENDAR.md:34 e docs/sprints/SPRINT_07_PLAN.md:194. O convite só é criado em src/app/app/[academySlug]/students/[studentId]/page.tsx:617 e src/app/app/[academySlug]/guardians/[guardianId]/edit/page.tsx:135; o botão de confirmar o vínculo está só nessa segunda página, linha 161, embora docs/PILOT_TRAINING.md:57 mande procurar na ficha do aluno. Filtro só pela conta do aluno: src/lib/data/students.ts:94-104. Limite: supabase/migrations/20261231000100_pilot_readiness.sql:805. Conferir antes do aceite é permitido: supabase/migrations/20270101000800_access_and_invites.sql:409. O link com mensagem pronta já existe: src/lib/actions/messages.ts:258. Procurei convite em lote e lista de vínculos a conferir em src, supabase/migrations e docs: não há.

### Mostrar no dia seguinte a aula em que ninguém abriu a chamada

Valor alto; esforço pequeno.

Nas primeiras semanas alguém vai esquecer. A aula não conta na frequência nem na graduação, e quem treinou nela pode cair em 'Sem treinar'. No próprio dia, o cartão de destaque da Visão geral só fala disso se não houver nenhum aviso aberto em Ações. No dia seguinte nada fala: 'Chamadas em aberto' lista só a aula que alguém abriu, e a faixa dos 7 dias não marca falha. Dá para achar abrindo dia por dia, mas depois de 48 horas o professor não consegue mais abrir. O mínimo é listar, na Frequência e na Visão geral do dono, as aulas da grade dos últimos 7 dias sem chamada, com 'Fazer a chamada' e 'Não houve aula', esta podendo valer para o dia inteiro de uma vez. O cálculo de cada dia já existe, e o cancelamento usa funções que já existem, então não pede migration. Cancelar antes do dia ficou fora.

**Do fundador:** Nada.

*Onde conferir:* Conferido lendo o código. Só lista aula já aberta: src/lib/data/attendance.ts:405-424. O aviso de Ações vem antes, e a aula sem chamada só vale para hoje: src/app/app/[academySlug]/home-highlight.ts:148 e 192. Faixa sem marca: src/components/classes/attendance-week-strip.tsx. Prazo do professor: src/lib/classes/slots.ts:309-316. A conta do dia que dá para reaproveitar é mergeDaySlots, no mesmo arquivo. Abrir e cancelar: supabase/migrations/20261220000100_classes_attendance.sql:438 e 678. Pede: docs/PILOT_TRAINING.md:62.

### Conferir a cópia da nuvem sem pôr aluno de verdade no banco dos agentes

Valor alto; esforço pequeno.

O roteiro manda, no fim da primeira semana, restaurar a cópia da produção no banco local. É o mesmo banco que os agentes usam em testes e capturas. O script termina deixando os dados lá, também quando as contagens não batem, e eles só saem com um 'npm run db:reset' lembrado à mão. Com um agente rodando nessa hora, nome e telefone de criança chegam à IA, o que a regra do projeto e o termo do piloto proíbem. O teste também para quando o repositório tem uma migration que a produção não tem, o que é provável com o desenvolvimento andando. O mínimo é mandar a cópia que veio da nuvem para um banco descartável, comparar e apagar sozinho, dando certo ou errado. Junto vai uma linha no calendário: baixar a cópia das fotos antes de apagar os originais, em 19/02.

**Do fundador:** Nada para construir. A restauração continua sendo rodada por ele, no terminal dele, como já está no roteiro.

*Onde conferir:* Pedem a restauração: docs/CLOUD_RUNBOOK.md:131 e 158. O script recria e carrega o banco do app e não apaga no fim: scripts/restore-local.mjs:49; ele para se a última migration for diferente, na linha 40. O banco é o 'postgres' do contêiner local: scripts/lib/local-db.mjs:5-21. As cópias dos agentes saem dele: scripts/db-clones.mjs:5-6. A origem 'cloud' já fica gravada no meta.json: scripts/backup-cloud.mjs. Proíbem: CLAUDE.md:8 e docs/legal/PILOT_TERMS_DRAFT.md:55.

### Quem treina 2 ou 3 vezes por semana leva falta nos outros dias

Valor alto; esforço medio.

Fechar a chamada dá falta a todo matriculado sem marcação, e a matrícula não diz em que dias a pessoa treina. Numa turma de segunda a sexta, quem vem toda terça e quinta fica com 40% na ficha e no portal, mesmo cumprindo tudo. A turma ainda pode abrir o aviso de baixa frequência com 4 chamadas fechadas. É esse número que vai ser comparado com o de antes em 15/03. Os dados de demonstração têm o mesmo problema: plano 'Adulto 2x por semana' numa turma de três dias. Não achei decisão sobre isso: a D-S3-3 aprovou a conta, não quem é esperado em cada dia. Ressalva: se as turmas do mestre já forem separadas por dia, o problema quase não aparece, e a folha da conversa não pergunta isso. O mínimo é pôr os dias de treino na matrícula, com vazio valendo todos os dias, como hoje, e só dar falta no dia esperado. A conta da frequência não muda.

**Do fundador:** Escolher a regra: dias de treino por aluno, que eu recomendo, ou deixar como está. E o 'pode' para aplicar a migration no beltflow-dev.

*Onde conferir:* A falta automática nasce só no fechamento, para todo matriculado: supabase/migrations/20270101000500_attendance_truth.sql:225-238. A matrícula só tem início e fim: supabase/migrations/20261220000100_classes_attendance.sql:83-97. Aviso de turma: supabase/migrations/20270101001800_rehearsal_fixes.sql:261. O aluno vê o percentual e as faltas: src/components/portal/home.tsx:144. A definição do projeto fala em sessões esperadas: docs/OUTCOMES.md:18. Demonstração: supabase/seed.sql:163 e 422. Procurei dias por aluno em src, supabase/migrations e docs: não há.

### Reenviar a chamada sozinha quando o sinal voltar

Valor medio; esforço pequeno.

Sem sinal, as marcações ficam 'Sem confirmação' e só saem se o professor tocar em 'Tentar todas'. Quando a conexão volta, a tela só lê o banco, não reenvia. Se ele fechar o app antes, a fila some com a aba, e sobra uma chamada aberta e vazia; quem fechar essa chamada dá falta a quem treinou. Existe um caminho hoje, porque o guia impresso ensina a tocar em 'Tentar de novo'. Mas o passo 3.4 do roteiro de testes do fundador espera que a marcação seja gravada ao religar a internet, e pelo código isso não acontece sozinho. Não é o modo offline, que ficou para depois da conversa com o mestre. É só reenviar quando a conexão volta, e o banco já ignora marcação repetida. Guardar a fila depois de fechar o app é um segundo passo.

**Do fundador:** Nada para o reenvio. Guardar a fila no aparelho depois de fechar o app muda o inventário que vai ao advogado até 04/01, e isso é decisão dele.

*Onde conferir:* Ao voltar a conexão, a tela só busca o retrato, e só com nada a caminho: src/components/classes/roll-refresh.ts:68-93. A fila fica no sessionStorage, por até 12 horas: src/components/classes/roll-tab.ts:60. O próprio teste religa a rede e precisa tocar em 'Tentar todas': tests/e2e/attendance-mobile.spec.ts:607-609. Esperado pelo fundador: docs/TEST_SCRIPT.md:28. Guia do professor: docs/guides/guia-professor.html:70. Risco já anotado: docs/sprints/SPRINT_03.md:126-127. Inventário: docs/legal/DATA_INVENTORY.md:277.

### Juntar numa lista os alunos ativos que ainda não treinaram nenhuma vez

Valor medio; esforço pequeno como lista em Ações; medio se virar um tipo novo de aviso.

Em 15/02 a base inteira entra sem nenhuma presença. Quem sumiu no recesso leva falta em toda chamada, mas 'Sem treinar' e 'Possível abandono' só olham quem já teve presença no BeltFlow. Essa gente continua contando como ativa, puxa a frequência para baixo e recebe a mensalidade de março. O professor até vê o nome sem marcação na chamada, mas nenhuma lista junta quem está assim. A regra veio do plano da Sprint 08, aprovado antes de existir a importação da base inteira. O mínimo é uma lista em Ações, 'Ativos que ainda não treinaram', com a data da primeira aula perdida. Uma lista só, para não abrir dezenas de avisos no mesmo dia.

**Do fundador:** Como lista, nada. Para virar aviso, o sim dele: muda a regra 'aluno sem nenhuma presença não gera aviso', do plano da Sprint 08.

*Onde conferir:* A conta parte só de quem tem marcação 'present': supabase/migrations/20270101001800_rehearsal_fixes.sql:149-167. Texto do aviso: src/lib/actions/domain.ts:168. Regra aprovada: docs/sprints/SPRINT_08_PLAN.md:54. A lista de alunos só filtra por situação e portal: src/app/app/[academySlug]/students/page.tsx:149-157. A turma mostra nome, matrícula, idade e início: src/components/classes/enroll-list.tsx. Procurei 'última presença' em src: só aparece dentro dos avisos.

### Avisar na prévia da planilha quando dois responsáveis têm o mesmo e-mail

Valor medio; esforço pequeno.

Duas crianças na planilha, com responsáveis de nomes diferentes e o mesmo e-mail: o da casa, ou um repetido só para preencher a coluna. A segunda ficha é ligada ao primeiro responsável, com o parentesco do outro, e o nome e o telefone do segundo não são gravados. A prévia mostra o nome da planilha, como se ele fosse entrar. A regra 'mesmo e-mail é a mesma pessoa' já está decidida, e a decisão diz que a tela explica. O cadastro manual explica; a importação, não. É pouco comum, mas a importação acontece uma vez, em 06/02, e a planilha é apagada em 7 dias; depois disso não há de onde corrigir. É um defeito pequeno: a prévia aponta as linhas e pede para corrigir o e-mail ou deixar só o telefone.

**Do fundador:** Nada.

*Onde conferir:* Achado por leitura, sem rodar. O e-mail é a chave, e o responsável criado antes no mesmo arquivo é reaproveitado sem nota, porque a nota só sai para quem já estava na academia: supabase/migrations/20270101001100_import_classes_plans.sql:499-513 e 534-548. A prévia mostra o que está na planilha: src/components/import/student-import-flow.tsx:803-808 e src/lib/import/students.ts:1184. O aviso do cadastro manual: src/lib/students/guardian-messages.ts:46-69. Decisão: docs/DECISIONS.md:603. O teste do banco só cobre irmãos com o mesmo responsável: supabase/tests/database/42_student_import.sql:162.

## Derrubadas

- **Registrar se o interessado veio à aula experimental, e lembrar de chamar quem veio.** Confirmada no código, mas ficou em nono lugar. Já existe um caminho: 'Virou aluno' como Experimental antes da aula põe a pessoa na chamada com o selo (docs/sprints/SPRINT_07_PLAN.md:182), e a etapa 'Aula agendada' mostra quantos faltam fechar. Se sobrar tempo, o conserto barato não pede migration: subir para o topo de Interessados quem tem aula que já passou, e trocar a frase 'registre como foi', que pede um registro que não existe (src/components/leads/view.ts:289).
- **No dia da aula experimental, o professor não sabe quem vem nem tem onde marcar se a pessoa veio.** Repete a anterior. A parte nova, o professor ver quem vem, esbarra na D-S7-11, que deixou os interessados só com dono e administrador. Quem é matriculado como Experimental antes da aula já aparece na chamada dele.
- **Desconto: a planilha não traz, e não dá para descontar só um mês.** Decisão já tomada: na Sprint 10d o desconto ficou na ficha, o fundador confirmou em 22/12, e uma coluna de desconto foi deixada para depois do piloto. O desconto de um mês só tem saída hoje: ligar com desconto e, no dia 1º seguinte, trocar para o mesmo plano sem desconto. Vale só um retoque: a importação cita 10 nomes e resume o resto em 'mais N' (src/components/import/student-import-flow.tsx:1188-1200).
- **Aluno e responsável não têm como falar com a BeltFlow pelo portal.** O plano da Sprint 10, aprovado, deu esse canal só à equipe da academia. Quem atende aluno e responsável é a academia, e o guia do portal diz isso. Um canal direto da BeltFlow com pais muda os termos e o inventário, que dependem do advogado. O mestre repassa na conversa semanal. Basta trocar a frase do código do erro no portal para 'mande à sua academia'.
- **Guardar quem autorizou a foto do aluno, e quem não autorizou.** Decisão já tomada: as autorizações ficaram para depois do piloto no plano da Sprint 07 (docs/sprints/SPRINT_07_PLAN.md:31), e o texto é do advogado, adiado. No piloto, o mestre confirma por escrito que tem autorização antes de mandar as fotos (docs/ASSISTED_SETUP.md).
- **A aula do substituto fica no nome do titular, e não há conta de aulas por professor no mês.** Comissão de professor está fora do MVP (docs/sprints/SPRINT_05_PLAN.md:26), e ninguém sabe se este mestre paga por aula. O professor da aula já pode ser trocado na própria chamada.
- **Dizer no portal como pagar a mensalidade.** Os alunos do piloto já pagam a academia hoje e sabem como. Quem levantou o item reconhece que nenhum documento o pede. A chave Pix no portal ainda mudaria o inventário, que diz que nenhum campo pede dado bancário. Se fizer falta, um recado no Mural resolve.
- **Corrigir o e-mail na ficha tira a pessoa do portal, e a tela não avisa.** Confirmado que a tela não avisa, mas a regra foi aprovada pelo fundador. A consequência que importa, a pessoa ficar sem convite e ninguém ver, aparece na tela de convites por turma, o segundo item mantido. Uma linha de aviso nos dois formulários pode ir junto com ela.
- **Falar com a academia direto do portal: avisar falta, trocar de turma, corrigir um dado, sair.** Numa academia só, as famílias já falam com o mestre pelo WhatsApp. O botão só encurta um caminho que funciona. Mostrar na chamada a falta avisada é recurso novo, sem uso que o peça.
- **Aula que não vai ter continua como "Próximo treino" no portal.** Confirmado: não dá para cancelar a aula de um dia que ainda não chegou. Mas o portal só abre em 22/02, e até 14/03 não há feriado nacional. Sobra a exceção, e o Mural, feito para 'Sábado não tem treino', aparece antes do próximo treino no Início (decisão M7). Fica para quando o uso mostrar a falta.
- **A BeltFlow não vê se a academia está usando: falta a contagem de chamadas por dia na Plataforma.** A metade que serve ao mestre, a aula de ontem sem chamada, está no terceiro item mantido. A outra metade muda o que o inventário diz: a BeltFlow recebe só a contagem de alunos ativos (docs/legal/DATA_INVENTORY.md:38). Com uma academia, conversa semanal e o fundador no tatame no primeiro dia, dá para perguntar.
- **No dia da decisão (15/03), os Resultados não mostram as quatro semanas do piloto.** O relatório em PDF ou planilha foi deixado para depois do piloto no plano da Sprint 08. A tela Resultados já mostra fevereiro e março, cada mês ao lado dos números de antes. O que falta é uma data, não código: marcar uma segunda conferência em 01/04, com março inteiro, em docs/PILOT_CALENDAR.md.
- **Mensagem de problema e queda do app não avisam ninguém da BeltFlow.** A D-S10-8 deixou o e-mail para depois do SMTP próprio, previsto para 25/01. Com uma academia, quem está com a chamada travada às 19h fala com o mestre, e o roteiro já manda conferir os painéis todo dia na primeira semana. Um vigia de hora em hora no GitHub gastaria minutos que vão contar. Vale só lembrar a D-S10-8 no roteiro da subida, onde ela não entrou.
- **Quando salvar falha, nada fica registrado; e o código do erro só serve por um dia.** Confirmado: a falha inesperada ao salvar vira a frase genérica, sem código e sem linha no log do app. Mas o erro fica nos registros do banco no Supabase, e a D-10b-4 já escolheu não ter mais monitoramento agora. O conserto que vale é pequeno: registrar o código do banco em translateDbError (src/lib/errors.ts). Entra junto de qualquer sprint.
- **Publicar uma correção com a academia usando: sem caminho escrito, e o GitHub pode travar.** É roteiro de operação, não lacuna do app: cabe numa página antes da subida. Uma parte precisa ir para a lista do fundador: com o repositório privado, em 01/02, os minutos do GitHub passam a contar. Desde a meia-noite de 24/12 contei 35 rodadas e 341 minutos de relógio, cada rodada com dois trabalhos. Se os minutos acabarem sem cartão e limite de gasto, os dois checks param e nada entra no main, nem no dia da subida.
