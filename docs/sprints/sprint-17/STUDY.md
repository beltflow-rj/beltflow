# Estudo da Sprint 17 (25/12/2026)

> Três agentes levantaram o que falta entre agora e as primeiras oito semanas, um quarto escolheu, e um quinto conferiu o plano no código (`docs/sprints/SPRINT_17_PLAN.md`). Este arquivo guarda os candidatos inteiros, para as próximas escolhas. É o retrato do dia: confira no código antes de usar.

## Ordem escolhida

**Entram na Sprint 17**
1. Matricular um aluno novo num formulário só (uso): é a 17a. Tira trabalho da academia a partir de 12/02 e não muda o banco. Conferi no código: são mesmo cinco formulários, e nenhum guia ensina o caminho.
2. Aluno novo que fica Experimental e treina sem ser cobrado (uso): rede de segurança da 17a, confirmada no código. Duas correções ao levantamento: a ficha avisa para ativar, mas só antes de vincular o responsável; e o prazo de 14 dias deixaria passar, na geração de 01/03, quem entrou a partir de 16/02. Por isso a lista mostra todos, com os dias.
3. Registrar vários pagamentos de uma vez (uso): é a 17b. Volta todo mês, para a base inteira. A proteção contra pagamento em dobro já aceita o lote sem mudar o banco, e nenhuma decisão antiga fala contra.

**Vão à parte, já (roteiro, script e teste; não mudam o app)**
4. Testes do GitHub dentro da cota (operação): até 01/02. Refiz a conta com os dados salvos: 63 e 71 minutos por envio com código. A página do GitHub confirma: o Pro inclui US$ 18 por mês, cerca de 3.000 minutos, e a máquina do repositório privado tem metade dos núcleos.
5. Chave de produção e planilha dos alunos numa pasta à parte (operação): até 05/02. É a mesma regra da K4, agora também para a chave.
6. Publicar uma correção sem quebrar quem está com o app aberto (operação): até 05/02. "As migrations só acrescentam" não confere: 26 vezes uma função foi apagada e recriada, em 17 das 65 migrations.
7. Responder a quem quer ver os próprios dados (operação): até 22/02. Os termos do portal prometem, e o plano da Sprint 07 dizia "antes do piloto". Só a exclusão saiu.
8. Cópia da semana num comando só (operação): até 12/02, se couber. À mão já funciona.
9. Ensaiar em janeiro, na nuvem de teste (operação): o mais valioso dos que não são código. Pede hora marcada com ele e o "pode". A página do Supabase recomenda essa mesma cópia para projetos gratuitos.

**Fila: bons, mas não agora**
10. Aviso já respondido sai da frente (uso): primeiro da fila. É pequeno e de todo dia, mas muda duas regras aprovadas na Sprint 08.
11. Telas rápidas para a academia que chega depois (negócio): migration pequena, já indicada na Sprint 15. Melhor antes de 05/02, com o "pode".
12. Convite do portal com 30 dias (uso): migration pequena. Vai junto com a 11, a tempo de 22/02.
13. Plano certo na academia nova e piloto sem preço (negócio): o preço aparece mesmo, ao lado de "Sem cobrança". Duas linhas no roteiro de 05/02 resolvem quase tudo sem código: Mudar plano e contato de suporte.
14. Foto do aluno na chamada (uso): boa, mas mexe na parte que a Sprint 16 acabou de mudar. Esperar as primeiras aulas.
15. BeltFlow na tela do celular (uso): depende do endereço definitivo e de um iPhone e um Android de verdade.
16. Academia de demonstração (negócio): serve para vender, em abril. Até lá, basta a academia de teste dele.
17. Vigia de graça (operação): o caminho novo responde à recusa de 24/12, mas cria um repositório público e pede o "pode". Ver na semana da subida.
18. Avisar antes que um dia não tem treino (uso): é um feriado nas oito semanas, o Mural já avisa, e pede migration.
19. Página inicial para o dono interessado (negócio): só quando for vender. Pede o canal e o texto dele.
19a. "Salvo" fora da tela nos formulários compridos (uso), achado ao fechar a Sprint 16: em Configurações, no iPhone, a confirmação nasce no alto, longe do botão. `FormMessage` só leva o foco nos erros, e uns 30 formulários a usam: é uma decisão sobre a peça, e não um remendo por tela.
19b. Lista de academias da Plataforma (operação): corta em 1.000, o limite da API. Só importa com muitos clientes.
19c. Convite aceito no mesmo instante em que alguém desfaz a conferência (uso): a conta pode ser desligada. Raro; fechar pede mudar a função do banco.
19d. Formulário sem limite de espera (uso), achado ao fechar a Sprint 16: com o Wi-Fi sem internet, um envio preso segura também o menu e o voltar, e só recarregar solta. A chamada já corta aos 20 segundos; os outros formulários, não. O lugar é um só (`settleFormAction`), mas a importação da planilha e os lotes demoram de verdade: o limite tem de ser por formulário.
19e. Telefone de outro país (uso): a planilha guarda "+51 987 654 321" sem o "+", e o link do WhatsApp põe o 55 na frente: abre a conversa de outra pessoa, em Porto Alegre. Muito raro. Resolver de vez é guardar o código do país e acertar os números já gravados.
19f. Sobras do envio no ar (uso), achadas ao fechar a Sprint 16: **Cancelar** ainda vale durante o envio em Ações (`alert-actions.tsx`), Campeonatos (`archive-control.tsx`) e Interessados (`contact-form.tsx` e `stage-forms.tsx`). Em Anular graduação e Cancelar certificado, o motivo corrigido na espera se perde. Na plataforma, a nova versão do plano recusada volta com **Suporte prioritário** como estava antes. O jeito é o de sempre: `disabled={pending}` e `FormFields`. E, para quem usa teclado ou leitor de tela: com a resposta perdida ao encerrar ou anular um plano, fechar atualiza a ficha, o botão some, e o foco cai no começo da página; deveria ir para "Plano atual". Na Visão geral, com duas aulas ao mesmo tempo, a resposta "toque de novo em Abrir chamada" não diz a turma e fica acima do botão da outra: deveria dizer.
19g. Anotação comprida e em várias linhas na planilha separada por vírgula (uso, muito raro): com mais de 2.000 letras e vírgulas em todas as linhas, é recusada como se as aspas não fechassem (`holdsRows`, em `csv.ts`). A frase deveria admitir as duas causas.
19h. Marcar todos presentes com uma leitura perdida, ou com a página recarregada logo depois (uso, raro): cada aluno que o mestre já tinha marcado vira uma pergunta, e a frase diz que ele mudou "enquanto você estava sem sinal". Nada se perde. O jeito é guardar `all` também na fila da aba e na falha.
19i. Pagamento com a conta de outra pessoa da mesma academia no aparelho (uso), achado na revisão da 17b: entra em nome de quem está conectado, no de um e no de vários. A chamada já recusa (G14). Decidir para os dois juntos, com "Abrir chamada", "Aula extra" e "Não houve aula".
19j. **Sair** com um cadastro preenchido, e a pessoa escolhe ficar (uso, raro): as marcas de Registrar vários pagamentos, se houver, já foram apagadas. O formulário de sair deveria perguntar antes de limpar, como faz com a chamada.

**Situação em 25/12/2026, depois da Sprint 18:** feitos 19a, 19d, 19f, 19g, 19h e 19i. Continuam 19b, 19c, 19e e 19j. Entraram, achados na última conferência da 18, todos raros:

