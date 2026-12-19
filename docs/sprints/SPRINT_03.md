# Sprint 03 — Turmas, horários, aulas e frequência: relatório
**Data:** 18/12/2026. **Branch:** `feature/sprint-03-classes`, a partir de `develop` (`d197d48`). **Status:** **aprovada pelo fundador em 18/12/2026**, com push e PR para `develop` autorizados (merge só com nova autorização). As decisões tomadas sem o fundador ainda aguardam confirmação; a defesa no banco contra a inversão de marcações fica para antes do piloto (opção A).

## Objetivo
O professor abre a chamada do treino pelo celular e registra presença, falta ou falta justificada em segundos. A academia mantém turmas e horários semanais, sabe quem está matriculado em cada turma e acompanha a frequência de cada aluno. É a base dos alertas de ausência do OaaS. Plano aprovado "como proposto": `docs/sprints/SPRINT_03_PLAN.md` (decisões D-S3-1 a D-S3-10).

## Critérios de aceitação
| Critério do plano | Status | Evidência |
|---|---|---|
| Dono e admin criam turmas com grade semanal. Professor e financeiro consultam | ✅ | pgTAP `13_classes_roles` (as 10 RPCs × 4 papéis); unit `classes-permissions` e `db-mirror`; E2E `classes.spec.ts` (dono cria uma turma com dois horários; professor recebe 404 em nova e editar; financeiro só consulta) |
| Dono, admin e professor matriculam e desmatriculam, e o histórico de matrícula fica guardado | ✅ | pgTAP `13` e `14` (matrícula por papel; desmatricular grava o fim e guarda a matrícula); E2E (professor matricula e remove pela ficha, com o aviso de faixa etária; o banco guarda as duas matrículas encerradas) |
| Pelo celular (375 px), o professor abre a chamada de hoje e registra a turma inteira com "Marcar todos presentes" e ajustes, sem SQL e sem recarregar a página | ✅ | E2E `attendance-mobile.spec.ts` (Pixel 7 em 375 px): nenhuma requisição de documento depois do primeiro toque, botões de pelo menos 44 px, "Marcar todos presentes" e o primeiro aluno visíveis sem rolar em 375×812 e 390×664 |
| Registro único por aluno e aula, provado no banco, inclusive com gravações simultâneas | ✅ | Chave primária `(session_id, student_id)`; pgTAP `14` e `15`; teste com duas conexões reais no banco; E2E com dois `record_attendance` em paralelo (fica uma linha) |
| Sem chamada em aula cancelada ou futura. A janela de correção do professor é respeitada | ✅ | pgTAP `14` (aula cancelada, aula futura, 48 h no limite exato e 1 segundo depois); E2E (chamada cancelada e chamada fora do prazo só para consulta; o dono ainda corrige; o servidor recusa aula extra no futuro) |
| Histórico por aluno e por turma, com a frequência calculada conforme o OUTCOMES (casos de borda) | ✅ | Ficha do aluno ("Frequência" e "Últimas aulas") e página da turma ("Últimas aulas"); pgTAP `14`, seção H (aula cancelada fora, justificada fora do denominador, matrículas sobrepostas, avulso, arredondamento em toda a grade de 0 a 40); E2E (o percentual bate com as contagens) |
| Isolamento entre academias em todas as tabelas novas (pgTAP, por UUID conhecido) e a matriz de papéis da seção 4 em SQL e TS | ✅ | pgTAP `12_classes_isolation` e `13`; `db-mirror` (papéis de cada RPC = `can.*`); sabotagens S6, S8 e S9 pegas |
| Datas e horários sempre no fuso da academia | ✅ | `private.today_in` e `private.academy_timezone` (pgTAP `14`, São Paulo e Manaus); `zonedInstant` igual ao Postgres nas viradas de horário de verão (unit); E2E com o navegador em Tóquio; na revisão final, a build servida com o servidor em Tóquio (já 19/12), em UTC e no fuso da máquina deu os mesmos textos em 24 telas por papel, e o E2E da chamada passou com o servidor em Tóquio |
| Lint, typecheck, unitários, pgTAP, E2E e build verdes. Revisão de segurança. Documentação, relatório e memória | ✅ local / ⏳ CI | Tudo verde localmente (números abaixo). O CI só roda depois do push, que depende da autorização do fundador |

