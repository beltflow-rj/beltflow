# Segurança e permissões
| Papel | Acesso |
|---|---|
| Platform Super Admin | Gestão da plataforma; acesso a dados privados de clientes somente excepcional, autorizado e auditado |
| Owner | Gestão da própria academia, permissões e aprovação de graduação |
| Academy Admin | Operações delegadas; sem transferir propriedade ou elevar privilégios indevidamente |
| Instructor | Turmas/alunos autorizados, chamada, avaliação, sugestão; graduação apenas se explicitamente autorizado |
| Financial Staff | Cobranças e pagamentos da academia; sem avaliações privadas |
| Student | Próprios dados permitidos, sem editar graduação/pagamentos |
| Guardian | Somente alunos com vínculo verificado; dados permitidos |
| Público | Página publicada, envio de lead, verificação mínima de certificado |

RLS deny-by-default; verificar auth.uid(), membership ativo, papel e escopo; políticas SELECT/INSERT/UPDATE/DELETE com USING e WITH CHECK adequados. Evitar recursão de policies; funções privilegiadas revisadas, search_path fixo e grants mínimos. Storage privado com políticas por tenant; URLs assinadas curtas. Nunca confiar em role ou academy_id de metadata editável pelo usuário. Testar acesso cruzado por IDs conhecidos, escrita cruzada, alteração de papel, vínculo de responsável inválido, usuário removido e acesso anônimo.

LGPD: mapear finalidades, bases legais, minimização, retenção, direitos de titulares, incidentes e responsabilidades controlador/operador. Crianças/adolescentes: melhor interesse, responsáveis verificados e base legal adequada. Dados médicos somente quando necessários e protegidos. Política de privacidade e termos revisados juridicamente. Não expor nomes de menores em certificados públicos por padrão. Segredos em env, não logs; rate limiting de login/formulários; validação de uploads; backups e restauração testada. Revisão humana de segurança antes do piloto real e lançamento.

## Controles implementados (Sprint 01)
| Controle | Onde | Evidência |
|---|---|---|
| RLS em 100% das tabelas de `public` | migration | `01_rls_baseline.sql` |
| `anon` sem nenhum privilégio de tabela, coluna ou função | migration (`revoke` + `auto_expose_new_tables=false`) | `01_rls_baseline.sql` |
| Tabelas futuras nascem sem grants para `anon`/`authenticated` (`alter default privileges`) | migration | `01_rls_baseline.sql` (localmente o stack já não expõe tabelas novas; confirmar no Security Advisor remoto) |
| `authenticated` sem INSERT/DELETE direto; escrita sensível só por RPC | migration | `01_rls_baseline.sql`, `03_roles.sql` |
| Isolamento entre academias por UUID conhecido (leitura e escrita) | policies + RPCs | `02_tenant_isolation.sql` (16 asserções) |
| Sem autoelevação; admin não promove a admin; ninguém promove a owner nem altera o owner | RPCs | `03_roles.sql` |
| Membro removido perde acesso imediatamente | `is_academy_member` exige `status = active` | `03_roles.sql` + teste de sabotagem |
| Convite: token 256 bits, só hash no banco, uso único, 7 dias, preso ao e-mail confirmado | RPCs | `04_invitations.sql` |
| Super Admin não ganha acesso a dados privados das academias | policies | `04_invitations.sql`, E2E |
| Funções privilegiadas com `search_path = ''`; helpers em schema `private` fora da API | migration | `supabase db lint` sem erros |
| Sessão validada com `getClaims()` no servidor; proxy só renova sessão e barra anônimos | `src/lib/supabase/*`, `src/proxy.ts` | E2E |
| Tenant resolvido no servidor a partir da URL (`requireAcademy`); 404 sem vínculo | `src/lib/data/academies.ts` | E2E |
| Proteção contra open redirect no parâmetro `next` | `safeNextPath` | unit + E2E |
| Mensagens sem enumeração de contas (cadastro e recuperação de senha) | `src/features/auth/actions.ts` | revisão |
| Erros do banco traduzidos; nunca exibidos brutos. Só as chaves conhecidas chegam ao navegador (`dbErrorKey`, com `Object.hasOwn`) | `src/lib/errors.ts` | revisão; unit `classes-actions-scope` (Sprint 03) |
| Senha ≥ 10 com letras e números; confirmação de e-mail; troca de senha exige sessão recente | Zod + `config.jsonc` | unit |
| Cabeçalhos: X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS; `poweredByHeader` off | `next.config.ts` | revisão |
| Página de convite com `referrer: no-referrer` | `src/app/invite/[token]` | revisão |
| CSRF em Server Actions | verificação de origem nativa do Next.js | — |
| Nenhuma chave secreta usada pela aplicação (até a Sprint 07b; desde então só `src/lib/public/lead-intake.ts`, ADR-0010) | `.env.example`, teste estático `tests/unit/lead-intake-static.test.ts` | revisão |
| Auditoria de memberships, convites, academias e Super Admin | triggers `audit_row` | consulta manual |

**Prova de eficácia dos testes:** a policy de leitura de academias foi sabotada de propósito (`using (true)` + grant para `anon`); 6 asserções falharam em 3 arquivos (02_tenant_isolation, 03_roles, 01_rls_baseline). Restaurada, a suíte voltou a passar.