19k. Academia suspensa com a chamada aberta (uso): quando a academia volta, a tela não se atualiza sozinha; é preciso recarregar.
19l. Marcação recusada na suspensão, e outra pessoa marca e desmarca o mesmo aluno antes de a primeira voltar (uso): a guardada sai sozinha, porque o banco voltou a ficar como estava no toque.
19m. Aluno novo com plano (uso): liga o plano sem conferir a conta que abriu a aba, ao contrário do Financeiro.
19n. Buscar antes de o JavaScript chegar (uso): a busca do Financeiro ainda recarrega a página no topo.

**Recusados agora**
20. App no endereço da BeltFlow em 05/02 (negócio): depende do domínio, que está fora da regra. Mas pede uma resposta dele até 04/01, por isso está nas perguntas.
21. E-mail ao fundador no Fale com a BeltFlow (operação): já decidido para depois do e-mail próprio (D-S10-8), que depende do domínio.
22. Autorizar a BeltFlow com um toque (negócio): contraria o combinado de 23/12 para o piloto ("sem código novo"), muda o banco e só serve à segunda academia.
23. Plataforma mostra quem está usando (negócio): derrubado em 24/12 para uma academia só. Volta com a segunda, com migration e mudança no inventário.
24. Duas folhas para vender (negócio): sem março medido não há caso para contar, e o preço é decisão dele.

## Quem usa toda semana

### Aluno novo que fica como Experimental não aparece em "Ativos sem plano" e treina sem ser cobrado
**Valor alto, esforço pequeno.** Ganha: Mestre e financeiro. E o fundador em 15/03: "Novas matrículas" também não conta esse aluno.

Terça, 16/02: a mãe matricula o Theo, de 9 anos. Para menor, o cadastro só aceita Experimental. O mestre vincula a mãe, põe o menino na turma, e nenhuma tela pede para mudar para Ativo. Ele treina fevereiro e março. Em 01/03 e em 01/04, a conferência das mensalidades lista os ativos sem plano, e o Theo não está lá, porque não é Ativo. Com adulto acontece igual: o formulário já vem em Experimental. A Sprint 15 foi feita para pegar justamente o aluno novo sem plano.

**O mínimo:** 1) Em Gerar mensalidades, mais um grupo: experimentais sem plano há mais de 14 dias, com nome e link. 2) Na ficha, depois de vincular o responsável legal, a frase que já existe para quem veio da planilha: "Se ele está treinando, mude o status para Ativo". Nada muda sozinho.

**Do fundador:** Só o sim, e confirmar os 14 dias, que são sugestão minha.

**Risco:** Academia que dá um mês de teste veria nomes que estão certos. Por isso é lista e não aviso, e nada é cobrado sozinho.

*Onde conferir:* src/components/students/student-form.tsx:126 (já vem Experimental) e 168-176 (menor não entra Ativo). src/lib/data/finance.ts:840 (a lista só lê Ativo). docs/sprints/sprint-15/CONTRACT.md:48 (deixa o experimental de fora, sem dizer a consequência). src/lib/students/domain.ts:115-133 (a dica de ativar só vale para Inativo). "Sem treinar" e "Ainda não vieram" também só olham Ativo: supabase/migrations/20270101001800_rehearsal_fixes.sql:201 e src/lib/data/never-came.ts:46. Novas matrículas conta no dia em que vira ativo: src/lib/actions/metrics.ts:173. Procurei "experimental" em src, docs e tests: os sinais que existem são o selo na chamada, o filtro em Alunos e a contagem no cartão Alunos da Visão geral. Nenhum fala de dinheiro. Só li o código, não rodei.

### Matricular um aluno novo num formulário só: responsável, turma e plano juntos
**Valor alto, esforço médio.** Ganha: Mestre e administrador. O professor também, na parte da turma.

Quinta, 04/03, 17h40, com treino às 18h: a mãe da Lia, de 8 anos, veio matricular a filha. No celular são cinco formulários: Novo aluno, Cadastrar novo responsável, Mudar status, Matricular em turma e Ligar a um plano. Ficam espalhados numa ficha de umas oito telas, e depois ainda vêm a faixa e o portal. Quando a BeltFlow sai, em 12/02, isso passa para o mestre: "aluno novo é com a academia". Os guias impressos só ensinam a planilha.

**O mínimo:** Novo aluno ganha três blocos: Responsável (abre para menor; já existe em "Virou aluno"), Turma e Plano (só para o dono, que cadastra e mexe em dinheiro). Com o responsável legal junto, a criança já entra Ativa. Se algo faltar, a ficha abre dizendo no alto só o que falta. E um passo "Matricular aluno novo" no guia do mestre.

**Do fundador:** O sim para mudar a tela. Quantas matrículas novas entram por mês, que a folha da conversa com o mestre já pergunta, diz o tamanho do ganho.

**Risco:** São cinco gravações em sequência: se a internet cair no meio, o cadastro fica pela metade, e a ficha precisa dizer o que faltou. Gravar tudo de uma vez pediria mudança no banco. O formulário também fica mais comprido.

*Onde conferir:* src/app/app/[academySlug]/students/new/page.tsx:43 e 54 (turma, responsável e foto ficam para depois). Os outros quatro formulários: src/app/app/[academySlug]/students/[studentId]/guardians-section.tsx:260, src/app/app/[academySlug]/students/[studentId]/status-form.tsx:132, src/app/app/[academySlug]/students/[studentId]/classes-section.tsx:256 e src/components/finance/student/subscription-controls.tsx:207. O bloco do responsável está pronto em src/components/students/student-form.tsx:333 e só é usado em src/app/app/[academySlug]/leads/[leadId]/convert/page.tsx:108. docs/ASSISTED_SETUP.md:68. A ficha mede 5. Procurei "aluno novo", "novo aluno" e "matricul" nos guias, no treinamento e nas decisões: ninguém ensina o caminho nem decidiu contra. As funções do banco para cada parte já existem.

### BeltFlow na tela do celular, e o caminho de volta para o portal
**Valor alto, esforço pequeno.** Ganha: Professor e mestre, em todo treino. Mãe e aluno, depois do convite.

Quinta, 11/03: a mãe quer ver se o filho treinou. A conta dela funciona, mas ninguém disse por onde entrar: ela só tem a mensagem do convite, de 22/02. Se a sessão caiu, esse link mostra "Criar conta" como botão principal. O Google não ajuda, porque o app pede para não ser indexado. No tatame, às 18h55, o professor procura a aba do navegador. O app já pode virar ícone na tela do celular, e nenhuma tela nem guia conta isso.

**O mínimo:** 1) Um cartão "Deixe o BeltFlow na tela do celular", com os passos do iPhone e do Android, logo depois do aceite e em Minha conta. Some para quem já abre pelo ícone. 2) O mesmo, com o endereço, nos quatro guias impressos. 3) Um botão Atualizar para quem abre pelo ícone: 32 mensagens mandam recarregar, e ali não há botão do navegador.

**Do fundador:** Testar num iPhone e num Android de verdade. O endereço impresso depende do domínio, que já está na lista dele até 04/01.

**Risco:** No iPhone, o app do ícone pode pedir login de novo e abrir o PDF do certificado de outro jeito. Não provei: precisa de aparelho. Continua exigindo internet, e o texto tem de dizer isso.

*Onde conferir:* src/app/manifest.ts:3-25 (nome, ícones e abertura em /app já prontos). src/app/layout.tsx:22 (não indexar). src/features/portal/form-data.ts:94-106 (a mensagem só leva o link do convite). src/app/invite/portal/[token]/page.tsx:82 (Criar conta). docs/guides/guia-portal.html:23 e 93 (não diz o endereço). docs/ARCHITECTURE.md:2 ("PWA depois"). Procurei "instalar", "tela de início", "standalone" e "beforeinstallprompt" em src, nos guias e no treinamento: só o manifest. Contei "recarregue" em src: 32 trechos. A revisão do celular de 22/12 registrou que abrir pelo ícone não foi testado.