## Testes executados (resultado final, 18/12/2026)
Verificação completa no commit `1c94885`, em 18/12/2026, entre 22:48 e 22:54 (logs da sessão guardados com a evidência):

| Verificação | Resultado |
|---|---|
| `npm run check` | lint sem problemas, tipos ok, **1225 testes unitários** em 37 arquivos (774 novos nesta sprint; eram 451), build ok |
| `npm run test:db` | **520 asserções pgTAP** em 16 arquivos (330 novas; eram 190), PASS |
| `npx supabase db lint --schema public,private --level warning --fail-on error` | nenhum erro |
| `node scripts/db-mirror-mutations.mjs` | 52 mutações, 0 escaparam |
| `node scripts/pgtap-sabotage.mjs` | 12 sabotagens, todas pegas, schema intacto |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `npm run db:reset` + `npm run test:e2e` | **57 E2E passaram** (desktop e celular) e 1 foi pulado: o do aviso de aula que ainda não começou só roda antes das 22:30 de São Paulo, e passou nas execuções do fim da tarde. São 58 E2E, 40 novos nesta sprint (eram 18) |

Os corretores das revisões também rodaram tudo isso, com o E2E duas vezes seguidas sem `db:reset` (a suíte limpa o que cria). A prova por mutação das correções (desfazer cada uma e ver o teste falhar) está nas seções das revisões.

## O que foi entregue
- **Telas:**
  - **Chamada** (`/attendance`): as aulas do dia no fuso da academia, da grade e extras, cada uma com status e a ação certa ("Abrir chamada", "Continuar chamada", "Ver ou corrigir", "Ver chamada" ou "Prazo do professor encerrado"); "Chamadas em aberto" dos 7 dias anteriores; "Aula extra"; outro dia dos últimos 30.
  - **Chamada da aula** (`/attendance/[id]`), pensada para o celular:
    - Presente, Falta e Justificada com 56 px; cada toque grava na hora, numa fila de envio, e o último toque vence;
    - "Marcar todos presentes", contagens ao vivo, matrícula em cada linha, menor, experimental e avulso sinalizados, afastados à parte e "Saíram da lista" para correções;
    - falha visível e recuperável ("Não salvo: Falta.", "Tentar de novo", "Tentar todas"); as gravações continuam depois de sair da tela, e uma falha depois de sair (também pelo voltar do navegador) aparece no topo da academia, com o link de volta;
    - gravação sem resposta deixa a linha em dúvida até o banco confirmar; "Marcar restantes" nunca passa por cima de marcação não salva; o foco vai para o próximo controle depois de cada ação;
    - fechar com confirmação (quem ficou sem marcação leva falta), cancelar com motivo, trocar o professor da aula;
    - avisos de só leitura (aula cancelada; prazo de 48 h do professor) e de aula que ainda não começou.
  - **Turmas:** lista e arquivadas; cadastro e edição com a grade semanal; página da turma com matrículas, busca para matricular (com o aviso de faixa etária), grade e últimas aulas.
  - **Ficha do aluno:** seções "Turmas" (matricular e remover) e "Frequência" (percentual dos últimos 30 dias; contagens e últimas aulas para dono, admin e professor; só o percentual para o financeiro).
  - **Início:** card "Chamadas de hoje", com os outros cards numa coluna ao lado no computador. **Menu:** "Chamada" e "Turmas", com 44 px; páginas de não encontrado e de erro dentro da academia, com o menu.
  - **"Sair":** POST nativo para `/auth/sign-out`, que confere a origem e recarrega a página.