## Controles implementados (Sprint 02)
| Controle | Onde | Evidência |
|---|---|---|
| RLS e grants explícitos nas 8 tabelas novas; `academy_counters` sem nenhum acesso direto; nenhuma tabela nova com INSERT, UPDATE ou DELETE para `authenticated` | migration | `01_rls_baseline.sql`, `06_students_isolation.sql` |
| Isolamento entre academias em alunos, eventos, observações, responsáveis, vínculos, professores e configurações, por UUID conhecido (leitura e escrita) | policies + RPCs | `06_students_isolation.sql` |
| Vínculo aluno–responsável impossível entre academias, mesmo por SQL direto | FKs compostas `(academy_id, ...)` | `08_students_rules.sql` |
| Cadastrar e vincular responsável é atômico, só para dono e admin, e não cruza academias | RPC `create_and_link_guardian` | `10_guardian_create_and_link.sql` (sabotagem: sem a checagem de papel, 4 das 14 asserções falham) |
| Retorno após editar responsável só para a ficha de um aluno da mesma academia (sem open redirect nem `..`) | `studentReturnPath` na página e na Server Action | unit `students-domain` (14 casos) |
| Matriz de papéis: financeiro só lê; professor não cancela, não reativa cancelado, não arquiva, não vincula responsável e não gerencia professores nem configurações | RPCs (`require_role`) + `can.*` na interface | `07_students_roles.sql`, unit `students-permissions` |
| Observações privadas invisíveis ao financeiro | policy própria em `student_notes` | `07_students_roles.sql` |
| Fotos: bucket privado; assinatura, tipo e tamanho (900 KB) checados na Server Action; regravação no servidor com `sharp` (sem EXIF/GPS, orientação aplicada, até 800 px); caminho exato `academia/aluno/<uuid>.jpg` com objeto existente; sem sobrescrita no Storage; URL assinada de 5 minutos; financeiro e outras academias sem acesso; menor só com responsável legal | Storage + `set_student_photo` + `uploadPhotoAction` | `09_student_photos.sql`, `11_security_hardening.sql`, unit `student-photo` |
| Menor de 18 anos só fica ativo com responsável legal; idade calculada no fuso da academia | RPCs | `08_students_rules.sql` |
| Histórico de status imutável, inclusive para funções privilegiadas | trigger `forbid_change` | `08_students_rules.sql` |
| Matrícula sequencial sem corrida entre cadastros simultâneos | lock de linha em `academy_counters` | `08_students_rules.sql` |
| Minimização (LGPD): sem CPF, RG, dados de saúde, gênero ou endereço do aluno | modelo de dados (D-S2-5) | revisão |
| Registro de ciência de uso dos dados com versão, autor e data | `create_student` | `08_students_rules.sql` |
| Ids da URL validados como UUID; tenant sempre de `requireAcademy`; página sem permissão devolve 404 | páginas em `src/app/app/[academySlug]/` | revisão + E2E |
| Erros de negócio traduzidos; toda chave lançada pela migration tem tradução | `src/lib/errors.ts` | unit `db-mirror` |

**Ajuste aprovado (D-S2, ver `DECISIONS.md`):** o financeiro lê todas as colunas de `students`, inclusive data de nascimento, telefone e e-mail. Permissão por coluna no Postgres vale por perfil de banco, não por papel do app. Observações e fotos continuam fora do alcance dele.

## Revisão de segurança da Sprint 02 (2026-12-18)
- **Método:** 4 revisores independentes, cada um com uma lente (autorização e isolamento; entradas, upload e ataques web; privacidade e LGPD; regras de negócio e concorrência). Eles sondaram o app e o banco locais com as contas sintéticas. Depois, um verificador por lente tentou refutar cada achado.
- **Resultado:** 1 achado médio, o open redirect no `next` do login (código da Sprint 01), e os demais baixos ou informativos. Nenhum crítico ou alto. Todos foram confirmados pela verificação adversarial.
- **Correções:** migration `20261219000300_security_hardening.sql` (pgTAP `11_security_hardening.sql`) e os ajustes de app listados em `DECISIONS.md` ("Decisões da revisão de segurança da Sprint 02").
- **Controles que os revisores testaram e acharam firmes:** isolamento entre academias por UUID conhecido, com ataques reais às RPCs, ao REST e ao Storage; argumentos de Server Actions adulterados no cliente (`.bind`); injeção de filtro no PostgREST da busca; ausência de `dangerouslySetInnerHTML`; cabeçalhos de segurança; checagem de origem das Server Actions; locks (`FOR UPDATE`) contra corridas na regra do menor; matrícula sequencial.

**Riscos aceitos (documentados, sem mudança nesta sprint):**
- Uma RPC responde "sem permissão" para UUID de outra academia e "não encontrado" para UUID inexistente. Revela a existência, mas exige um UUID v4 vazado.
- Excluir um aluno pelo Studio apaga em cascata o histórico e os vínculos. Só operadores podem fazer isso; o fluxo de exclusão da LGPD precisa tratar o caso.
- `audit_logs` guarda cópias completas das linhas, com dados pessoais. Desde a Sprint 06b ninguém da academia lê as linhas: só o dono vê o histórico, pelo mapa que esconde os campos sensíveis. A redação e a retenção entram no fluxo de exclusão.
- O termo buscado (nome do aluno) vai na URL (`?q=`) e pode ficar no histórico do navegador e nos logs de hospedagem. A retenção de logs será definida no deploy.
- `create_guardian` continua aberto ao professor, como no plano. Sem vínculo, o cadastro fica solto; o fundador decide se fecha.