### Registrar vários pagamentos de uma vez
**Valor alto, esforço médio.** Ganha: Financeiro, e o mestre onde não há financeiro.

Sexta, 12/03, dois dias depois do vencimento, se for dia 10: o financeiro abre o extrato com uns 40 Pix (número meu). Hoje é um por um: achar o nome, Registrar pagamento, trocar a data e confirmar. Com 100 a 200 alunos, isso volta todo mês, e março e abril caem nas oito semanas. Em abril, quem ainda deve março nem aparece no Financeiro de abril: é preciso trocar o mês.

**O mínimo:** No Financeiro, "Registrar vários": a lista do que falta receber, de todos os meses, com caixa para marcar. Uma data e uma forma de pagamento para todos, com o valor que falta de cada um. Antes de gravar, a frase com os nomes, a quantidade e o total, para bater com o extrato. Pagamento parcial continua um por um.

**Do fundador:** Só o sim. Não é cobrança automática nem leitura do extrato, que ficaram para depois do piloto.

**Risco:** Marcar a pessoa errada no meio de muitas. A frase com os nomes segura, e Estornar já existe, um por um. Se a internet cair no meio, a tela precisa dizer quais entraram.

*Onde conferir:* src/components/finance/invoices/invoice-actions.tsx:78 (uma mensalidade por envio) e 239 (a data vem com hoje). src/lib/data/finance.ts:274 (a lista lê um mês por vez). docs/sprints/REHEARSAL_24_12.md:33 (o vencido de outros meses ficou fora, porque Ações junta). supabase/migrations/20270101000700_invoice_due_dates.sql:129-175 (repetir o mesmo envio não grava em dobro). Tamanho da academia: docs/research/PILOT_GAPS_24_12_2026.md:21. Procurei "em lote", "vários pagamentos" e caixas de marcar em src/components/finance, nas decisões e na Sprint 05: não há, e ninguém decidiu contra. Só a conciliação bancária ficou para depois: docs/sprints/SPRINT_05_PLAN.md:23.

### Aviso já respondido sai da frente, e na hora da aula a chamada vem primeiro
**Valor médio, esforço pequeno.** Ganha: Mestre, financeiro e professor.

Sexta, 05/03: o mestre manda mensagem a 12 alunos sumidos e toca em "Sim, mandei" em cada um. Segunda, 08/03, 18h55, ele abre o app: os 12 continuam na lista e no número do menu, misturados aos novos. O destaque da Visão geral insiste no mesmo nome todo dia, até a pessoa voltar ou alguém dispensar o aviso. E o botão Abrir chamada da aula das 19h fica abaixo dele, fora da primeira tela num celular pequeno.

**O mínimo:** 1) Depois de "Sim, mandei" ou de registrar o contato, o aviso vai sozinho para "Lembrar depois" por 3 dias. Ele volta se nada mudou e fecha se a pessoa treinou ou pagou, como o app já faz. 2) De 30 minutos antes até o fim da aula, o destaque é a chamada, e o aviso vira o link menor ao lado, que o cartão já tem.

**Do fundador:** O sim para duas mudanças no que ele aprovou na Sprint 08: o descanso de 3 dias e a chamada na frente do aviso na hora da aula.

**Risco:** Aviso guardado por 3 dias pode parecer resolvido. A pílula "Lembrar depois" continua à vista, com a contagem. E quem passa de 15 dias sem treinar volta antes: o banco já faz isso.

*Onde conferir:* supabase/migrations/20261228000400_actions_review_fixes.sql:905-933 (o contato só grava um registro; o aviso segue aberto). src/app/app/[academySlug]/page.tsx:133-134 (mostra sempre o mais antigo). src/app/app/[academySlug]/home-highlight.ts:148 e 178 (aviso antes da próxima aula), com o teste tests/unit/home-highlight.test.ts:214. Ordem aprovada em 20/12: docs/sprints/SPRINT_08_PLAN.md:78. Fato novo: a Sprint 15 levou o botão para o destaque de Frequência por esse motivo (achado P5), e a Visão geral ficou como era. Procurei na Sprint 08a, nas revisões dela e na revisão antes do piloto: ninguém discutiu o aviso respondido.

### A foto do aluno na chamada
**Valor médio, esforço médio.** Ganha: Professor substituto ou novo, e o mestre quando confere os responsáveis na porta do treino.

Quinta, 18/02: a Renata cobre o Infantil do Paulo. São 24 crianças, e ela conhece metade. A chamada mostra só iniciais: MS e MS, a Maria e o Miguel. Em 06/02 a BeltFlow recebeu as fotos, com autorização das famílias, e enviou até 200. Elas só aparecem dentro da ficha, uma por vez.

**O mínimo:** Miniatura no lugar das iniciais na linha da chamada e, na tela de convites, ao lado do nome da criança. Sem foto, ficam as iniciais. Sai pela mesma porta protegida, numa versão pequena feita na hora: a foto inteira tem de 100 a 300 KB e não fica guardada no aparelho, e 30 delas pesariam demais no tatame.

**Do fundador:** O sim. Quem vê a foto não muda: dono, administrador e professor. Se aprovar antes de 04/01, vale citar a chamada na linha da foto do inventário que vai ao advogado.

**Risco:** A chamada é a parte mais testada do app, e a internet do tatame pode ser fraca: a foto carrega depois e não pode atrasar a marcação. O celular do professor passa a mostrar rosto de criança com a tela aberta.

*Onde conferir:* Só iniciais: src/components/classes/roll-row.tsx:71, src/app/app/[academySlug]/students/page.tsx:362 e src/components/portal-access/portal-people.tsx:101. Único lugar com a foto: src/app/app/[academySlug]/students/[studentId]/page.tsx:414 (procurei photoUrl e photo_path em todo o src). A foto existe para "ajudar o professor a reconhecer o aluno": docs/DECISIONS.md:38 e docs/legal/DATA_INVENTORY.md:108. Tamanho: docs/DECISIONS.md:115. Não fica guardada: src/app/app/[academySlug]/students/[studentId]/photo/route.ts:29. Procurei decisão contra nas Sprints 03 e 11 e nas decisões: não há. O contrato da chamada pediu iniciais, sem dizer por quê: docs/sprints/sprint-03/contract-app.md:50.

### Convite do portal que vale 30 dias, e não 7
**Valor médio, esforço pequeno, muda o banco.** Ganha: Mestre, mães e alunos.

Segunda, 01/03, dia da primeira cobrança: os convites de 22/02 que ninguém aceitou vencem todos juntos. A mãe que abre o link lê "Este convite venceu. Peça um novo à academia" e escreve para o mestre. Ele volta à tela, cria outro, abre o WhatsApp e manda, um por um, no limite de 30 por hora. Nada na Visão geral avisa que venceram.

**O mínimo:** Trocar o prazo do convite do portal de 7 para 30 dias, com os textos e o guia do portal. O convite da equipe continua em 7.

**Do fundador:** O sim, porque os 7 dias vieram no plano que ele aprovou em 19/12, e o "pode" para aplicar no beltflow-dev. Para valer em 22/02, entra na subida de 05/02. Alternativa maior: um link só para mandar no grupo. O estudo da Sprint 16 achou essa saída, e o plano levado a ele não fala dela. Muda a regra "conta só por convite" e pede revisão de segurança.

