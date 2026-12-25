# Contrato da Sprint 16 (do cadastro ao portal)

> Plano: `docs/sprints/SPRINT_16_PLAN.md`, aprovado pelo fundador em 24/12/2026 ("Aprovo com todas"). O desenho inteiro, com textos de tela, arquivo e linha, está em `STUDY.md`, nesta pasta. **Este contrato vale mais que o estudo:** ele já traz as correções da conferência. **Sem migration.** Três partes, três donos: cada uma só mexe nos seus arquivos.

## Decisões aprovadas
- **D-S16-1:** quem só treina em alguns dias entra numa turma para cada grupo de dias. O banco não muda.
- **D-S16-2:** na tela nova, o convite do responsável só aparece depois de conferir o vínculo.
- **D-S16-3:** com duas marcações diferentes, vale a que já está no sistema; a tela pergunta, e um toque troca. Chamada fechada nunca muda sozinha.
- **D-S16-4:** nada fica guardado no celular depois de fechar o app.
- **D-S16-5:** quem só sabe alunos por aula divide pelos matriculados na turma.

## Regras comuns
As do contrato da Sprint 15 (`docs/sprints/sprint-15/CONTRACT.md`, "Regras comuns"): o dia é o da academia, a leitura não corta, a falha de uma parte não derruba a página, a academia suspensa só lê, o papel decide no servidor, 320 px sem rolar de lado, alvos de 44 px, três versões visuais. E mais:
- **Nada é enviado sozinho a ninguém.** O WhatsApp abre com o texto pronto, e a pessoa manda.
- Depois de um envio recusado, o foco segue a regra de `FormMessage`: não vai para um campo se a pessoa já digita em outro.
- Texto, documento e inventário que as três partes mudariam ficam com quem coordena (lista no fim).

## A. Chamada sem sinal
**Arquivos:** `src/components/classes/roll-*.ts` e `roll-*.tsx`, os testes `attendance-roll-*` e `support/roll-world.ts`, `tests/e2e/attendance-mobile.spec.ts` e `docs/guides/guia-professor.html` com o PDF.

**1. A trava, primeiro e em commit próprio.** Hoje, ao recarregar a página, a fila guardada sai sozinha e pode trocar o que outra pessoa marcou depois.
- Cada marcação guarda, no toque, **o que o banco tinha até onde esta tela sabia** (`row.saved` daquele instante), num campo próprio da fila e da falha. Não serve o que a tela mostrava: quando a marcação entra na fila, ela já mostra a escolha nova. Uma leitura posterior não mexe nesse campo; senão, a segunda leitura liberaria o envio.
- **Sai sozinha** só a marcação que: ficou sem resposta (a recusada, não); é Presente, Falta ou Justificada; é de um aluno que, na leitura que acabou de chegar, continua como naquele campo; e é de chamada **aberta**. Vale para o reenvio novo e para o de recarregar.
- Conta como "ninguém mudou" a marcação que **esta mesma aba** mandou antes e que acabou chegando. Senão a tela diria que outra pessoa mexeu, quando foi a própria.
- O aluno que mudou mostra o que está no sistema e pergunta, com **Tentar de novo** na linha.
- **Tentar todas** manda o que ninguém mudou e diz quantos ficaram para conferir um por um. Na chamada fechada por outra pessoa, a falta que nasceu do fechamento não conta como mudança para este botão: um toque troca todas.

**2. O reenvio.** Toda leitura que dá certo prova internet e sessão, e manda o que ficou parado. O aviso "online" do navegador só adianta a leitura.
- Até 5 envios sozinhos por marcação e até 12 horas do toque. Depois, só no toque. Espera 3 segundos sem toque na lista, para o próximo toque não cair no aluno errado.
- Mesmo número de ordem de sempre: o banco já ignora a repetida da mesma aba.
- **Requisição presa** (Wi-Fi ligado, sem internet): cortar aos 20 segundos, com `AbortController`, e tratar como falta de resposta. Enquanto havia uma presa, a tela nem tentava ler.
- **Fechar chamada** lê e manda antes o que falta, com o texto que já existe ("Salvando as últimas marcações…"). Se não der, o aviso de hoje continua.
- Desfazer, remover avulso e marcação recusada não saem sozinhos.
- **Internet lenta:** o que a tela leu há mais de 2 segundos não libera o envio, porque alguém pode ter marcado nesse meio tempo. Duas leituras lentas seguidas, com o aluno igual nas duas, liberam. Vale para o envio sozinho, a fila, **Tentar de novo**, **Tentar todas** e **Fechar chamada**.
- **A fila lê antes de mandar** o que esperou nela mais de 2 segundos, atrás de uma requisição presa ou lenta, e o que veio de **Marcar todos presentes**. Só sai o que passa pela trava, e vale também para Desfazer e Remover avulso, que ainda não tinham saído. O resto volta à linha, que pergunta. A leitura é da fila, e não da tela: ela acontece também com a pessoa já fora da chamada, e a linha continua em "Salvando…", sem aviso falso de falta de sinal.