## Controles implementados (Sprint 03)
| Controle | Onde | Evidência |
|---|---|---|
| RLS e grants explícitos nas 5 tabelas novas: só leitura para `authenticated` e nenhuma escrita direta (INSERT, UPDATE, DELETE), nem para o dono | migration `20261220000100_classes_attendance.sql` | `12_classes_isolation.sql` (sabotagem: dar escrita em `attendance` é pego) |
| Isolamento entre academias em turmas, grade, matrículas, aulas e presenças, por UUID conhecido, na leitura e nas 10 RPCs | policies + RPCs | `12_classes_isolation.sql` (sabotagem: `classes_select using (true)` falha em 2 arquivos) |
| Vínculo impossível entre academias, mesmo por SQL direto: turma e professor, grade e turma, matrícula e aluno ou turma, aula e turma, horário ou professor, presença e aula ou aluno | FKs compostas `(academy_id, ...)` | `15_classes_constraints.sql` (10 violações, cada uma pelo nome da restrição) |
| Matriz de papéis: dono e admin gerenciam turmas e grade; dono, admin e professor matriculam e fazem a chamada; o financeiro só consulta | `require_role` nas RPCs + `can.*` | `13_classes_roles.sql` (10 RPCs × 4 papéis), unit `classes-permissions` e `db-mirror` |
| O financeiro não lê o detalhe das presenças (D-S3-10): não lê `attendance`, só pede o resumo dos últimos 30 dias até hoje e recebe **só o percentual** (as contagens vêm nulas para ele) | policy `attendance_select` + `student_attendance_summary` + `private.attendance_rate` | `13_classes_roles.sql`, `14_attendance_rules.sql` e `db-mirror` (sabotagens: abrir a policy e devolver as contagens ao financeiro são pegas) |
| Janela de 48 h do professor depois do fim da aula; dono e admin sem janela | `private.session_window_open` (fora do alcance do `authenticated`), espelhada em `canEditSession` | `14_attendance_rules.sql` (no limite exato vale; 1 segundo depois, não), unit `classes-permissions` |
| Um registro por aluno e aula; uma aula por turma e início, e por horário da grade e data local, inclusive com gravações simultâneas | chave primária, unicidades, `FOR UPDATE` e `on conflict` | `14` e `15`, mais um teste com duas conexões reais |
| Sem chamada em aula cancelada ou futura; aula só de 2000-01-01 até hoje; hora 24:00 recusada | RPCs + CHECK `class_schedules_starts_before_midnight` | `14_attendance_rules.sql` |
| O banco decide quem é avulso, e o avulso só pode estar presente; o cliente não envia `drop_in` | `record_attendance` + CHECK `attendance_drop_in_present` | `14` e `15` |
| JSON das RPCs estrito: chave a mais, tipo errado ou aluno repetido são recusados | `save_class`, `record_attendance` | `14_attendance_rules.sql`, `db-mirror` |
| Auditoria de todas as escritas, inclusive a correção depois de fechar a chamada (quem, quando, o antes e o depois) | triggers `audit_row` nas 5 tabelas | `15_classes_constraints.sql` |
| "Hoje", datas e horas no fuso da academia | `private.today_in` e `private.academy_timezone` | `14_attendance_rules.sql` (São Paulo e Manaus) |
| Toda ação de turma e de chamada confere o id vindo do cliente contra a academia da URL antes da RPC; caminhos e redirecionamentos usam o slug da academia, nunca o argumento cru | `src/features/classes/actions.ts`, `src/features/attendance/actions.ts` (`classExists`, `sessionExists`, `studentExists`) | unit `classes-actions-scope` (falha no código antigo) |
| O mínimo vai para o navegador: a chamada não leva data de nascimento (só "menor" e a idade), nem o horário de cada marcação; a turma e a ficha do aluno não levam o id da matrícula; o financeiro não recebe contagens nem links de chamada | DAL (`src/lib/data/*`) e páginas | sondas do payload das páginas na revisão; unit `student-enrollments-dal`; E2E do financeiro |
| Busca de alunos (matrícula e avulso) sem injeção de filtro no PostgREST: caracteres especiais saem antes do `.or()`, até 10 resultados | `src/lib/classes/search.ts` | unit `classes-search` e sondas com entradas hostis |
| Uma seção da ficha do aluno que falha não derruba a página inteira | `src/lib/sections.ts` | unit `sections` |
| A memória da chamada só existe no navegador (no servidor, escrever nela lança erro) e é por usuário: o aviso de marcação não salva aparece só na academia da URL, só para o usuário que abriu a chamada e só para quem vê o detalhe das presenças; quem entra depois na mesma aba começa do zero. Desde a defesa contra a inversão (19/12/2026), a aba também guarda no `sessionStorage` o id de aba, o contador e a fila de marcações sem confirmação (ids de alunos e status; nos avulsos, nome, matrícula e a marca de menor), por até 12 h; o "Sair" apaga tudo isso (SEC-AO-01) | `src/components/classes/roll-store.ts` (`leftRollsOf`), `unsaved-rolls-notice.tsx` | unit `attendance-roll-store`; E2E do aviso e do "Sair" |
| "Sair" é um POST nativo para um Route Handler que confere a origem do pedido (403 para outro site): a página recarrega e descarta a memória da aba, e o logout não espera na fila de Server Actions. Encerra só a sessão deste aparelho (escopo local, decisão do fundador); espera no máximo 3 s pelo servidor de autenticação, e a resposta apaga os cookies de sessão com data no passado de qualquer jeito; o proxy não renova a sessão nessa rota; sem rede, o app avisa que não saiu | `src/app/auth/sign-out/route.ts`, `src/components/app/sign-out-form.tsx`, `src/lib/supabase/proxy.ts` | E2E "Sair recarrega a página" (o próximo usuário na mesma aba não vê nada do anterior); unit `auth-session-cookies` (/logout com 503, 500, 429 e sem rede) |
| Cookies de sessão HttpOnly (o app não tem cliente Supabase no navegador) e Secure quando o site está em HTTPS | `src/lib/supabase/cookie-options.ts`, `server.ts`, `proxy.ts` | unit `auth-session-cookies` |
| O proxy não redireciona Server Actions (POST com `next-action`): cada ação exige a própria sessão, e a gravação da chamada recusa outra conta conectada na mesma aba (`session_changed`) ou a falta de sessão (`not_authenticated`); o id do usuário vindo do cliente só serve para recusar | `src/lib/supabase/proxy.ts`, `src/features/attendance/actions.ts` | unit `auth-session-cookies` e `classes-actions-scope`; E2E "sessão que acabou no meio da chamada" |
| Erro inesperado numa página da academia não mostra detalhe técnico, e uma ação de formulário sem resposta vira o erro de conexão sem derrubar a página | `src/app/app/[academySlug]/error.tsx`, `settleFormAction` em `src/lib/forms.ts` | unit `forms-settle`; E2E "sem conexão" |
| Prova de que os testes pegam erros: 52 mutações de uma linha (SQL e TypeScript) contra o `db-mirror`, e 12 sabotagens do banco contra o pgTAP, em transação desfeita | `scripts/db-mirror-mutations.mjs`, `scripts/pgtap-sabotage.mjs` | 52 de 52 e 12 de 12 pegas (18/12/2026) |

## Revisão adversarial do banco da Sprint 03 (2026-12-18)
- **Método:** um revisor tentou quebrar a migration com sondas reais no banco local, em transações descartadas, com cada papel e entre academias. Cada achado foi confirmado de novo antes da correção, e cada correção ganhou um teste pgTAP que falhava antes dela.
- **Resultado:** 1 achado médio e 5 baixos ou informativos. Nenhum acesso entre academias, nenhuma escalada de papel.
  - **Médio:** pelo resumo de frequência, o financeiro remontava a chamada dia a dia (janelas de um dia, ou a diferença entre janelas que deslizam). Corrigido: ele só pede os últimos 30 dias até hoje.
  - **Baixos e informativos:** trocar o fuso criava uma segunda aula para o mesmo horário; a hora 24:00 era aceita; datas infinitas ou absurdas eram aceitas; a falta errada de um aluno que saiu ficava presa na frequência; um avulso com falta era possível por SQL direto.