**Risco:** O link fica valendo por mais tempo. O que protege é outra coisa: ele funciona uma vez, e só para quem confirma o e-mail do cadastro. Não sei quantos vão deixar vencer.

*Onde conferir:* supabase/migrations/20261226000100_portal.sql:46 (7 dias). docs/sprints/sprint-16/STUDY.md:563 ("Os de 22/02 param em 01/03") e 570 (o link só). src/app/invite/portal/[token]/page.tsx:30 (o texto do vencido). src/components/portal-access/waiting-notice.tsx (a Visão geral só fala de quem espera a conferência). supabase/migrations/20270101000800_access_and_invites.sql:344 (só entra quem confirma o e-mail do cadastro). docs/sprints/SPRINT_07_PLAN.md:49 (o prazo aprovado). Testes do banco a mudar: supabase/tests/database/29_portal.sql:269 e supabase/tests/database/30_portal_review.sql:341.

### Avisar antes que um dia não tem treino, para todas as turmas
**Valor médio, esforço médio, muda o banco.** Ganha: Mestre, professores e famílias.

Sexta, 26/03, é Sexta-feira Santa, na sexta semana do piloto. Na quinta o mestre já sabe que não abre, mas o BeltFlow só cancela aula de hoje ou de dia passado. O portal mostra "Próximo treino" na sexta. No sábado, ele escreve o mesmo motivo turma por turma: 12 toques com quatro turmas, contados no ensaio.

**O mínimo:** Em Frequência, "Dia sem treino": a data, até 60 dias à frente, o motivo uma vez só, e todas as turmas ou algumas. As aulas ficam canceladas, o portal pula para o próximo treino de verdade, e a lista de aulas sem chamada não cobra. Reabrir aula desfaz.

**Do fundador:** O sim, e o "pode" da mudança no banco. Fato novo: ficou de fora porque até 15/03 não há feriado nacional, e nas oito semanas há um. Logo depois vem 21/04.

**Risco:** É o item que menos pesa: um feriado nas oito semanas, e o Mural já avisa as famílias. Se apertar, sai primeiro. Dá para fazer só o motivo único para o dia inteiro, sem mexer no banco.

*Onde conferir:* supabase/migrations/20261220000100_classes_attendance.sql:461 (aula futura é recusada). src/features/attendance/actions.ts:247 ("Não houve aula" só vale até ontem, uma aula por vez). supabase/migrations/20270101000500_attendance_truth.sql:158-173 (o portal já pula aula cancelada). src/components/portal/home.tsx:156 (Próximo treino). Por que ficou fora: docs/research/PILOT_GAPS_24_12_2026.md:98 e docs/sprints/SPRINT_15_PLAN.md:47. Os 12 toques são do relato do mestre (wf_3103ff24-3b9). Calculei a Páscoa de 2027: 28/03.

## Quem cuida do sistema no ar

### Publicar uma correção com a academia usando, sem quebrar quem está com o app aberto
**Valor alto, esforço pequeno.** Ganha: O professor no meio da chamada, o mestre e o fundador, que hoje não tem um passo a passo para isso

Quarta, 17/02, 18h40. Sai uma correção que muda uma função do banco, e a função passa a pedir um dado a mais. O roteiro manda mudar o banco primeiro e publicar o app depois. Nesses minutos, e por até 7 dias nas abas que já estavam abertas, quem atende é a versão antiga do app, que chama a função do jeito antigo e recebe erro. Às 19h a tela falha na mão do professor. O fundador volta a versão pela Vercel e continua quebrado, porque o banco não volta junto.

**O mínimo:** 1) Um comando, rodado também no CI, que compara o src/types/database.ts do main (o que está no ar) com o da branch. Ele para se sumiu função, parâmetro ou coluna, ou se um parâmetro virou obrigatório. 2) Uma página no CLOUD_RUNBOOK com quatro casos: correção só de tela; correção com banco (cópia, banco, app, conferência); voltar atrás; e correção urgente que sai do main quando o develop tem coisa pela metade. 3) Corrigir a frase que diz que as migrations só acrescentam.

**Do fundador:** Nada para construir. Em cada publicação continua o 'pode' dele para o main e para o banco.

**Risco:** Só vale o que está no arquivo de tipos: se alguém esquecer de regenerar depois da migration, escapa. Mudança de regra com a mesma assinatura também escapa. Se travar à toa, precisa de uma exceção escrita, com motivo. Na correção urgente, o CLI recusa migration mais antiga que a última aplicada, salvo com --include-all: a página precisa dizer isso.

*Onde conferir:* docs/CLOUD_RUNBOOK.md:106 e docs/sprints/sprint-10/PR_MAIN.md:28 dizem que voltar atrás é seguro porque 'as migrations só acrescentam'. Não é o que está no repositório: contei 26 funções públicas apagadas e recriadas em 17 das 65 migrations. Na maioria a chamada antiga continua valendo, porque o parâmetro novo tem valor padrão. Em supabase/migrations/20261228000400_actions_review_fixes.sql:852, 876, 904, 935 e 958, cinco passaram a exigir um parâmetro a mais. docs/CLOUD_RUNBOOK.md:91 mantém a versão antiga atendendo por 7 dias (Skew Protection), e docs/DECISIONS.md:525 manda o banco antes do app. FATO NOVO sobre docs/research/PILOT_GAPS_24_12_2026.md:103, que tratou o assunto só como roteiro a escrever: a segurança que o roteiro promete não se confirma no código, e a página também não foi escrita. Procurei 'hotfix', 'correção', 'publicar' e 'develop → main' em docs/. O arquivo de tipos já traz parâmetros e colunas de cada função, então a comparação não precisa de banco.

### Chave de produção e planilha dos alunos numa pasta à parte
**Valor alto, esforço pequeno.** Ganha: alunos e responsáveis, e quem cuida da subida.

**O mínimo:** o roteiro da subida cria o arquivo da chave fora da pasta do projeto e o apaga no fim do dia; o `cloud:preflight` recusa o lugar errado, com a mesma função que o `cloud:backup` já usa. O roteiro do cadastro diz em que pasta trabalhar a planilha e as fotos.

### A cópia da semana num comando só, que fecha o acesso sempre e avisa das vencidas
**Valor alto, esforço pequeno.** Ganha: O fundador, que faz isso toda sexta, e as famílias, cujos dados estão na cópia

Sexta, 12/02, e depois 19/02, 26/02, 05/03 e 12/03: abrir o Docker, ligar o banco local, login, link, copiar, conferir o código do projeto, unlink, logout, conferir a cópia, anotar o resultado e apagar as velhas. Numa sexta corrida é fácil pular um passo. Em 07/03 a cópia de 05/02 completa os 30 dias combinados, e nada avisa.

**O mínimo:** Um comando (npm run cloud:weekly): confere o Docker e o BitLocker, abre o login (um clique no navegador), copia, desliga e sai sempre, também quando algo falha, e confere a cópia no banco descartável. Depois grava data, tempo e resultado num arquivo dentro de beltflow-copias e oferece apagar, com um sim, as que passaram de 30 dias. As sextas e os vencimentos entram no calendário do piloto, que é o lembrete.

**Do fundador:** Nada para construir. O comando continua rodando no terminal dele, como o roteiro manda.

**Risco:** O clique no login não dá para automatizar. As fotos continuam pelo painel uma vez por mês, como já foi decidido. O apagar só pode valer para pastas que o próprio script criou, e com confirmação.