**3. A lista não anda debaixo do dedo** (depois do uso com o Wi-Fi ruim).
- O aviso que chega atrasado ou termina, o aluno que entra ou sai da lista e o aviso de outra chamada, em cima dela, esperam 3 segundos sem toque. Na hora, a falha aparece só no que não muda a altura da linha.
- Quando as linhas andam sem ninguém ter tocado, o toque do segundo seguinte só marca se aquele ponto já era daquele botão. O tempo conta de quando o dedo desce. O que não valeu avisa: `A lista andou na hora do toque. Toque de novo.`, na outra metade da tela. Em botão que não marca ninguém (**Tentar todas**, um link), o toque sempre vale. O **Tentar de novo** de uma linha que pergunta só vale como resposta um segundo depois de a pergunta abrir. Teclado e leitor de tela não erram de linha, e ficam de fora.
- A marcação parada de quem saiu da lista (inativado) vira um aviso com o nome e o que tinha sido marcado, até a pessoa dispensar.

**4. Marcar todos e fechar.**
- **Marcar todos presentes** marca a tela na hora, e as marcações só saem depois da leitura da fila: quem outra pessoa marcou fica como está. Sem resposta, elas esperam o sinal, como as outras. Se a chamada foi fechada por outra pessoa, nada muda sozinho, e a tela pergunta.
- **Confirmar e fechar** espera o que está a caminho e tenta salvar de novo o que está parado. **Sem resposta do servidor, a chamada não fecha:** `Sem resposta do servidor: a chamada continua aberta. Confirme de novo quando o sinal voltar.` Fechar pede a mesma internet, e o pedido que chegasse com o sinal voltando daria falta a quem treinou. **Com a leitura negada** (outra conta, sessão vencida ou acesso perdido), também não fecha, e diz por quê, com **Entrar de novo** quando resolve. Fechar com a sessão de outra conta é sempre recusado. Se o banco responde e a gravação cai, a tela diz `Se confirmar de novo, a chamada fecha sem elas.`, e o segundo toque fecha. O mesmo vale para a marcação que ficou de fora sem a pessoa saber: o aluno ou a aula mudou no sistema enquanto a tela só dizia que faltava resposta. O resultado diz quantas ficaram de fora e onde resolver.
- Fechar, buscar avulso e o relógio da aba têm caminho próprio, com corte (20 e 10 segundos): nenhuma Server Action presa segura a chamada.
- Junto de "Fechar chamada", a tela diz quantas marcações esperam o sinal e que é para deixá-la aberta.

**Provas:** no teste de modelo, a regra nova: o reenvio sozinho nunca troca o que outro aparelho gravou e a leitura já mostrava; sem a trava, ele falha. No navegador, dois aparelhos na mesma chamada, a página recarregada, a chamada fechada e a aula cancelada no meio, e a requisição presa. Cinco testes de `attendance-mobile.spec.ts` esperam a falha parada: ajuste com cuidado, sem afrouxar o que eles provam. Rode também no motor do Safari (`playwright.webkit.config.ts`).

## B. Planilha com e-mail repetido
**Arquivos:** `src/lib/import/*` (`guardians.ts` é novo), `src/lib/data/student-import.ts`, `src/features/students/import-actions.ts` e `import-schemas.ts`, `src/components/import/*`, `src/components/classes/class-form.tsx`, `src/components/results/baseline-form.tsx`, os testes de importação, `supabase/tests/database/61_import_classes_plans.sql` (só teste), `tests/e2e/pilot.spec.ts` e `batch-enrollment.spec.ts`.