- **Banco:** migration `20261220000100_classes_attendance.sql`:
  - 5 tabelas com RLS, grants explícitos, FKs compostas e auditoria;
  - 10 RPCs, com abertura de aula idempotente, falta gravada ao fechar, avulso calculado pelo banco e a janela de 48 h do professor;
  - frequência calculada no banco (`private.attendance_rate`), com o financeiro recebendo só o percentual.
- **Seed:** 3 turmas, 12 horários, 34 matrículas, 18 aulas e 161 presenças fictícias.
- **Verificação em scripts:** `scripts/db-mirror-mutations.mjs` e `scripts/pgtap-sabotage.mjs`, que também passaram a rodar no CI; os scripts das capturas das Sprints 02 e 03 ficam nas pastas dos relatórios.

## Evidências visuais
Capturas do build de produção, com os dados fictícios do seed, geradas por `docs/sprints/sprint-03/capture.mjs` (navegador em português, `db:reset` antes).

**Celular (375 px), professor:**
- [Início com "Chamadas de hoje"](sprint-03/m01-inicio-professor.png)
- [Chamada da aula em andamento](sprint-03/m02-chamada-professor.png): marcações, contagens, avulso e o prazo do professor
- [Aviso de marcação não salva no topo da academia](sprint-03/m05-aviso-marcacao-nao-salva.png), depois de sair da chamada pelo voltar do navegador com a conexão caindo
- [A linha de volta na chamada](sprint-03/m06-linha-sem-confirmacao.png): "Sem confirmação: Falta." e "Tentar de novo"
- [Tela Chamada do dia](sprint-03/m03-chamada-de-hoje.png)
- [A chamada no tema escuro](sprint-03/m04-chamada-professor-escuro.png)

**Computador (1280 px):**
- [Turmas](sprint-03/d01-turmas.png), [página da turma](sprint-03/d02-turma-dono.png) e [nova turma com a grade semanal](sprint-03/d03-nova-turma.png), como dono
- [Ficha do aluno com Turmas e Frequência](sprint-03/d04-ficha-frequencia-dono.png), como dono
- [A mesma ficha para o financeiro](sprint-03/d05-ficha-financeiro.png): só o percentual de frequência, sem contagens
- [A Chamada para o financeiro](sprint-03/d06-chamada-financeiro.png): só consulta, sem ações nem contagens

## Revisões
- **Banco, revisão adversarial** (detalhes em `SECURITY.md`): 1 achado médio, em que o financeiro remontava a chamada pelo resumo de frequência, e 5 baixos ou informativos. Todos foram corrigidos, cada um com um teste pgTAP que falhava antes.
- **App, revisão de segurança** (detalhes em `SECURITY.md`): nenhum achado alto ou médio; 3 baixos e 5 informativos, corrigidos ou aceitos e documentados. No banco, o financeiro ainda lia as contagens pela RPC; passou a receber só o percentual.
- **App, revisão de UX** no navegador (`docs/sprints/sprint-03/ux-review.md`): 156 capturas em 375 e 1280 px, claro e escuro, com axe-core; 27 achados, sendo 1 alto (marcação perdida ao sair da chamada no meio de uma gravação). Todos foram tratados; dois pediram decisão (UX-11 e UX-25).
- **Revisão final em 4 lentes** (chamada, segurança, páginas e testes), com verificação adversarial de cada achado: 23 achados, todos confirmados por verificadores independentes e corrigidos com teste.
  - **Chamada (7):** 3 médios. R1: a resposta de uma gravação que se perdia deixava uma marcação errada no banco sem aviso; agora a linha fica em dúvida. R2: uma requisição travada parava a fila da aula até recarregar; agora há tempo-limite de 20 s. R3: fechar, cancelar ou trocar o professor sem rede derrubava o app na página de erro da raiz. E 4 baixos: falha de aluno que saiu da lista, "Marcar todos" sobre falha, confirmações de saída e foco.
  - **Segurança (4):** 3 baixos (memória da chamada que sobrevivia ao "Sair", logout preso atrás de uma gravação, mensagem bruta de erro no navegador) e 1 informativo (id da matrícula na ficha). Detalhes em `SECURITY.md`.
  - **Páginas (5):** 5 baixos (link de matrícula na chamada vazia, textos de arquivar, horário quebrado, busca depois de matricular, card sozinho no início). Detalhes em `ux-review.md`.
  - **Testes (7):** 2 médios (E2E que quebrariam dias depois de rodar sem `db:reset`) e 5 baixos (concorrência real na abertura da aula, instantes do servidor, filtro do aviso, seletor frágil, histórico por turma sem asserção).
  - **Firmes:** o financeiro sem o detalhe das presenças em 25 páginas e no banco; ações adulteradas recusadas; busca sem injeção; nenhum código de servidor no navegador; fuso do servidor (Tóquio, UTC); 256 capturas com axe-core sem violações; mutações: os 10 comportamentos mais importantes da chamada são pegos pelos testes.