*Onde conferir:* Passos à mão: docs/OPERATIONS.md:20-31 e docs/CLOUD_RUNBOOK.md:128-139 e 164. scripts/backup-cloud.mjs:196 só lembra de sair. O prazo de 30 dias está em OPERATIONS.md:28 e no rascunho do termo (docs/legal/PILOT_TERMS_DRAFT.md:54). docs/PILOT_CALENDAR.md só cita a cópia de 05/02 e as fotos em 19/02. Procurei 'weekly', '30 dias', 'schtasks' e 'Agendador' em scripts, docs e package.json: nada junta os passos nem avisa do vencimento. O estado do BitLocker se lê sem ser administrador (testei a leitura).

### Testes do GitHub dentro da cota quando o repositório ficar privado
**Valor alto, esforço pequeno.** Ganha: O fundador, no dia da subida e em toda correção depois dela

Segunda, 01/02: o repositório vira privado, e os minutos dos testes passam a contar. Desde 25/12, cada envio com código gasta de 63 a 71 minutos; antes eram uns 20. No ritmo da última semana, os cerca de 3.000 minutos do mês acabam em quatro dias: quinta, 04/02, véspera da subida. Sem cartão cadastrado, os testes param, e sem eles o main e o develop não aceitam nada: nem a subida, nem uma correção com a academia usando.

**O mínimo:** A suíte do navegador roda só a pedido e no PR que vai para o main (hoje é o contrário: roda em todo PR do develop e não roda nesse). O teste do banco roda só quando muda banco ou script. PR só de documento passa sem testar, e nada se repete depois do merge no develop. O pulo tem de ser dentro do trabalho: se o arquivo inteiro é pulado, o GitHub deixa o check esperando para sempre. De quebra, a correção só de tela passa nos testes em uns 7 minutos, em vez de 11 a 14.

**Do fundador:** Nada para construir. Ao assinar o Pro, decidir se põe um cartão com teto de gasto no GitHub, como reserva.

**Risco:** Menos teste por PR: um erro de tela pode aparecer só no PR de publicação. Por isso ali a suíte inteira tem de passar antes do 'pode'. A conta usa o ritmo da última semana, que em fevereiro deve ser menor.

*Onde conferir:* Medido em 25/12 na API pública do GitHub, somando os trabalhos arredondados ao minuto: rodadas 51727488363 + 51727488329 = 63 min; 51727760240 + 51727760289 = 71 min. De 18 a 24/12 foram 73 envios em PR e 52 depois de merge; com a suíte nova, cerca de 820 min por dia. O Pro inclui US$ 18 por mês, a US$ 0,006 o minuto, e sem forma de pagamento o uso é bloqueado no fim (docs.github.com/en/billing/concepts/product-billing/github-actions). A máquina do repositório privado tem 2 núcleos, contra 4 no público (docs.github.com/en/actions/reference/runners/github-hosted-runners), e scripts/db-clones.mjs:29 usa um grupo por núcleo: o teste do banco tende a ficar mais lento. .github/workflows/browser.yml:5-9 e ci.yml:3-6. FATO NOVO sobre PILOT_GAPS_24_12_2026.md:103: ela contou rodadas de 2 trabalhos; com a PR #62 são 7. docs/GITHUB_TRANSFER.md:46 ainda diz 18 minutos, e docs/FOUNDER_CHECKLIST.md:24 e docs/PILOT_CALENDAR.md:26 não citam os minutos.

### Ensaiar em janeiro, na nuvem de teste, o que hoje só roda pela primeira vez em 05/02
**Valor alto, esforço médio.** Ganha: O fundador, que tem 3 a 4 horas nesse dia, e o mestre, cujo cadastro começa no sábado seguinte

Sexta, 05/02: a cópia da nuvem, a conferência dela, as rotinas da madrugada e a exclusão a pedido nunca rodaram numa nuvem de verdade, e a cópia e a exclusão são condição para entrar dado real. Em 24/12, aplicar as migrations e comparar a lista de segurança na nuvem de teste pararam na primeira tentativa. Se a cópia parar também, o cadastro de sábado, 06/02, não começa.

**O mínimo:** No beltflow-dev, com dados fictícios: cloud:backup e verify-backup; os agendamentos, olhando no dia seguinte se as três rotinas rodaram; importar 1.000 alunos inventados e medir o tempo; excluir um aluno com foto e conta até o fim; e voltar a cópia num segundo projeto gratuito e descartável, com os comandos já escritos num script. O que quebrar se conserta em janeiro, e os tempos vão para docs/OPERATIONS.md.

**Do fundador:** Cerca de 40 minutos dele (estimativa): o login no terminal, o 'pode' para mexer no banco de teste, e criar e apagar um projeto gratuito. Não custa nada.

**Risco:** O plano gratuito é mais fraco que o pago: tempo ruim lá não prova tempo ruim na produção. Não achei na documentação se os agendamentos existem no gratuito; o ensaio responde. O e-mail de verdade continua só depois do Resend. O cloud:backup copia o projeto ligado à pasta: ligar ao de teste agora e desligar no fim.

*Onde conferir:* docs/TEST_ENVIRONMENT.md:64-66 diz que a cópia e os agendamentos não dão para testar ali. Para a cópia não é assim: o Supabase recomenda justamente o db dump nos projetos gratuitos (supabase.com/docs/guides/platform/backups). As duas paradas de 24/12: docs/TEST_ENVIRONMENT.md:36 (rede sem IPv6) e docs/PROJECT_MEMORY.md:651 (o --compare acusava tudo). Falta a primeira cópia de verdade: PROJECT_MEMORY.md:660. Importação com uma gravação isolada de 12 s sem causa achada, contra o corte de 8 s: PROJECT_MEMORY.md:529. Voltar a cópia num projeto novo: docs/OPERATIONS.md:48-53 manda pedir os comandos na hora e diz 'Na nuvem, nunca foi ensaiado'. As condições para dado real: docs/CLOUD_RUNBOOK.md:155.

### Responder ao pedido de quem quer ver os próprios dados ou os do filho
**Valor médio, esforço pequeno.** Ganha: A família que pede, o mestre que recebe o pedido e o fundador, que teria de juntar tudo à mão

Quarta, 24/02, dois dias depois de o portal abrir. A mãe aceitou termos que dizem: para pedir acesso aos dados, fale com a academia. Ela pede ao mestre, e ele repassa à BeltFlow. O roteiro só ensina a apagar. O .zip do dono traz os dados de todas as famílias e deixa 17 assuntos de fora. Sobra procurar tabela por tabela, sem poder mostrar nada ao Claude. A lei dá até 15 dias (o advogado confirma o prazo).

**O mínimo:** Um sexto arquivo em supabase/production, só de leitura, no molde dos outros cinco: com o id do aluno, lista por assunto tudo o que existe dele e do responsável, pronto para baixar. O db:verify-production confere que toda tabela limpa pela exclusão também aparece ali. A seção 8 do OPERATIONS ganha o passo a passo, e o treino do mestre passa a dizer 'ver ou apagar'. Um botão para o dono fica para depois.

**Do fundador:** Nada para construir. O prazo e o que entra (as observações internas, por exemplo) são do advogado: a pergunta já está no inventário que vai até 04/01.

**Risco:** Pode levar junto dado de outra pessoa, como o outro responsável ou quem escreveu a observação. O arquivo precisa marcar essas linhas para a academia conferir antes de entregar.