- **Firmes nos testes do revisor:** grants (nenhuma função executável por `anon` ou `PUBLIC`), isolamento com ids misturados entre academias, janela de 48 h em todas as RPCs da chamada, corrida real de duas conexões no `open_session`, `search_path` vazio em todas as funções e auditoria.

**Risco aceito:** quem consulta o percentual de 30 dias todo dia percebe as variações ao longo do tempo. Isso é inerente a mostrar um percentual.

## Revisão de segurança do app da Sprint 03 (2026-12-18)
- **Método:** um revisor sondou o app e o banco locais com as contas sintéticas, por papel e entre academias: payload das páginas por papel, entradas hostis na busca, ids de outra academia nas ações, períodos do resumo de frequência, lotes da chamada com um aluno inelegível. Depois, um agente conferiu cada achado, corrigiu e escreveu um teste que falharia antes.
- **Resultado:** nenhum achado alto ou médio; 3 baixos e 5 informativos. O revisor achou firmes: o tenant vindo de `requireAcademy`, o Zod em todo id, a matriz `can.*` igual à das RPCs, o financeiro sem consulta à tabela de presenças, a busca, a tradução dos erros, o fuso e a ausência de import de servidor no navegador.
- **Corrigidos:**
  - **F1 (baixo):** as ações de escrita mandavam o id do cliente direto à RPC, que autoriza pela academia do próprio registro. Um usuário de duas academias podia mexer na B por uma ação da A, e a diferença entre "sem permissão" e "não encontrado" chegava à tela. Agora toda ação confere o id contra a academia da URL antes da RPC e responde "Registro não encontrado." nos dois casos;
  - **F2 (baixo):** um aluno que ficou inelegível derrubava o lote inteiro da chamada, com a mesma mensagem em todas as linhas. Agora o envio se divide em metades até isolar a linha do problema;
  - **F3 (baixo):** uma falha ao carregar a frequência derrubava a ficha inteira do aluno. Agora cada seção carrega por conta própria, e `getAcademySettings` não cai mais em silêncio no fuso de São Paulo quando a leitura falha;
  - **F4 (informativo):** a paginação supunha o limite de 1000 linhas do PostgREST; agora usa o total exato;
  - **F5 (informativo):** campos sem uso iam para o navegador (o horário de cada marcação e o id da matrícula);
  - **F7 (informativo):** revalidação e redirecionamento usavam o slug cru do argumento;
  - **F8 (informativo):** a fila de envio da chamada ficava presa à instância da tela. Agora a tela de destino atualiza depois de a fila esvaziar, e a chamada não remonta ao fechar.
- **No banco:** o financeiro, chamando a RPC direto com a própria sessão, lia as contagens de 30 dias (presenças, faltas e justificadas), mais do que a D-S3-10 aprovada ("só o percentual"). Corrigido na migration: `student_attendance_summary` devolve o percentual calculado no banco (`private.attendance_rate`) e as contagens nulas para o financeiro.
- **Aceitos e documentados:**
  - **F6:** a página bloqueada responde HTTP 200 com a página de não encontrado, porque o `loading.tsx` começa a enviar a resposta antes do `notFound()` (comportamento documentado do Next). Nenhum dado vai junto, e a página leva `noindex`;
  - **F8, parte c:** se a ação da chamada lançar uma exceção (sessão expirada, acesso removido), a linha mostra a mensagem de conexão. Não vaza nada;
  - **RPCs:** a diferença entre "sem permissão" e "não encontrado" para UUID de outra academia continua no banco (exige um UUID v4 vazado); o app já responde "não encontrado" nos dois casos.

## Revisão de segurança final do app da Sprint 03 (2026-12-18)
- **Método:** um revisor sondou a build de produção (porta própria) e o Supabase local com as contas sintéticas, usando a academia dos testes E2E como segunda academia. Ações chamadas direto com argumentos adulterados, por papel e entre academias; payload RSC de 25 páginas do financeiro; 24 entradas hostis nas buscas; procura de código de servidor no bundle do navegador. Um verificador independente reproduziu cada achado, e um corretor corrigiu com teste que falhava antes.
- **Resultado:** nenhum achado alto ou médio; 3 baixos e 1 informativo, todos corrigidos.
  - **SEC-S3-R1 (baixo):** a memória da chamada era da aba, não do usuário, e sobrevivia ao "Sair" (que navegava sem recarregar). Quem entrasse depois na mesma aba via o aviso de marcação não salva do colega e podia regravar as marcações com a própria conta. Corrigido: "Sair" é uma navegação de documento (POST para `/auth/sign-out`), e a memória guarda o usuário (o aviso filtra por academia e usuário; abrir a chamada com outro usuário descarta o estado e a fila antigos).
  - **SEC-S3-R2 (baixo):** o "Sair" era uma Server Action e esperava na fila do Next atrás de uma gravação travada. Corrigido pelo mesmo Route Handler, fora da fila, e pelo tempo-limite de 20 s da chamada.
  - **SEC-S3-R3 (baixo):** a ação da chamada devolvia ao navegador a mensagem bruta de qualquer erro do banco como código. Agora só sai uma chave conhecida. De passagem, um defeito antigo: `translateDbError` usava `in`, e a mensagem "constructor" devolvia uma função como texto de erro.
  - **SEC-S3-R4 (informativo):** o id da matrícula ia para a ficha do aluno sem uso. Saiu.
- **Firmes nas sondas:**
  - o financeiro nunca recebe o detalhe das presenças: nenhuma contagem, marcação, avulso ou link de chamada nas 25 páginas; no banco, 0 linhas de `attendance` e de auditoria, e o resumo devolve só o percentual; as 8 RPCs de escrita recusam;
  - ações com ids de outra academia, ou com papel sem permissão, são recusadas sem gravar nada;
  - a busca não deixa injetar filtro no PostgREST;
  - nenhum código de servidor no bundle do navegador;
  - revalidação e redirecionamento usam sempre o slug da academia;
  - não há janela entre a conferência de escopo e a RPC (o `academy_id` dos registros é imutável, e as RPCs conferem o papel de novo);
  - depois do logout, o voltar do navegador busca a página de novo com a sessão nova;
  - a memória da chamada não existe no servidor (nada compartilhado entre requisições).