- **Segunda revisão (das correções da revisão final)**, em 3 lentes com verificação adversarial: 24 achados, todos confirmados; 22 corrigidos com teste e prova por mutação (23 mutações nos unitários e 11 no E2E, todas pegas), 2 pedem decisão.
  - **Chamada (4):** 1 médio (ROLL2-01: uma gravação que passava do tempo-limite continuava viva e podia chegar ao banco depois de uma nova; a tela mostrava "Presente" e o banco ficava com "Falta"). Agora a fila espera a requisição presa, e o resultado tardio vale. E 3 baixos: o tempo-limite contava o tempo na fila do Next, um avulso removido voltava com um retrato velho, e o foco se perdia com os "Afastados" recolhidos.
  - **Segurança (5):** 2 médios (o "Sair" falhava aberto com o servidor de autenticação fora; a sessão expirada virava "sem conexão"), 1 baixo (outra conta na mesma aba gravaria as marcações da primeira), corrigidos; 1 baixo e 1 informativo pedem decisão (token válido até 1 h depois do "Sair"; "Sair" encerra todos os aparelhos).
  - **UX e testes (15):** 4 médios e 11 baixos (ver `ux-review.md`).
- **Terceira revisão (das correções da segunda)**, em 3 lentes, com um teste de modelo da chamada (o código real da fila contra um banco falso, a fila do Next, quedas de rede e navegação; cerca de 4,1 milhões de passos): 30 achados confirmados e 1 refutado; 20 corrigidos com prova por mutação; o resto pede decisão ou ficou registrado.
  - **As três garantias centrais da chamada se mantiveram, sem nenhuma violação:** nenhuma marcação antiga vence uma nova no banco; a fila nunca trava quando toda gravação termina; a dúvida sempre acaba quando chega um retrato novo ou uma gravação confirmada.
  - **Chamada (7):** casos raros nas bordas (recusa tardia de um aluno num envio que passou do tempo-limite, retrato feito com a gravação ainda viva, avulso incluído de novo) e textos; os que dependem da ordem do servidor esperam a defesa no banco.
  - **Autenticação (9):** o "Sair" ainda usava o escopo global; a resposta dele não expirava os cookies; demorava cerca de 50 s com o servidor de autenticação fora; cookies sem Secure; troca de senha sem sessão; e 4 informativos.
  - **UX e testes (14):** a gravação presa sem orientação (alto), "Confirmar e fechar" travando nesse momento, textos, nenhum E2E passando dos 20 s, a limpeza dos testes dando falta aos alunos do seed.
  - **Teste de modelo permanente:** `tests/unit/attendance-roll-model.test.ts` (cerca de 2 s), que quebra se alguém desfizer as correções das revisões (15 mutantes, todos pegos).