*Onde conferir:* Combinado e nunca feito: docs/sprints/SPRINT_07_PLAN.md:34 pôs a exportação pelo titular numa etapa 'antes do piloto, junto da exclusão a pedido'; só a exclusão saiu. docs/legal/DATA_INVENTORY.md:431 confirma que não há exportação de uma pessoa só. Quem promete: src/components/portal/terms.ts:42 e docs/legal/PILOT_TERMS_DRAFT.md:60. Quem só fala em apagar: docs/PILOT_TRAINING.md:38 e docs/OPERATIONS.md:116-131. O que o .zip deixa de fora: EXPORT_EXCLUDED, em src/lib/export/academy.ts. As tabelas que têm dado da pessoa já estão mapeadas em private.erase_student (supabase/migrations/20270101000910_privacy.sql:320). Procurei 'portabil', 'titular', 'dossi' e 'dados deste aluno' em src, supabase, docs e scripts. Não é a P6, que trata de mais arquivos na exportação da academia.

### Vigia de graça: saber que o app caiu antes de o mestre ligar
**Valor médio, esforço pequeno.** Ganha: O fundador e quem vai abrir a chamada na próxima aula

Quinta, 18/02, 17h. O app ou o banco sai do ar, e a primeira aula é às 18h. Hoje o fundador descobre quando o mestre liga da beira do tatame. Com o vigia, o e-mail chega por volta das 17h15, e ainda dá tempo de voltar a versão ou avisar que hoje a chamada é no papel.

**O mínimo:** Um repositório público pequeno, só com o vigia. A cada 15 minutos, das 6h às 23h, ele abre a tela de entrada e um endereço de site que não existe, que só responde 404 se o app e o banco estiverem de pé. Tenta três vezes e, se falhar, o próprio GitHub manda o e-mail. Sem chave, sem conta nova e sem dado de ninguém.

**Do fundador:** O 'pode' para criar um repositório público na conta beltflow-rj, e ligar no GitHub o aviso por e-mail só das falhas.

**Risco:** O GitHub atrasa ou pula horários cheios, e desliga o agendamento depois de 60 dias sem movimento no repositório: o piloto cabe nisso, depois precisa de um toque. Não vê erro numa tela só nem e-mail que não chega.

*Onde conferir:* Foi derrubado em docs/research/PILOT_GAPS_24_12_2026.md:101 porque um vigia no GitHub gastaria minutos que vão contar. FATO NOVO: num repositório público à parte, os minutos são de graça (docs.github.com/en/billing/concepts/product-billing/github-actions), e a conferência não usa segredo. O teste já existe: scripts/smoke-cloud.mjs:86. O 404 prova o banco porque a página pergunta a ele antes de responder: src/lib/public/site.ts:75-81. Não fere a D-10b-4 (docs/DECISIONS.md:534), que fala de registro de erros sem conta nova. Procurei 'health', 'uptime', 'heartbeat' e 'cron' em src, scripts, supabase e .github: nada olha o app de fora.

### E-mail ao fundador quando alguém escreve no Fale com a BeltFlow
**Valor médio, esforço pequeno.** Ganha: Professores e financeiro, que não têm o telefone do fundador, e ele, que hoje precisa lembrar de abrir a caixa

Terça, 16/02, 19h20. O professor toca em Fale com a BeltFlow, como o guia impresso manda, e escreve que a chamada não abre. A mensagem fica parada na Plataforma. O roteiro manda ler antes da conversa semanal: sexta, 19/02.

**O mínimo:** Depois de gravar a mensagem, o servidor manda um e-mail ao fundador pelo Resend, com a academia, o tipo e o link para Mensagens, nunca o texto. Se o e-mail falhar, a mensagem continua gravada. Fica desligado até a chave do Resend existir (25/01) e entra como linha no roteiro da subida.

**Do fundador:** A chave do Resend, que já está na lista dele para 25/01, e dizer qual e-mail recebe.

**Risco:** O inventário diz que os e-mails de acesso são os únicos do sistema: a frase muda, e o pacote vai ao advogado até 04/01. É mais uma chave para guardar, e o cloud:preflight precisa conhecê-la.

*Onde conferir:* Já decidido e sem data: a D-S10-8 deixou o e-mail para 'depois do SMTP próprio' (docs/sprints/SPRINT_10_PLAN.md:99; docs/DECISIONS.md:475). A pesquisa de 24/12 (PILOT_GAPS_24_12_2026.md:101) pediu para lembrar disso no roteiro da subida, e continua fora: procurei 'D-S10-8' em docs, e ela não está em CLOUD_RUNBOOK, PILOT_CALENDAR nem FOUNDER_CHECKLIST. src/features/support/actions.ts:45-52 só grava e responde. Leitura semanal: docs/PILOT_TRAINING.md:61. O guia que manda usar o canal: docs/guides/guia-professor.html:79 e 148. O número de novas só aparece para quem abre o app: src/components/app/authed-shell.tsx.

## Quem vende e cadastra a segunda academia

### Subir o app, em 05/02, já no endereço da BeltFlow, e não no da Vercel
**Valor alto, esforço pequeno.** Ganha: Fundador, a primeira academia e todas as seguintes, com os alunos e responsáveis que recebem os links

06/02/2027: o mestre recebe o convite em beltflow-wheat.vercel.app. 12/02: ele copia o endereço da página da academia para a bio do Instagram. 22/02: 100 a 200 famílias recebem um e-mail que sai do domínio da BeltFlow, com um botão que abre outro endereço, o da Vercel, e algumas guardam o ícone no celular. Em abril, para vender a segunda academia, você troca de endereço: todo mundo precisa entrar de novo, o ícone fica no endereço velho e cada link de bio precisa ser trocado. Se a conta da Vercel mudar outra vez, os links morrem, como em 24/12, quando o beltflow-theta saiu do ar.

**O mínimo:** Usar o domínio que você já vai comprar até 04/01 também como endereço do app, e não só para os e-mails. No código: a constante do endereço de produção, os testes dela e os roteiros que a repetem (subida, PR do main, operação, deploy). No dia: o domínio entra na Vercel e o endereço antigo só redireciona. Os quatro guias impressos ganham a linha com o endereço para entrar, que hoje falta em todos.

**Do fundador:** Dizer qual endereço. Recomendo o domínio puro, um só para o app, as páginas das academias e a página inicial, com os e-mails saindo de um subdomínio. A compra já está no seu calendário. E aceitar usar antes da busca no INPI, porque os e-mails vão sair por ele de qualquer jeito.

**Risco:** O cabeçalho HSTS (next.config.ts:11) vale para o domínio e todos os subdomínios por dois anos: nada nesse domínio pode ficar sem https. DNS pode levar horas: fazer em 25/01, junto com o do Resend, e não no dia da subida. Se a busca no INPI derrubar o nome, o endereço muda de qualquer forma.

*Onde conferir:* docs/CLOUD_RUNBOOK.md:24 (domínio só "de envio"), 46 e 76 (produção em beltflow-wheat.vercel.app); scripts/lib/cloud-checks.mjs:41 (a conferência do dia recusa qualquer outro endereço, na função checkCloudEnv); docs/DEPLOYMENT.md:51 (domínio próprio "depois da verificação de marca", sem data); docs/PROJECT_MEMORY.md:649 (beltflow-theta fora do ar na troca de conta); src/lib/supabase/cookie-options.ts (cookie sem domínio: a sessão é do endereço); src/app/manifest.ts. Procurei "domínio" e "vercel.app" em docs, CLAUDE.md, scripts e src, e algum endereço nos guias de docs/guides: não há plano nem linha.

### Academia de demonstração, sempre com a data de hoje, para abrir no celular
**Valor alto, esforço médio.** Ganha: Fundador, na visita à segunda academia; e a equipe da primeira, no treino de 12/02