## Segunda revisão de segurança do app da Sprint 03 (2026-12-18)
- **Método:** revisão independente das correções da revisão final, com sondas reais na build de produção e no Supabase local, e um verificador que reproduziu cada achado.
- **Resultado:** 2 médios, 2 baixos e 1 informativo, todos confirmados.
  - **SEC2-01 (médio, corrigido):** o "Sair" falhava aberto. Com o escopo global, o Supabase só apaga a sessão local depois que o /logout dá certo; com erro (5xx, 429, rede fora), a tela ia para o login e o navegador continuava autenticado. Agora a rota encerra a sessão local e apaga os cookies `sb-*` na resposta.
  - **SEC2-02 (médio, corrigido):** com a sessão expirada no meio da chamada, o proxy redirecionava o POST da Server Action e a tela dizia "sem conexão". O proxy deixa a ação passar, e cada ação exige a própria sessão.
  - **SEC2-03 (baixo, corrigido):** se a sessão caísse e outra pessoa entrasse na mesma aba sem recarregar, a fila da chamada podia gravar as marcações da primeira com a identidade da segunda. Agora a gravação leva o usuário que fez a chamada, e o servidor recusa outra conta.
  - **SEC2-04 (baixo, decisão pendente):** o Supabase não revoga um token de acesso já emitido: uma cópia do cookie vale até 1 h depois do "Sair" (o proxy e o banco só conferem a assinatura e a validade). Mitigação aplicada: cookies HttpOnly. Opções em `docs/DECISIONS.md`.
  - **SEC2-05 (informativo, decidido):** o "Sair" encerrava a sessão em todos os aparelhos do usuário (escopo global padrão). O fundador decidiu: só neste aparelho (escopo local, que apaga a sessão local antes de chamar o servidor).
- A parte c do F8 da revisão anterior (sessão expirada mostrava a mensagem de conexão) foi superada pelo SEC2-02.

## Terceira revisão de segurança do app da Sprint 03 (2026-12-18)
- **Método:** sondas reais na build de produção e no Supabase local sobre as correções da segunda revisão (proxy, cookies, "Sair"), com um verificador independente para cada achado.
- **Resultado:** 5 baixos e 4 informativos, todos confirmados.
  - **Corrigidos:** o "Sair" ainda usava o escopo global (SEC3-AUTH-01; agora local, como o fundador decidiu); a resposta do "Sair" não expirava os cookies, porque o `Max-Age=0` se perdia na junção de cookies do Next (02; agora com data no passado); com o servidor de autenticação fora, o "Sair" levava cerca de 50 s (03; agora no máximo 3 s, e o proxy não renova a sessão nessa rota); cookies sem o atributo Secure (04; agora Secure em HTTPS); a troca de senha sem sessão mostrava um erro genérico (05; agora exige a sessão e leva ao login); X-Forwarded-Host com vários valores (06); "Sair" sem rede mostrava a página de erro do navegador (08).
  - **Não corrigido:** cookies do código PKCE de fluxos de e-mail antigos ficam no navegador (07); a correção depende de uma opção experimental do auth-js.
  - **Já conhecido:** um token de acesso copiado continua valendo (e gravando) até vencer, mesmo depois do "Sair" (09 = SEC2-04).

## Controles implementados (Sprint 04 — graduação)
- **Elegibilidade não é aprovação:** o banco calcula (`graduation_eligibility`) e mostra; um registro no histórico só nasce de `confirm_starting_belt` ou `approve_graduation`, chamadas por um aprovador. Nenhum trigger, rotina, importação ou IA grava graduação. Três camadas: as RPCs, o trigger `graduations_approver_guard` (todo INSERT tem aprovador ativo na academia, igual a `auth.uid()` com sessão; vale para seed e SQL direto) e o db-mirror (só essas duas RPCs inserem, só `void_graduation` atualiza, só `refresh_student_rank` escreve a faixa atual).
- **Quem aprova (D-S4-1, D-S4-14):** o dono, ou professor com a marca `graduation.approve`, sempre com ficha de professor ativa com faixa (`approver_profile_required`). Só o dono liga a marca e edita os critérios (D-S4-2). O admin tira a marca só indiretamente (trocando o papel ou removendo o professor). CHECK novo: permissão extra só em vínculo de professor.
- **Ficha de quem aprova só o dono altera (S4-SEC-01):** o histórico copia nome e faixa dessa ficha; o admin não cria nem altera a ficha do dono nem a de um professor com a marca (`approver_profile_owner_only`). Decisão para o fundador confirmar (`docs/DECISIONS.md`).
- **Ninguém gradua a si mesmo:** as três RPCs recusam quando o aluno está ligado ao login de quem aprova (`cannot_graduate_self`). Hoje `students.profile_id` fica vazio até o portal (Sprint 07); a regra já vale para quando for preenchido.
- **Histórico imutável:** `graduations_guard` recusa DELETE e qualquer UPDATE que não seja a anulação única, sem exceção para trigger aninhado ou função privilegiada; FKs `on delete restrict`; apagar a conta de quem aprovou não muda o histórico (cópia do nome e da faixa). Anula só o passo mais recente, o dono qualquer um, o professor com a marca só o que aprovou (D-S4-12), com motivo e auditoria.
- **Financeiro (D-S4-13):** nada das quatro tabelas, da elegibilidade, dos critérios ou das observações; só faixa, grau e trilha atuais pela RPC `student_belts`. Telas da graduação dão 404.
- **Isolamento:** FKs compostas `(academy_id, ...)`, RLS só de SELECT para dono, admin e professor, todas as RPCs com o tenant tirado do próprio registro; as Server Actions conferem cada id contra a academia da URL antes da RPC.
- **Concorrência:** as RPCs de escrita travam a linha do aluno (`for update`) e reconferem depois da trava; índices únicos parciais garantem um passo ativo por aluno, faixa e grau. Provado no E2E com dois clientes em paralelo.
- **LGPD:** observação e justificativa avisam para não registrar dados de saúde e têm limite de tamanho; os textos também ficam no `audit_logs` (o fluxo de exclusão a pedido do titular vai precisar tratar o histórico imutável e essas cópias).
- **Verificação:** pgTAP 16 a 19, 16 sabotagens novas (28 no total), mutações do espelho, E2E por papel, desempenho medido (A12) e revisão de segurança independente (1 achado médio, corrigido).