- **Quem fica:** a ficha mais antiga da academia com aquele e-mail, com o desempate do banco (data de criação e depois `id`); sem ela, a primeira linha da planilha que cria um menor. Linha com erro, repetida ou de quem já está cadastrado não conta, nem como primeira.
- A linha do aluno mostra **quem vai ficar na ficha**, e embaixo o que não entra. O nome é comparado sem acento, maiúscula e espaço (`nameKey`), e o telefone sem o +55.
- O aviso amarelo do alto só aparece quando o **nome** é outro. Um item por e-mail, com as linhas; muitos nomes viram três e "mais N". Ele avisa e não trava: a frase diz que, se for a mesma pessoa, pode importar.
- **Dois alunos adultos com o mesmo e-mail** entram no mesmo aviso: `familia@exemplo.test aparece em 12 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem.`
- Pai que treina, com o mesmo e-mail no aluno adulto e no responsável do filho: sem aviso. Está certo assim.
- **Telefone com ramal:** se há letra **entre** dígitos (`(21) 3333-4444 ramal 2`), o texto vai como veio, o banco recusa e a linha diz por quê. Rótulo antes ou nome depois não muda qual é o número: `Cel. (21) 99999-0001`, `(21) 99999-0001 Ana` e `(0xx21) 99999-0001` continuam passando. O primeiro desenho recusava qualquer dígito depois de letra e deixava criança de fora.
- **Dígito a mais sem letra** (`(20) 3333-4444 (2)`): entra como o banco grava, e a linha mostra o número que vai para a ficha e pede para conferir. Não trava.
- **18 anos ou mais** com responsável na planilha: `Tem 18 anos ou mais: o responsável da planilha não entra.` Não sai quando o responsável é o próprio aluno, sem outro contato.
- **O mesmo aviso vale contra quem já está cadastrado:** o adulto com o e-mail de um aluno da academia aparece com o nome dele, e o e-mail de **alguém da equipe** avisa com o nome, mesmo uma vez só. Nada disso trava: o mestre que é pai pode estar certo.
- **E-mail na linha da criança:** criança não tem conta. Quando há menores com e-mail na coluna do aluno e responsável com nome e sem e-mail, a prévia pergunta uma vez, no alto, com a caixa `O e-mail é do responsável: usar na ficha dele`, desmarcada. Marcada, o servidor refaz as linhas e o banco confere de novo: o que a tela mostra é o que grava. A escolha some quando a planilha é trocada. Ela vale para todas as linhas do mesmo responsável (nome e telefone, a chave do banco); com dois e-mails diferentes, nenhum muda, e as linhas dizem isso. A partir dos 13 anos, a linha pede para conferir se o e-mail não é do aluno.
- **O resultado** sai do que se lê depois de gravar, e não da prévia: outra pessoa pode ter mexido no meio.
- **Célula vazia:** só traços valem como vazio em qualquer coluna; `n/a`, `não tem` e parecidos, no telefone, no e-mail e nas colunas do responsável. No Parentesco, essas palavras só valem sem nenhum responsável na linha: ao lado de um nome, "Nenhum" é erro, e não "Responsável legal".
- **Com aviso:** um filtro com as linhas que entram, mas pedem uma ação, com a contagem, na prévia e no resultado. O alto da prévia diz quantas são e leva até elas. Só o que explica (afastado, menor inativo) não conta.
- **Quem não paga:** "BOLSA", "isento" e parecidos ligados a um plano pago avisam na etapa dos planos, na linha e em Próximos passos, antes de gerar. "Sem bolsa" e "Paga 100%" são de quem paga inteiro.
- Se a leitura dos responsáveis, dos alunos ou da equipe falhar, a prévia não aparece, e a tela pede para tentar de novo.
- Os dois arquivos baixados levam o motivo com o número da linha, **sem** nome, e-mail nem telefone de responsável.
- **Nova turma e Editar turma**, embaixo de "Grade semanal": `Quem está na turma leva falta em toda aula dela. Se os alunos se dividem por dia ou horário, faça uma turma para cada grupo.`
- **Informar os números de antes:** `Só sabe alunos por aula? Divida pelos matriculados na turma: 15 de 30 dá 50.`

**Provas:** um teste do banco prende a regra que a tela copia (dois nomes e um e-mail: fica o primeiro, com o parentesco de cada linha). No navegador, a ficha gravada é igual ao que a prévia mostrou. E um nome da planilha em duas turmas, com a falta só no dia certo.

## C. Convidar para o portal
**Arquivos:** `src/app/app/[academySlug]/students/portal/` (nova), `src/lib/students/portal-people.ts` (novo) e `domain.ts`, `src/lib/data/portal-access.ts` e `students.ts`, `src/features/portal/*`, `src/features/students/actions.ts`, `src/components/portal-access/*`, `src/components/students/student-form.tsx`, a lista de alunos, a página da turma, os formulários de aluno e de responsável, a Visão geral (por último), os testes do portal e `tests/e2e/portal-invites.spec.ts` (novo).