Abril de 2027, 20h, no tatame de outro mestre. Ele pergunta como fica a chamada e o que o pai da criança vê. Você só tem o celular. A academia do piloto você não pode abrir: são crianças de verdade, e o seu acesso acabou em 12/02. O app de teste pede o login da Vercel, dorme depois de uma semana sem uso, e a regra escrita é não vender por ele. A Academia Demo, com turmas, faixas e mensalidades, só existe no seu computador. Antes disso, em 12/02, o roteiro manda treinar a equipe na "Academia Demo do ambiente de teste", que não existe lá.

**O mínimo:** Um arquivo em supabase/production, para colar no SQL Editor como os outros cinco. Ele cria ou refaz uma academia só, de endereço fixo, em piloto: uns 40 alunos fictícios, turmas com aula hoje, oito semanas de chamada, mensalidades pagas e vencidas, prontos para avaliação e um responsável com filho no portal. Rodar de novo no dia da visita traz tudo para a data de hoje. As contas você cria pelo app; nenhuma senha no arquivo. Sem tela nova.

**Do fundador:** O "pode" para rodar na produção depois de 05/02. Já dá para rodar antes no beltflow-dev, onde a sua academia de teste está sem alunos. E três e-mails para as contas da demonstração (dono, professor e responsável).

**Risco:** É SQL que apaga e recria linhas na produção: travar no id fixo, recusar se houver conta fora da lista e ensaiar com npm run db:verify-production, que já confere os outros cinco. Deixar a página pública dela fora do ar, para ninguém pedir aula numa academia que não existe. Em piloto, ela não entra na receita, mas conta como academia ativa na Plataforma.

*Onde conferir:* supabase/seed.sql:1-5 e 34-128 (a Demo é só local, com a senha no arquivo, e as datas são as do dia em que roda); docs/TEST_ENVIRONMENT.md:20, 21 e 69; docs/TEST_SCRIPT.md:54; docs/PILOT_TRAINING.md:3; docs/PROJECT_MEMORY.md:25 (academia da nuvem "ainda sem alunos"); docs/PILOT_CALENDAR.md:30 (acesso removido em 12/02); docs/CLOUD_RUNBOOK.md:119-121 (a academia de teste da subida é encerrada no mesmo dia). docs/test-data/alunos-ficticios.csv tem 11 linhas, sem chamada nem mensalidade. Procurei "demo" em supabase/production, supabase/migrations e docs: não há arquivo nem roteiro.

### Página inicial que explica o BeltFlow e leva o dono interessado até você
**Valor alto, esforço pequeno.** Ganha: O dono de academia que chega pelo Instagram, por indicação ou pelo rodapé da página de outra academia; e você, que hoje não fica sabendo

10/02/2027: um dono vê o post fixado, ou o "Feito com BeltFlow" no rodapé da página da primeira academia, e toca. A página diz "Em fase piloto, com acesso por convite" e tem dois botões: Entrar e Criar conta. Ele cria a conta, confirma o e-mail e lê "Peça ao responsável pela sua academia um link de convite". O responsável é ele. Ninguém da BeltFlow fica sabendo que ele existe. E, quando você manda o endereço pelo WhatsApp, a prévia sai sem imagem.

**O mínimo:** Na página que já existe: o que ele resolve em três telas de verdade com dados fictícios (chamada, mensalidades e graduação aprovada pelo mestre), a frase "a gente cadastra a academia por você" e um botão só, Quero conhecer, que abre o canal que você escolher com o texto pronto. Sem formulário e sem guardar dado, então não depende do advogado. Criar conta vira "Recebi um convite". A tela de quem entrou sem academia ganha a saída para o dono. Imagem de prévia do link, e Google liberado só nesta página. Sem preço.

**Do fundador:** Qual canal aparece (WhatsApp ou direct, e qual número ou perfil) e o que responder a quem chamar: o perfil do Instagram já esperava essa resposta para a palavra PILOTO. E o seu ok no texto.

**Risco:** Chegar gente antes da hora: o texto precisa dizer que as vagas são por convite. Nada de resultado prometido nem de recurso que não existe (regra do BUSINESS.md). Número publicado recebe spam: usar um da BeltFlow, não o pessoal.

*Onde conferir:* src/app/page.tsx:47-66; src/app/app/page.tsx:56-60; src/components/site/site-parts.tsx:98-101 (o rodapé das academias leva para a página inicial); src/app/layout.tsx:22 (noindex, que a página inicial herda) e nenhum openGraph em src; brand/social/instagram/PERFIL.md:51 ("quando houver uma página da lista de espera ou do piloto, ponha um link só"); docs/ROADMAP.md:12 (landing comercial em 03 a 17/03). Procurei interessado em contratar em src/app/platform: não há, e o Fale com a BeltFlow só abre para quem já está numa academia (send_support_message, supabase/migrations/20261231000100_pilot_readiness.sql).

### O dono autoriza a BeltFlow com um toque, e o acesso acaba sozinho
**Valor alto, esforço médio, muda o banco.** Ganha: O dono novo, com menos passos; a BeltFlow, que começa no mesmo dia; e os alunos dele, sem acesso esquecido aberto

12/04/2027, segunda academia, do outro lado da cidade. Para você começar o cadastro, o mestre precisa achar Equipe, digitar o seu e-mail sem errar, escolher Administrador, gerar o convite, copiar o link e mandar. Ele para no meio. Um mês depois está tudo pronto e ninguém lembrou de remover você. Você também não consegue sair: o banco recusa mudar o próprio vínculo. É o risco que você quis evitar em 23/12.

**O mínimo:** No primeiro acesso do dono, um cartão "A BeltFlow cadastra por você", com o botão Autorizar por 15 dias. Ele cria o acesso de Administrador da conta de implantação, sem digitar e-mail nem mandar link. Em Equipe aparece "BeltFlow, até 27/04", com Encerrar agora. Passou a data, a rotina da madrugada encerra. E a conta da BeltFlow ganha Sair desta academia.

**Do fundador:** O sim para mudar, da segunda academia em diante, o combinado de 23/12 ("sem código novo"), e o prazo: proponho 15 dias, renovável pelo dono. Se for para o advogado até 04/01, muda uma palavra no termo: "convida" vira "autoriza".

**Risco:** Mexe em quem vê dado de criança: só o dono autoriza, a conta de implantação é definida pela Plataforma, e o teste negativo entre academias é obrigatório. Não pode virar porta para a BeltFlow entrar sem autorização.

*Onde conferir:* docs/ASSISTED_SETUP.md:25, 40 e 62; tests/e2e/assisted-setup.spec.ts (passos 2.1 e 4); supabase/migrations/20270101000800_access_and_invites.sql:128 (cannot_change_self) e src/lib/errors.ts:16; docs/DECISIONS.md:726. Procurei prazo no vínculo, saída da academia e marca de conta BeltFlow em supabase/migrations, src/features/team e na tela Equipe: não há.

### Telas rápidas também para a academia que chega depois das outras
**Valor médio, esforço pequeno, muda o banco.** Ganha: A segunda academia em diante, no dia do cadastro

Abril de 2027: a planilha da segunda academia, com 400 alunos, entra num banco que já tem a primeira. Você abre Turmas, Financeiro e Resultados para conferir, e as telas levam de 2 a 9 segundos. O banco corta cada consulta em 8, então a mais lenta pode virar erro. É a primeira impressão do cliente novo.

**O mínimo:** A migration pequena que o relatório da Sprint 15 já deixou indicada: o banco refaz a estatística logo depois de uma importação, e mais vezes nas tabelas que mais crescem. E um teste que importa 500 alunos num banco com outras academias e mede as três telas.