## Problemas encontrados e como foram resolvidos
1. **"Não aberta" em datas antes de a grade existir:** uma turma criada hoje aparecia como "Não aberta" nos 30 dias anteriores. Agora o horário só conta a partir do dia em que entrou na grade.
2. **Cache de voltar e avançar do Next 16:** a gravação da chamada não revalida a página (de propósito, para não recarregar a cada toque), e o voltar do navegador mostrava contagens velhas. A tela de destino é atualizada depois de a fila esvaziar; um teste E2E falha sem a correção.
3. **Lote inteiro derrubado por um aluno:** a RPC grava tudo ou nada. Agora a fila divide o lote em metades até isolar a linha do problema.
4. **O financeiro lia as contagens pela RPC:** a tela mostrava só o percentual, mas a função entregava presenças, faltas e justificadas. Corrigido no banco.
5. **PostgREST:** `classes?select=students(...)` não funciona com as FKs compostas; a leitura passa por `class_enrollments(students(...))`.
6. **Testes:** colisões do modo estrito do Playwright entre o texto de um aviso e o de um selo, resolvidas com `exact`; o logotipo tinha 43,9 px de altura e passou para 44.
7. **`SubmitButton` (Sprint 02):** um `disabled={false}` explícito desligava a trava de envio, porque as props de quem chama vinham depois das calculadas. Corrigido; o teste novo falha com a ordem antiga.
8. **Gravação sem resposta não é recusa (R1):** a fila tratava toda falha como "nada foi gravado". Com a resposta perdida, a marcação podia estar no banco e a tela mostrava outra. Agora só a recusa com a chave do erro garante que nada foi gravado; sem resposta, a linha fica em dúvida até uma gravação confirmada ou um retrato novo.
9. **`useActionState` relança a ação que rejeitou (R3):** sem rede, fechar a chamada derrubava o app inteiro na página de erro da raiz. Os formulários da chamada passaram a usar `settleFormAction`, e a academia ganhou a própria página de erro.
10. **"Sair" sem recarregar (SEC-S3-R1):** a memória da chamada sobrevivia ao logout na mesma aba. "Sair" virou um POST nativo e a memória guarda o usuário.
11. **O tempo-limite não cancela a requisição (ROLL2-01):** o navegador não tem como cancelar uma Server Action; depois de desistir de esperar, a fila mandava a próxima, e a antiga ainda podia gravar por cima. Agora a fila espera a requisição presa, e o resultado tardio vale.
12. **Proxy e Server Actions (SEC2-02):** o redirecionamento do proxy para o login quebrava a resposta da Server Action, e a sessão expirada aparecia como "sem conexão". O proxy deixa a ação passar, e cada ação exige a própria sessão.
13. **"Sair" com o servidor de autenticação fora (SEC2-01):** no escopo global, o Supabase só apaga a sessão local se o /logout der certo. A rota agora encerra a sessão local e apaga os cookies na resposta.
14. **A resposta do "Sair" não apagava os cookies (SEC3-AUTH-02):** o `Max-Age=0` se perdia quando o Next juntava os cookies da resposta com os da biblioteca, e ainda sobrescrevia a remoção certa. Agora a expiração usa uma data no passado, que sobrevive à junção.
15. **Envio antes de a página carregar:** os formulários passaram a usar uma função do navegador em vez da Server Action direta. Conferido no React instalado: ele guarda o envio feito antes de carregar e o reenvia depois, então o login continua funcionando em celular lento.

## Decisões para o fundador confirmar
Estão em `docs/DECISIONS.md`, nas seções da Sprint 03 (banco, revisão do banco, app e revisões do app). As principais:
- o financeiro vê **só o percentual** de frequência, também no banco, e só dos últimos 30 dias até hoje;
- percentual arredondado para o inteiro mais próximo (199 presenças e 1 falta dão 100%);
- **"Afastados"** na chamada, como no resto do app, em vez de "Em licença" (UX-11);
- abrir a chamada antes de a aula começar **só avisa**, não bloqueia (UX-25);
- faltas gravadas ao fechar a chamada (o afastado não leva falta); o avulso só pode estar presente; cancelar só sem marcações;
- o professor da aula é o padrão da turma, se estiver ativo;
- "Cancelar aula" continua oferecido com marcação não salva na tela (se a marcação chegou ao banco, o banco recusa o cancelamento);
- **escopo do "Sair":** decidido pelo fundador, só neste aparelho (SEC2-05);
- **defesa no banco contra a inversão de marcações:** recomendo fazer antes do piloto, numa etapa própria; ela fecha os casos raros que sobraram, deixa a fila andar sem esperar a gravação presa e permite guardar a fila na aba, para recarregar não perder nada;
- **token depois do "Sair":** uma cópia do cookie vale até 1 h (limite do Supabase); por ora aceito e documentado, com cookies HttpOnly, e o prazo do token se decide ao criar o Supabase de produção (SEC2-04);
- pergunta: a matrícula pode ter data retroativa? Hoje ela começa sempre no dia, e a chamada de um dia anterior de uma turma nova fica vazia.

