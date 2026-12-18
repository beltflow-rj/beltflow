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
| Erros do banco traduzidos; nunca exibidos brutos | `src/lib/errors.ts` | revisão |
| Senha ≥ 10 com letras e números; confirmação de e-mail; troca de senha exige sessão recente | Zod + `config.jsonc` | unit |
| Cabeçalhos: X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS; `poweredByHeader` off | `next.config.ts` | revisão |
| Página de convite com `referrer: no-referrer` | `src/app/invite/[token]` | revisão |
| CSRF em Server Actions | verificação de origem nativa do Next.js | — |
| Nenhuma chave secreta usada pela aplicação | `.env.example` | revisão |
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
- `audit_logs` guarda cópias completas das linhas, com dados pessoais (leitura só por dono e admin). A redação e a retenção entram no fluxo de exclusão.
- O termo buscado (nome do aluno) vai na URL (`?q=`) e pode ficar no histórico do navegador e nos logs de hospedagem. A retenção de logs será definida no deploy.
- `create_guardian` continua aberto ao professor, como no plano. Sem vínculo, o cadastro fica solto; o fundador decide se fecha.

## Controles implementados (Sprint 03)
| Controle | Onde | Evidência |
|---|---|---|
| RLS e grants explícitos nas 5 tabelas novas: só leitura para `authenticated` e nenhuma escrita direta (INSERT, UPDATE, DELETE), nem para o dono | migration `20261220000100_classes_attendance.sql` | `12_classes_isolation.sql` (sabotagem: dar escrita em `attendance` é pego) |
| Isolamento entre academias em turmas, grade, matrículas, aulas e presenças, por UUID conhecido, na leitura e nas 10 RPCs | policies + RPCs | `12_classes_isolation.sql` (sabotagem: `classes_select using (true)` falha em 2 arquivos) |
| Vínculo impossível entre academias, mesmo por SQL direto: turma e professor, grade e turma, matrícula e aluno ou turma, aula e turma, horário ou professor, presença e aula ou aluno | FKs compostas `(academy_id, ...)` | `15_classes_constraints.sql` (10 violações, cada uma pelo nome da restrição) |
| Matriz de papéis: dono e admin gerenciam turmas e grade; dono, admin e professor matriculam e fazem a chamada; o financeiro só consulta | `require_role` nas RPCs + `can.*` | `13_classes_roles.sql` (10 RPCs × 4 papéis), unit `classes-permissions` e `db-mirror` |
| O financeiro não lê o detalhe das presenças (D-S3-10): não lê `attendance` e só pede o resumo dos últimos 30 dias até hoje | policy `attendance_select` + `student_attendance_summary` | `13_classes_roles.sql` (sabotagem: abrir a policy é pego) |
| Janela de 48 h do professor depois do fim da aula; dono e admin sem janela | `private.session_window_open` (fora do alcance do `authenticated`), espelhada em `canEditSession` | `14_attendance_rules.sql` (no limite exato vale; 1 segundo depois, não), unit `classes-permissions` |
| Um registro por aluno e aula; uma aula por turma e início, e por horário da grade e data local, inclusive com gravações simultâneas | chave primária, unicidades, `FOR UPDATE` e `on conflict` | `14` e `15`, mais um teste com duas conexões reais |
| Sem chamada em aula cancelada ou futura; aula só de 2000-01-01 até hoje; hora 24:00 recusada | RPCs + CHECK `class_schedules_starts_before_midnight` | `14_attendance_rules.sql` |
| O banco decide quem é avulso, e o avulso só pode estar presente; o cliente não envia `drop_in` | `record_attendance` + CHECK `attendance_drop_in_present` | `14` e `15` |
| JSON das RPCs estrito: chave a mais, tipo errado ou aluno repetido são recusados | `save_class`, `record_attendance` | `14_attendance_rules.sql`, `db-mirror` |
| Auditoria de todas as escritas, inclusive a correção depois de fechar a chamada (quem, quando, o antes e o depois) | triggers `audit_row` nas 5 tabelas | `15_classes_constraints.sql` |
| "Hoje", datas e horas no fuso da academia | `private.today_in` e `private.academy_timezone` | `14_attendance_rules.sql` (São Paulo e Manaus) |

## Revisão adversarial do banco da Sprint 03 (2026-12-18)
- **Método:** um revisor tentou quebrar a migration com sondas reais no banco local, em transações descartadas, com cada papel e entre academias. Cada achado foi confirmado de novo antes da correção, e cada correção ganhou um teste pgTAP que falhava antes dela.
- **Resultado:** 1 achado médio e 5 baixos ou informativos. Nenhum acesso entre academias, nenhuma escalada de papel.
  - **Médio:** pelo resumo de frequência, o financeiro remontava a chamada dia a dia (janelas de um dia, ou a diferença entre janelas que deslizam). Corrigido: ele só pede os últimos 30 dias até hoje.
  - **Baixos e informativos:** trocar o fuso criava uma segunda aula para o mesmo horário; a hora 24:00 era aceita; datas infinitas ou absurdas eram aceitas; a falta errada de um aluno que saiu ficava presa na frequência; um avulso com falta era possível por SQL direto.
- **Firmes nos testes do revisor:** grants (nenhuma função executável por `anon` ou `PUBLIC`), isolamento com ids misturados entre academias, janela de 48 h em todas as RPCs da chamada, corrida real de duas conexões no `open_session`, `search_path` vazio em todas as funções e auditoria.

**Risco aceito:** quem consulta o percentual de 30 dias todo dia percebe as variações ao longo do tempo. Isso é inerente a mostrar um percentual.

## Riscos e pendências de segurança
- **Repositório público (D11):** nunca commitar segredos, dados reais ou e-mails reais. Tornar privado antes do piloto.
- CSP (Content-Security-Policy) ainda não definida — fazer antes do piloto.
- Rate limiting próprio para ações (convites) não implementado; Auth usa os limites do Supabase.
- SMTP próprio necessário antes do piloto (o SMTP padrão do Supabase tem limite muito baixo).
- Cadastro público de contas está aberto (sem academia não há acesso a nada); avaliar CAPTCHA (Turnstile) antes do lançamento.
- Política de privacidade, termos, base legal LGPD e dados de menores: revisão jurídica pendente. Inclui o texto de ciência do cadastro do aluno, hoje provisório (D-S2-9).
- Exclusão definitiva de aluno a pedido do titular (LGPD): ainda não existe; a interface só arquiva. Precisa de fluxo próprio e auditado antes do piloto com dados reais.
- Backups/PITR exigem plano pago do Supabase (D8).
- Revisão humana de segurança antes do piloto real.