## Controles da defesa contra a inversão de marcações (19/12/2026)
- **Banco:** `attendance_mark_clock` guarda o último `seq` aplicado de cada aba por aula e aluno, sem acesso pela API; `record_attendance` ignora a marcação mais velha da mesma aba e recusa outra conta com o mesmo `tab_id` (`session_changed`); `attendance_tab_clock` só devolve o relógio da própria conta. pgTAP 20 e sabotagens S29 a S31.
- **Rota própria das marcações** (`POST /app/[slug]/attendance/[sessionId]/marks`): conferência de origem (403 para outro site, `Origin: null` e `Sec-Fetch-Site: cross-site`), só `application/json` (força o preflight), corpo de até 128 KB (413 acima, SEC-AO-02), só as chaves do próprio objeto, a academia e a aula pela URL, a mesma lógica da Server Action (sessão, papel, Zod, aula da academia) e `Cache-Control: no-store`. O proxy deixa passar só esse POST, no caminho exato, sem sessão, para a tela dizer "sessão terminou" em vez de "sem conexão".
- **Revisão de segurança independente:** 3 achados baixos ou informativos (resíduo no `sessionStorage` depois do "Sair", corpo grande lido antes da sessão, mensagem crua do Zod no `seq`), todos corrigidos com teste.

## Controles implementados (Sprint 06b — histórico de alterações)
| Controle | Onde | Teste |
|---|---|---|
| Sem leitura direta do `audit_logs` (grant e policy removidos; RLS ligada sem policy) | migration `20261225000100` | pgTAP 28 (A1–A3, B1–B3), 02; sabotagens S82 e S83 |
| Só o dono lê o histórico (D-S6-4); admin, professor, financeiro, dono de outra academia e anônimo recusados; a Super Admin só lê as linhas sem academia | `audit_feed`, `audit_actors`, `can.seeAudit`, página com 404 | pgTAP 28 (C), db-mirror, mutações A01–A03, E2E `audit.spec.ts` |
| Texto montado no banco por um mapa com negação por padrão; campo sensível nunca mostra conteúdo | `private.audit_field_map` | pgTAP 28 (D), teste estático `audit-map.test.ts`, mutações A05–A08, sabotagens S89–S91, E2E |
| O nome de quem não é da academia (equipe BeltFlow, mesmo depois de sair) aparece como "Equipe BeltFlow" | `private.audit_actor_name` | pgTAP 28 (E3, E4, E14), S99, S104 |
| Filtros só como parâmetros (`EXECUTE ... USING` com texto fixo); cursor, tipo e período conferidos no banco e no servidor | `audit_feed`, `src/features/audit/actions.ts`, `src/lib/audit/domain.ts` | pgTAP 28 (F), unitários `audit-domain.test.ts` |

### Revisão de segurança da Sprint 06b (19/12/2026, revisor independente)
Nenhum achado alto ou médio. Corrigidos: o nome de um ex-integrante da equipe BeltFlow aparecia depois de sair do `platform_admins` (L1) e o de qualquer ator de fora da academia (L2), agora decididos pelo vínculo; valor de enum ou permissão desconhecido saía cru; uma data de fim muito no futuro dava erro bruto do banco (agora `invalid_period`). Conferido e seguro: vazamento de campo (tabela e coluna fora do mapa, só no antes, aluno apagado), assunto de outra academia, papéis, grants das funções privadas, injeção nos filtros e as guardas do app.

## Controles implementados (Sprint 07a — portais do aluno e do responsável)
- Duas portas: `/app` (equipe, `requireAcademy`) e `/portal` (aluno e responsável, `requirePortal`); o portal lê só por RPCs `portal_*` que conferem `private.portal_can_see_student` com o slug da URL; qualquer recusa vira 404.
- Conta do portal lê zero linhas por SELECT direto e não executa RPC da equipe (pgTAP P5). Nenhum menor tem conta; o responsável precisa de vínculo legal conferido presencialmente; ninguém confere o próprio vínculo (nem antes de ligar a conta); quem cria o convite não o aceita; trocar o e-mail desliga a conta; revogar corta na hora.
- Convite com token de 256 bits só em hash, uso único, 7 dias, preso ao e-mail confirmado; página do convite com `no-referrer`.
- Produção: a garantia de "e-mail confirmado" exige confirmação obrigatória no cadastro **e na troca de e-mail** (ver `docs/DEPLOYMENT.md`).

## Controles implementados (Sprint 07b — site e CRM)
- O `anon` executa só `public_site` (lista fechada de campos, sem dado de aluno ou professor); `/a/*` sem cookies, sem `Set-Cookie` e `no-store` (ADR-0011).
- Formulário público: rota do servidor com origem, só POST, 16 KB, Zod estrito, honeypot, tempo mínimo, limite por IP no banco (HMAC, /64 no IPv6), teto por academia com quarentena, deduplicação que não altera o lead existente e resposta idêntica; nunca registra corpo nem IP em log. `submit_public_lead` só pela chave de serviço isolada (ADR-0010).
- Leads e histórico com auditoria mascarada (`private.audit_row_masked`): o `audit_logs` não guarda nome, contato, mensagem nem nota. Anonimização após 180 dias sem atividade (`anonymize_stale_leads`; agendamento com o Supabase de nuvem).
- Logo do site: PNG/JPEG até 1 MB, tipo pelos bytes, sem SVG, regravado sem metadados; bucket público `site-assets` só para leitura dos arquivos (o `anon` não lista), escrita só pela equipe BeltFlow.

## Controles implementados (Sprint 08a — ações e resultados)
- `alerts` e `alert_events` sem SELECT direto: leitura só por `list_alerts`, `alert_counts`, `get_alert` e `alert_history`, com o filtro por papel (`private.alert_kinds_for` = `alertKindsFor`) e, para o professor, só alunos com matrícula **já começada** e aberta numa turma ativa dele. A visão `private.alert_list` não é lida pela API (sem grant).
- **Academia da URL (revisão SEG-B1):** as RPCs de um aviso recebem `p_academy_id`; o aviso de outra academia dá `alert_not_found`, mesmo para quem é da equipe das duas. A academia é conferida antes do `FOR UPDATE` (ninguém trava linha de outra academia).
- Histórico do aviso imutável (UPDATE, DELETE e TRUNCATE recusados), com duas exceções controladas: o `set null` do autor e a limpeza das notas do interessado apagado ou anonimizado (**SEG-M1**: `delete_lead` e `anonymize_stale_leads`; a tela avisa "Não escreva dados de saúde").
- Notas e modelos de mensagem: uma lista só de caracteres recusados nos dois lados (controle, tab, `\r`, U+2028, U+2029 e direção invisível; **SEG-B4**).
- Rodada: `p_force` só do dono e no máximo uma por minuto (**SEG-B3**); a elegibilidade fora do caminho das páginas; `refresh_alerts_nightly` e `purge_old_alerts` só pela chave de serviço (agendamento em `docs/DEPLOYMENT.md`).
- Nenhuma mensagem sai do app (o botão abre o WhatsApp do aparelho); nenhum aviso decide graduação ("pronto para avaliação" é convite à revisão do mestre).
- Resultados: só dono e admin; os números somam a mesma lista de prova (`private.results_rows`).