## Riscos e pendências
- **Conexão no tatame:** não há modo offline completo (fora do escopo do plano). A chamada mostra o que não foi salvo e permite tentar de novo, inclusive depois de sair da tela. "Sair", recarregar e fechar a aba pedem confirmação com marcação a caminho ou com falha; um link para outra academia também.
- **iPhone e abas descartadas:** o Safari do iOS não mostra a confirmação do `beforeunload`, e o celular pode descartar uma aba em segundo plano sem aviso. Nesses casos, uma falha que ainda não foi tentada de novo some com a aba. Se o piloto mostrar que isso acontece, guardar as falhas no `sessionStorage`.
- **Requisição presa:** o navegador não cancela uma Server Action. A fila espera a requisição presa terminar; se a conexão ficar presa por minutos, a tela explica a espera (as marcações seguintes aparecem "Na fila" e saem sozinhas quando a resposta chegar), e recarregar perde o que está na fila (o navegador pergunta antes). Uma requisição em voo no momento de recarregar ainda pode gravar depois; a defesa definitiva é no banco (número de sequência da aba por aula e aluno), que fica para depois.
- **Entrevista com o mestre (D10):** pode mudar a tela de chamada, a regra de abrir antes da hora e o pedido de modo offline.
- **Desempenho:** cada envio da chamada faz a checagem da academia, a do registro e a RPC. Observar no piloto.
- **Testes E2E:** dependem do seed. A turma "Kids E2E" criada é arquivada no fim e as aulas extras abertas pela API são canceladas, então a suíte passa de novo sem `db:reset` (provado: duas execuções seguidas). O teste da chamada fora do prazo acha o link pela aula, mas ainda precisa das aulas fechadas do seed (entre hoje − 30 e hoje − 3 dias), ou seja, de um `db:reset` nas últimas 4 semanas. O teste do aviso de aula que ainda não começou é pulado depois das 22:00 de São Paulo.
- **Infraestrutura:** o Supabase da BeltFlow ainda não existe, e a Vercel (`beltflow-theta`) publica o `main`, que só tem o kit de planejamento. Passos em `docs/DEPLOYMENT.md`.
- **Débito pequeno:** unificar a etapa de confirmação da turma com a do aluno (`class-confirm-step.tsx` copia a da Sprint 02); títulos das abas genéricos ("Chamada da aula"); botões de 40 px da Sprint 02 (padronizar em 44 px); a próxima Server Action da mesma visita ainda espera atrás de uma gravação travada (um caminho de rede próprio para a chamada fica para depois).

## Próximos passos
1. **Fundador:** revisar as decisões marcadas para confirmação e testar a chamada no celular (para subir o ambiente, ver a seção 3 da memória do projeto).
2. **Fundador:** autorizar o push da branch e o PR para `develop`. O CI roda nesse momento.
3. **Fundador:** criar o projeto Supabase da BeltFlow e seguir os passos da Vercel em `docs/DEPLOYMENT.md`, depois que tudo estiver redondo (decisão de 18/12/2026), de preferência uma semana antes do piloto.
4. **Sprint 04 (graduação):** usa a frequência desta sprint; a elegibilidade nunca substitui a aprovação do mestre.