**Do fundador:** O "pode" para aplicar no beltflow-dev. Se entrar antes de 05/02, a produção já nasce com ela, e ninguém mexe depois num banco com dado real.

**Risco:** Refazer a estatística na hora da importação soma tempo a ela, que já tem o corte de 8 s: medir com 1.000 linhas. Se a academia de demonstração entrar na produção antes da planilha do piloto, ele deixa de estar sozinho no banco: fazer este item antes dela.

*Onde conferir:* docs/sprints/SPRINT_15.md:47 ("antes da segunda academia"); src/lib/data/never-came.ts, comentário em listNeverCame (uma leitura passou dos 8 s pelo mesmo motivo). Procurei "analyze" e "autovacuum" em supabase/migrations, supabase/production e src: não há. Quanto dura é conta minha, pelos padrões do Postgres, sem medir: com duas academias, minutos; com dez, pode levar dias, porque a estatística só é refeita depois de cerca de 10% de linhas novas na tabela.

### Academia nova nasce com o plano certo, e o piloto não mostra um preço que ninguém combinou
**Valor médio, esforço pequeno.** Ganha: Fundador, na conversa de preço; e o dono novo, que não vê aviso errado na primeira semana

06/02/2027: o mestre aceita o convite e abre Configurações, Assinatura. Depois da planilha, lê "Belt Start, R$ 79,90 por mês, 130 de 50". Em 15/03 vocês sentam para decidir se ele continua, você quer propor outro valor, e o número da tela já é esse. O termo do piloto diz que plano e valor serão combinados por escrito, no fim. Na segunda academia, em teste, os 14 dias contam da criação: no ritmo do piloto (convite em 06/02, primeira aula em 15/02), sobram 5 dias de uso, e "Acima do limite do plano" aparece assim que a planilha entra.

**O mínimo:** No piloto, a tela do dono troca preço e limite por "Plano e valor são combinados antes do fim do piloto". Em Nova academia, escolher o plano e se ela começa em piloto ou em teste, com a data do fim, usando as funções que já existem. Já, sem código: pôr no roteiro de 05/02 "Mudar plano" antes de mandar o convite, e preencher o contato de suporte em Plataforma, Cobrança, que também não está lá.

**Do fundador:** Confirmar que o preço some da tela durante o piloto, e dizer qual plano a primeira academia deve mostrar depois.

**Risco:** Nenhum dado muda, só a tela. Quem já viu o preço não desvê: por isso antes de 06/02. Mudar o plano depois de criar deixa no Histórico do dono a mensalidade antiga e a nova; nascer direto no plano certo, sem esse rastro, pediria uma migration pequena.

*Onde conferir:* supabase/migrations/20261230000300_billing_review_fixes.sql:538 (toda academia nasce no plano start, com o teste contado da criação) e 1016-1055 (avisos do dono: limite, e teste nos últimos 7 dias); src/app/app/[academySlug]/settings/subscription/page.tsx:122, 140-142 e 168 (preço e limite também no piloto); src/app/platform/create-academy-form.tsx (só nome, endereço e e-mail); docs/CLOUD_RUNBOOK.md:118 (só "Colocar em piloto"); docs/legal/PILOT_TERMS_DRAFT.md:21. Procurei "Mudar plano", preço e contato de suporte no roteiro da subida, na lista do fundador, no calendário, no cadastro e no treinamento: não há.

### A Plataforma mostra se cada academia está usando e em que passo está o cadastro
**Valor médio, esforço médio, muda o banco.** Ganha: Fundador, com duas academias ou mais

18/05/2027, três academias. A segunda não fecha uma chamada há nove dias. A Plataforma mostra "Em dia, 118 de 200 alunos ativos". Você só descobre quando o dono pede para encerrar. E na terceira, que está entrando, não dá para ver se falta turma, critério ou a primeira chamada sem ligar para ele.

**O mínimo:** Na lista de academias, quatro números: última chamada fechada, chamadas fechadas nos últimos 7 dias, se as mensalidades do mês já foram geradas e quantos dos 6 primeiros passos estão feitos. Quem parou vem primeiro. Só contagem, sem nome de ninguém, como a de alunos ativos.

**Do fundador:** Decidir antes de 04/01 se isto entra: o inventário que vai ao advogado diz que a BeltFlow recebe só a contagem de alunos ativos. Uma linha em "Planejado" agora evita uma segunda rodada com ele. A construção pode vir depois.

**Risco:** Virar vigilância: só números da academia, nunca de aluno nem de professor. Feriado e recesso parecem abandono: é sinal para ligar, não para concluir.

*Onde conferir:* Derrubada em 24/12 para uma academia só (docs/research/PILOT_GAPS_24_12_2026.md:99); o fato novo é a segunda. supabase/migrations/20261230000300_billing_review_fixes.sql:830-874 (a lista devolve plano, situação, faturas e alunos ativos); src/app/platform/academies/page.tsx:69-146; supabase/migrations/20261231000100_pilot_readiness.sql:627-634 (os primeiros passos só abrem para dono e administrador); docs/legal/DATA_INVENTORY.md:38 e 249. Procurei última chamada, último acesso e uso em src/app/platform e src/lib/data/platform-billing.ts: não há.

### Duas folhas de uma página para vender: o caso da primeira academia e a proposta
**Valor médio, esforço pequeno.** Ganha: Fundador, na conversa com o segundo dono; e o dono, que precisa mostrar algo ao sócio

05/04/2027, reunião com o segundo dono. Ele pergunta o que mudou na outra academia. A tela Resultados tem os números, mas está na conta do primeiro mestre, e o seu acesso acabou em 12/02. Depois ele pede um papel para levar ao sócio. A pasta de guias tem cinco, e nenhum serve para vender: não dizem quanto custa, o que a BeltFlow faz e o que a academia precisa mandar.

**O mínimo:** No formato dos guias que já existem, sem código no app. Folha 1, o caso: frequência, inadimplência, matrículas e horas, antes e depois, cada número com o período e a palavra "informado" ou "medido", sem dizer que um causou o outro, e a autorização do mestre no pé. Folha 2, a proposta: o que a BeltFlow faz, o que a academia manda, preço e condição em branco, e como sair. E uma linha no calendário: 01/04, com o mestre, março inteiro na tela.

**Do fundador:** O preço e a condição de cliente fundador, a assinatura do mestre autorizando nome e números, e o ok do advogado no texto dessa autorização.

**Risco:** Quatro a seis semanas de uma academia provam pouco: a folha diz o tamanho da amostra e não promete repetir. Sem os números de antes até 18/01, metade dela fica vazia. O contrato da segunda academia não é o termo do piloto: está marcado para depois com o advogado (docs/legal/lawyer/MESSAGE.md:63), e vale pedir junto.

*Onde conferir:* docs/guides/README.md (cinco papéis); src/app/app/[academySlug]/results/page.tsx (um mês por vez, só dono e administrador; nenhum estilo de impressão em src); docs/sprints/SPRINT_08_PLAN.md:39 (relatório em PDF para depois do piloto); docs/legal/PILOT_TERMS_DRAFT.md:72 (autorização separada); docs/research/PILOT_GAPS_24_12_2026.md:100 (sugeriu a conferência de 01/04, que não está em docs/PILOT_CALENDAR.md); docs/ASSISTED_SETUP.md:99 (preço da implantação ainda por decidir). Procurei "proposta comercial", "estudo de caso" e "depoimento" em docs e src: só citações, nenhum modelo.