## Controles implementados (Sprint 08b — campeonatos)
- `competition_entries` e `competition_results` sem grant nenhum (leitura e escrita só pelas RPCs); `championships` com SELECT só das colunas públicas. O catálogo da BeltFlow é escrito só por `platform_admins` e lido por SELECT direto só por **dono, admin e professor** de alguma academia e pela plataforma (`private.is_team_member`, revisão **SEG-B3**: o financeiro não lê). A conta do portal não lê tabela nenhuma (invariante da 07a): vê só pelo `portal_competitions` (aluno adulto ou responsável legal conferido).
- Professor: só mexe nos alunos com matrícula vigente numa turma ativa dele (`private.competition_can_manage`, a regra da 08a). O seletor "Inscrever aluno" vem do banco pela mesma regra (`list_competition_candidates`, **SEG-B4**).
- Link oficial: `https://` com host de domínio, sem `usuário@`, sem espaço, controle, direção invisível, aspas nem `<>`, até 300 caracteres, a mesma regra no CHECK e nas RPCs; o banco e o app nunca buscam o endereço. Evento arquivado: as leituras devolvem o link nulo (**SEG-M1**).
- Texto (revisão **SEG-B2**): nome, cidade e notas do evento, categoria de peso e nota do resultado recusam os de controle, U+2028/2029, toda a categoria Unicode **Cf** (inclusive U+200B, U+FEFF e marcas de idioma) e os dígitos de largura total, a mesma lista nos dois lados (`private.championship_text_unsafe` = `CHAMPIONSHIP_UNSAFE_CHAR_RANGES`). Peso medido: normalização NFKC antes do teste; `kg`, `quilo`, `kilo`, `lb`, `libra` e `pound` depois de um dígito são recusados no app, na RPC e no CHECK.
- Travas: `competition_entry_row` confere a inscrição de novo depois do `for update` (**SEG-B1**); a exclusão de inscrição recusa evento arquivado (**SEG-B5**); com resultado lançado, o evento não é cancelado nem tem o início adiado para depois de hoje, na academia e na plataforma (**SEG-B6**, `championship_has_results`).
- **Resíduo aceito (SEG-B2):** as notas do evento e do resultado são texto livre de até 300 caracteres. A lista de caracteres impede o invisível e o confundível, mas não impede alguém de escrever um peso por extenso ("pesou setenta e seis"), um dado de saúde ou um apelido. A nota do resultado nunca vai ao portal nem aparece com o valor no histórico (`show_value = false`); a do evento é lida só pela equipe (dono, admin e professor; no catálogo, a de todas as academias). Um filtro automático de texto livre não seria confiável e não foi feito; um aviso na tela junto das notas fica para decisão do fundador.

## Controles implementados (Sprint 09a — assinaturas da BeltFlow)
- **Academia suspensa ou encerrada fica somente leitura no banco:** `private.require_writable_academy` (erro `academy_suspended`) roda dentro de `private.require_role` e das outras portas de escrita, nas policies de UPDATE direto e nas do Storage (foto do aluno, logo do certificado). A leitura passa por `private.require_read_role`, sem o guarda. Os cinco pedidos de titular da LGPD (`delete_lead`, `revoke_portal_access`, `revoke_portal_invitation`, `set_contact_opt_out`, `unlink_guardian`) usam uma porta própria e continuam funcionando. O teste de catálogo (pgTAP 40) lê o código das funções `SECURITY DEFINER` sem comentários e falha se alguma gravar (inclusive no schema `private`, por `MERGE` ou `EXECUTE`) sem o guarda antes; as exceções são por assinatura completa, cada uma com o motivo.
- **Cobrança só pela plataforma:** as seis tabelas `platform_*` têm RLS e nenhum grant direto; `TRUNCATE` bloqueado e retirado do `service_role`. Toda escrita exige `platform_admins`; as Server Actions resolvem a academia pelo slug da URL e conferem que a fatura ou o pagamento é dela (**SEG-B1**). Eventos imutáveis; o autor só vai a nulo quando a conta é apagada (**BD-M1**).
- **Dono só da própria academia:** `my_platform_subscription` e `my_platform_invoices` exigem o papel de dono; admin, professor, financeiro, portal e anônimo não leem faturas. A faixa de aviso mostra a cada papel só o que é dele. A plataforma recebe só a **contagem** de alunos ativos, nunca nomes.
- **Sem integração inventada:** teste estático (`tests/unit/billing-no-gateway.test.ts`) contra chave de gateway, host de pagamento e botão "Pagar".
- **Resíduo aceito (SEG-B2):** uma gravação que já passou pelo guarda pode terminar alguns milissegundos depois da suspensão; fechar isso exigiria travar a linha da academia em toda gravação.