- Só dono e administrador; para os outros, página não encontrada antes do streaming. As situações, as etiquetas e o botão único de cada cartão são os do estudo.
- **Uma pergunta por criança quando o parentesco é diferente, quando a planilha não o trouxe ou quando as crianças não têm o mesmo sobrenome.** Os irmãos só vão juntos com o mesmo parentesco e um sobrenome de todos: a palavra que fecha o nome de pelo menos um deles e está no dos outros. Meio-irmãos com o nome comum só no meio têm uma pergunta cada. Com mais de uma criança, a pergunta traz o link da ficha de cada uma. É a segunda barreira contra ligar o filho de outra família; prove com alguém que é mãe de um e pai de outro.
- A conferência vale para o **e-mail que estava na tela**: se alguém o trocou, é recusada e mostra o novo.
- **Criar convite** só depois de conferir (D-S16-2). Pela ficha, continua como hoje.
- O link aparece uma vez, no mesmo cartão, que não muda de lugar. **Abrir WhatsApp** vai ao número do cadastro. Sem telefone, só copiar. "Não quer mensagens" no aluno **ou** no responsável: a tela manda combinar com a pessoa por onde mandar.
- **Criar outro link** confere antes se há vaga na hora: no limite, nenhum convite aberto é derrubado.
- **Limite de 30 por hora:** a tela conta pelas datas de criação dos convites do portal e da equipe e diz a hora em que volta, no fuso da academia.
- **Três grupos,** nesta ordem: Falta conferir, Falta convidar e Precisa de acerto. Os cartões seguem o nome da criança, que é quem a pessoa na porta conhece. Cada cartão fica no grupo em que apareceu até recarregar ou trocar de turma, também quando outra pessoa mexe nele; as contagens seguem a situação de agora.
- **Conferiu por engano? Desfazer:** só para quem ainda não entrou, com um segundo passo que cita todos os vínculos que voltam atrás (também o de criança cancelada ou sem a marca) e o convite aberto. Se o cadastro mudou no meio, ou a academia está suspensa, recusa sem mudar nada.
- **Corrigir o e-mail** em todo cartão de quem não entrou. A mesma pessoa com dois e-mails avisa nos dois cartões; o telefone é comparado no servidor e não vai para o navegador.
- **Sem resposta em 20 segundos,** o cartão avisa e oferece recarregar, lembrando antes dos links ainda não mandados: as ações do servidor saem uma de cada vez e não dá para cortar.
- **Conta errada no aparelho:** a tela do convite, do portal e da equipe, tem sempre "Sair e entrar com outra conta", que volta ao convite.
- O total, a pílula e o título de cada grupo contam **pessoas**, e não a soma das turmas nem os cartões: a mesma pessoa pode estar em duas turmas, e quem treina e é responsável tem dois cartões.
- Telefone e data de nascimento não vão na lista para o navegador; o telefone só entra no link, depois de criar.
- Em Alunos, "Sem acesso" passa a trazer só adultos, com a frase que explica. A Visão geral diz quantos entraram e esperam a conferência.
- Trocar o e-mail de quem já tem convite ou conta avisa, no formulário, que a pessoa sai do portal.

**Provas:** um teste do banco e um do navegador em que outra pessoa confere, **depois** convida, a mãe aceita com uma conta nova e já vê o filho. Hoje os testes só conferem depois do aceite.

## Fica com quem coordena, no fim
`docs/ASSISTED_SETUP.md`, `PILOT_TRAINING.md`, `PILOT_CALENDAR.md` (conferir os responsáveis na porta do treino, de 15 a 22/02), `TEST_SCRIPT.md`, `DATABASE.md`, `ARCHITECTURE.md`, `SECURITY.md`, o inventário (linhas da chamada, do WhatsApp e da planilha) com os anexos 2 e 3 do advogado, o guia do mestre, `docs/test-data/alunos-ficticios.csv` (com e-mails, um repetido entre famílias, um entre adultos, um ramal e alguém em duas turmas), a decisão 31 em `PENDING_DECISIONS.md` (o motivo escrito só é verdade com a trava), `DECISIONS.md`, `CHANGELOG.md` e `PROJECT_MEMORY.md`.

Os três specs novos com academia própria entram na lista `OWN` de `scripts/e2e-groups.mjs`.