## Controles implementados (Sprint 10a — pronto para o piloto)
- **CSP com nonce por requisição** (`src/lib/http/csp.ts`, aplicada em `src/proxy.ts`), conforme a documentação do Next instalada: `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (em desenvolvimento, também `'unsafe-eval'`, que o Next exige); `style-src 'self' 'unsafe-inline'` (CSS não executa script); `img-src 'self' blob: data:` mais a origem do Storage do Supabase; `font-src 'self'`; `connect-src 'self'` (em desenvolvimento, `ws:`/`wss:`); `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `upgrade-insecure-requests` só com Supabase em https. Vale para o app, o portal e o site público `/a/*`; as rotas que devolvem arquivo (PDF, ZIP) não levam a política. O modo de relatório (`CSP_MODE=report-only`) é ignorado na produção da Vercel (**SEG-B5**). O E2E falha em qualquer violação (fixture que escuta `securitypolicyviolation` em todos os specs). O Zod roda sem `eval` no navegador (jitless).
- **Limite de tentativas no banco** (`private.consume_rate_limit`, tabela `private.action_rate_limits` sem grant): gravação da importação 20 por hora e prévia 60 por hora por academia; exportação 3 por hora por academia; "Fale com a BeltFlow" 10 por hora por pessoa; convites (equipe e portal) 30 por hora por academia. Erro `rate_limited` traduzido; na exportação, a tela diz a hora em que dá para tentar de novo.
- **Importar alunos:** só dono e admin (app, layout com 404 antes do streaming e banco); a academia vem do slug da URL, nunca do formulário nem do arquivo. Leitor de CSV próprio, sem biblioteca nova: até 1 MB, 1.000 linhas e 100 colunas, conferidas antes de alinhar as linhas (**SEG-M1**); tipo e tamanho do arquivo conferidos no servidor; o arquivo não é guardado. Entre a prévia e a gravação, as linhas voltam ao servidor e o banco valida tudo de novo: corpo acima de 2 MB recusado (`import_too_large`), tipos JSON estritos, texto normalizado antes de aparar, trava por academia na gravação (`pg_advisory_xact_lock`, **SEG-B1**). Duplicados são pulados, nunca sobrescritos. Só mãe, pai e responsável legal contam como responsável legal; avô/avó e outro entram vinculados sem a marca, e o menor entra inativo (**SEG-B2**). A linha de exemplo do modelo é ignorada (não vira aluno sintético na base real).
- **Exportar os dados:** só o dono (também na academia suspensa); rota `POST` com conferência de origem (`fromThisSite`), `Cache-Control: no-store`, ZIP montado na memória e não guardado. O banco nunca manda fotos, caminhos de Storage, tokens, dados de autenticação, IP/HMAC dos interessados nem outra academia; o app tem uma segunda trava por nome de coluna. Células que começariam com `=`, `+`, `-`, `@`, tab ou CR ganham apóstrofo, e células com `;`, vírgula, tab, aspas ou quebra de linha vão entre aspas (**SEG-M2**). Erros voltam como chave de uma lista fechada (redirecionamento `?erro=` sem JavaScript, JSON com a mensagem quando a página baixa por `fetch`); o tempo esgotado da consulta (57014) vira `export_too_large`. Cada exportação fica registrada (`data_exports`) e aparece no Histórico.
- **Fale com a BeltFlow:** todos os papéis, também na suspensa; a página de origem vem do servidor (cabeçalho do proxy, sem a query), nunca do formulário, e o banco exige caminho que comece com `/` seguido de algo que não seja `/`. Aviso fixo "Não escreva dados de alunos aqui". Só a plataforma lê as mensagens de todas as academias e o e-mail de acesso de quem mandou (para responder fora do app); a pessoa vê só as próprias.
- **Erros com código:** `onRequestError` (`src/instrumentation.ts`) registra no log o `digest`, o método, a rota sem query e o tipo do erro, nunca corpo, cookies, e-mail ou nome; a tela de erro mostra o mesmo código e abre o "Fale com a BeltFlow" com ele já escrito.
- **Aceitos para o piloto:**
  - **SEG-B3:** o limite de corpo das Server Actions (`experimental.serverActions.bodySizeLimit: "3mb"`, `next.config.ts`) é global no Next: vale também para as ações sem login. Mantido porque a confirmação da importação reenvia as linhas normalizadas (até 1.000 alunos); as ações de login e cadastro já têm teto próprio nos esquemas Zod, e o banco recusa o corpo da importação acima de 2 MB. Caminho, se preciso: receber a planilha por um Route Handler com teto por rota e voltar as Server Actions para 1 MB.
  - **SEG-B4:** a janela do limite é fixa (hora cheia): no virar da hora passam até o dobro em poucos minutos, e uma chamada que falha depois do consumo desfaz o incremento (não conta). O impacto é baixo nos volumes do piloto; o caminho é janela deslizante e consumo numa transação própria.
  - **BD-B2:** a exportação faz uma consulta só; uma academia com centenas de milhares de presenças estoura o `statement_timeout`, e a tela diz para falar com a equipe BeltFlow. A academia do piloto fica bem abaixo disso; o caminho é exportar por partes (`docs/OPERATIONS.md`).

## Riscos e pendências de segurança
- **Repositório público (D11):** nunca commitar segredos, dados reais ou e-mails reais. Tornar privado antes do piloto.
- CSP: definida na Sprint 10a (ver "Controles implementados (Sprint 10a)"). Pendente para a produção: confirmar no Supabase de produção a origem do Storage em `img-src` (vem de `NEXT_PUBLIC_SUPABASE_URL`) e conferir o cabeçalho na Vercel no primeiro deploy.
- Limite de tentativas: as ações sensíveis da 10a e os convites têm limite próprio no banco (Sprint 10a); o login e o cadastro continuam com os limites do Supabase Auth.
- SMTP próprio necessário antes do piloto (o SMTP padrão do Supabase tem limite muito baixo).
- Cadastro público de contas está aberto (sem academia não há acesso a nada); avaliar CAPTCHA (Turnstile) antes do lançamento.
- Política de privacidade, termos, base legal LGPD e dados de menores: revisão jurídica pendente. Inclui o texto de ciência do cadastro do aluno, hoje provisório (D-S2-9).
- Exclusão definitiva de aluno a pedido do titular (LGPD): ainda não existe; a interface só arquiva. Precisa de fluxo próprio e auditado antes do piloto com dados reais.
- Backups/PITR exigem plano pago do Supabase (D8).
- Revisão humana de segurança antes do piloto real.
- Um token de acesso já emitido vale até vencer (1 h), mesmo depois do "Sair", e também grava (SEC2-04 e SEC3-AUTH-09): decidir o prazo do token ao criar o Supabase de produção.
- Chamada: sem a defesa no banco contra a inversão de marcações (decisão pendente em `docs/DECISIONS.md`), uma resposta perdida com o servidor processando fora de ordem, ou outra conta conectada na mesma aba sem recarregar, ainda pode deixar uma marcação errada sem aviso. São casos raros; recomendação: a defesa no banco antes do piloto.
- Histórico de alterações: as cópias completas continuam no `audit_logs` (só a tela esconde os campos sensíveis); retenção e redação ainda sem prazo, no fluxo de exclusão.
- Graduação: a exclusão a pedido do titular (LGPD) vai precisar de uma função própria e auditada que apague os textos do histórico imutável (observação, justificativa, motivo) e as cópias no `audit_logs`; desenhar com o material jurídico antes do piloto.
