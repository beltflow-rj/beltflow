# Contrato da Sprint 10a — Pronto para o piloto

Fonte do comportamento: `docs/sprints/SPRINT_10_PLAN.md`, seções 3 a 8. O fundador aprovou o plano com **todas as recomendações** da seção 9 (`docs/DECISIONS.md`, "Sprint 10 — plano aprovado"). Este contrato fixa **nomes, assinaturas e donos de arquivos**. Se algo aqui contradisser o plano, vale o plano; avise o coordenador.

Branch: `feature/sprint-10a-pilot-ready`, a partir do `develop` (`f83c506`) com o plano. Cada frente faz `git add` só dos próprios arquivos, em commits pequenos terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nada de push. **Só a frente BANCO usa o banco local** até o coordenador liberar. Nunca editar migration já commitada. Dados sempre sintéticos.

## 1. Banco (frente BANCO)
Migrations novas a partir de `supabase/migrations/20261231000100_pilot_readiness.sql` (pode separar em `...000200`, `...000300`). Se repetir o `revoke execute on all functions in schema public from public, anon`, devolver `grant execute on function public.public_site(text) to anon`.

### 1.1 Limite de tentativas (genérico, no banco)
- Tabela `private.action_rate_limits` (`bucket` text, `key` uuid, `window_start` timestamptz, `count` int; PK nas três primeiras), sem grant nenhum.
- `private.consume_rate_limit(p_bucket text, p_key uuid, p_max int, p_window interval) returns void`: janela fixa; passa do máximo → `raise exception 'rate_limited'`. Limpeza das janelas velhas dentro da própria função (barata) ou junto da limpeza diária que já existir.
- Baldes e limites: `student_import` por academia, 20 por hora (só a gravação; a prévia não conta, mas tem o seu: `student_import_preview`, 60 por hora); `data_export` por academia, 3 por hora; `support_message` por usuário, 10 por hora; `invitation` por academia, 30 por hora (em `create_invitation` e `create_portal_invitation`, por `create or replace` mantendo a assinatura e todo o resto do corpo).

### 1.2 Importar alunos
- Tabela `public.student_imports` (`id`, `academy_id`, `created_by`, `created_at`, `created_count` int, `inactive_minor_count` int, `skipped_count` int, `error_count` int, `notice_version` text). Imutável. Leitura pelo dono e admin (RLS); escrita só pela função.
- `public.import_students(p_academy_id uuid, p_rows jsonb, p_notice_version text, p_commit boolean) returns table(row_number int, outcome text, error_key text, student_id uuid)`:
  - Papel: `owner` e `admin` (`private.require_role`, que já passa pelo guarda de escrita da 09a: academia suspensa recusa com `academy_suspended`, inclusive a prévia).
  - `p_rows`: array de até **1.000** objetos (`import_too_many_rows`; vazio → `import_empty`) com as chaves `full_name`, `birth_date` (ISO `aaaa-mm-dd`), `email`, `phone`, `enrolled_on` (ISO, opcional), `status` (`active` ou `experimental`, padrão `active`), `belt` (`belt_color`, opcional), `degree` (0 a 10, opcional, como `declared_degree`), `guardian_full_name`, `guardian_email`, `guardian_phone`, `guardian_relationship` (`guardian_relationship`, padrão `legal_guardian`). Chaves desconhecidas são ignoradas. `row_number` começa em 1, na ordem do array.
  - `outcome`: `create` (será/foi criado), `create_inactive_minor` (menor sem responsável: entra **inativo**, D-S10-2), `duplicate` (mesmo nome, sem diferenciar maiúsculas, acentos nem espaços extras, e mesma data de nascimento na academia **ou repetido no próprio arquivo**: pulado, nunca sobrescrito, D-S10-5), `error` com `error_key` (use as chaves que já existem quando couber: `birth_date_in_future`; novas: `import_name_invalid` (vazio ou mais de 120), `import_birth_date_invalid`, `import_email_invalid`, `import_status_invalid`, `import_belt_invalid`, `import_degree_invalid`, `import_guardian_invalid` (dados do responsável pela metade ou parentesco inválido), `import_enrolled_on_invalid`).
  - Menor com responsável: aluno com o `status` da linha, responsável criado e vinculado como responsável legal, como `create_and_link_guardian`. Adulto com colunas de responsável: ignora o responsável (sem erro).
  - `p_commit = false`: **não grava nada** (nem aluno, nem `student_imports`), só devolve a prévia. `p_commit = true`: grava todas as linhas `create`/`create_inactive_minor` numa transação só, devolve o `student_id` de cada uma, grava uma linha em `student_imports` e o evento de cadastro em `student_status_events` ("Importação de planilha"). Matrícula com o contador da academia, como `create_student`. `data_notice_version` = `p_notice_version` (obrigatório: `data_notice_required`).
  - Desempenho: 1.000 linhas em menos de 5 s no local (script `supabase/tests/perf/student_import.mjs`).
- Auditoria (06b): `student_imports` entra no mapa (`private.audit_entities`, kind `students`), para o Histórico mostrar "Fulano importou 120 alunos". Os inserts de aluno seguem como já são auditados hoje.

### 1.3 Exportar dados
- Tabela `public.data_exports` (`id`, `academy_id`, `exported_by`, `exported_at`). Imutável; leitura pelo dono.
- `public.export_academy_data(p_academy_id uuid) returns jsonb`: **só o dono** (papel `owner`, sem o guarda de escrita: funciona na academia suspensa, D-S10-3 e plano seção 4). Consome `data_export` e grava em `data_exports`. Devolve um objeto com um array de linhas por assunto, com nomes de coluna em inglês e estáveis: `students`, `guardians`, `student_guardians`, `classes` (com horários), `attendance`, `graduations` (histórico de faixas e graus), `invoices`, `payments` (Sprint 05), `certificates` (só a lista: número, aluno, data, tipo; sem PDF), `leads` (CRM, sem o IP/HMAC). **Nunca** fotos, caminhos de Storage, tokens, dados de auth, `public_rate_limits`, nem nada de outra academia. Datas em ISO, valores em centavos.
- Desempenho: academia com 500 alunos e 50.000 presenças em menos de 5 s no local (script `supabase/tests/perf/data_export.mjs`).
- Auditoria: `data_exports` no mapa (kind `settings`): "Fulano exportou os dados da academia".

### 1.4 Primeiros passos
- Tabela `public.onboarding_dismissals` (`academy_id`, `user_id`, `dismissed_at`; PK nas duas primeiras). Cada pessoa lê e grava só a própria linha.
- `public.academy_onboarding(p_academy_id uuid) returns table(step text, done boolean, dismissed boolean)` para dono e admin (leitura, sem o guarda): passos `academy_profile` (dados da academia preenchidos: defina pelos campos de configuração que existem e documente), `class_schedule` (uma turma ativa com horário), `first_student`, `team_member` (outra pessoa ativa na equipe), `graduation_rules` (regras de graduação revisadas: defina o sinal que existe, ex. gravação da configuração de graduação, e documente), `first_attendance` (uma aula com chamada salva). `dismissed` é o mesmo em todas as linhas.
- `public.dismiss_onboarding(p_academy_id uuid) returns void`: dono e admin; grava a dispensa da própria pessoa (funciona na suspensa: é preferência pessoal; vai para a lista de exceções do teste de catálogo).

### 1.5 Fale com a BeltFlow
- Tabela `public.support_messages` (`id`, `academy_id`, `author_id`, `kind` (`suggestion`, `problem`, `question`), `body` (1 a 2.000, aparado), `page_path` (até 200, começa com `/`, sem query), `status` (`new`, `seen`, `resolved`), `created_at`, `status_changed_at`, `status_changed_by`).
- `public.send_support_message(p_academy_id uuid, p_kind text, p_body text, p_page_path text) returns uuid`: qualquer membro ativo da academia (todos os papéis), **também na academia suspensa** (exceção do catálogo, com o motivo); consome `support_message`. Erros: `support_message_invalid`.
- `public.my_support_messages(p_academy_id uuid) returns table(id, kind, body, page_path, status, created_at)`: só as do próprio autor naquela academia.
- `public.platform_support_messages(p_status text default null) returns table(id, academy_id, academy_name, academy_slug, author_name, kind, body, page_path, status, created_at, status_changed_at)`: só a plataforma.
- `public.set_support_message_status(p_id uuid, p_status text) returns void`: só a plataforma.

### 1.6 Regras gerais
- RLS ligada e grants explícitos em toda tabela nova; nenhum INSERT/UPDATE/DELETE direto para `authenticated`. Grant de execute só nas funções públicas acima. Entrada no `docs/DATABASE.md` (seção 10a).
- Espelho de papéis: `can.importStudents` (owner, admin), `can.exportAcademyData` (owner), `can.sendSupportMessage` (todos), `can.seeOnboarding` (owner, admin) com os testes de `tests/unit/db-mirror.test.ts` e `scripts/db-mirror-mutations.mjs` em dia (a frente APP escreve o lado TS; a frente BANCO roda o espelho e avisa o coordenador se o teste pedir ajuste).
- Seed sintético: uma academia nova **"Academia Começo"** (`slug` `academia-comeco`, situação `trial`) com o dono `nova.dono@beltflow.test` (senha do seed) e **nenhum** passo feito; duas mensagens de exemplo na Academia Demo (uma `new`, uma `resolved`); a Demo com todos os passos feitos.
- **Testes:** pgTAP `42_student_import.sql`, `43_data_export.sql`, `44_pilot_support.sql` (primeiros passos, mensagens, limites, convite com limite), com testes negativos entre academias e por papel, e a atualização do teste de catálogo da 09a (`40_academy_write_guard.sql` ou um arquivo novo) com as exceções novas e o motivo. Sabotagens grupo `10a` em `scripts/pgtap-sabotage.mjs`; mutações novas em `scripts/db-mirror-mutations.mjs`.
- Ao fim: regenerar `src/types/database.ts`; `docs/DATABASE.md`.

## 2. App (frente APP)
| Arquivo | Conteúdo |
|---|---|
| `src/lib/permissions/roles.ts` | `can.importStudents`, `can.exportAcademyData`, `can.sendSupportMessage`, `can.seeOnboarding` + teste espelhado |
| `src/lib/import/csv.ts` | Leitor de CSV próprio (RFC 4180, aspas, quebras dentro de aspas), detecta `;` ou `,`, tira o BOM, até 1 MB e 1.000 linhas de dados (`import_too_many_rows`), sem biblioteca nova |
| `src/lib/import/students.ts` | Campos do modelo (rótulos em português: "Nome completo", "Data de nascimento", "E-mail", "Telefone", "Data de matrícula", "Situação", "Faixa", "Grau", "Nome do responsável", "E-mail do responsável", "Telefone do responsável", "Parentesco"); ligação automática de colunas por nome (sem acento e sem maiúsculas) e ligação manual; normalização: datas `dd/mm/aaaa` e `aaaa-mm-dd`, faixa em português ("Branca", "Azul", "Cinza e branca"…) para `belt_color`, situação ("Ativo", "Experimental"), parentesco ("Mãe", "Pai", "Responsável legal", "Avô/Avó", "Outro"); o modelo CSV (`;`, UTF-8 com BOM, uma linha de exemplo sintética) |
| `src/lib/data/student-import.ts` | `previewStudentImport(academyId, rows, noticeVersion)` e `commitStudentImport(...)` chamando `import_students`; Zod no retorno |
| `src/features/students/import-actions.ts` e `import-schemas.ts` | Server Actions: ler o arquivo (tipo e tamanho no servidor), ligar colunas, prévia, confirmar. A academia vem de `requireAcademy(slug)`; **nunca** do formulário. O arquivo não é guardado; entre a prévia e a confirmação, as linhas normalizadas voltam ao servidor e são validadas de novo pelo banco |
| `src/lib/export/csv.ts` | Escritor CSV (`;`, UTF-8 com BOM, CRLF); células que começam com `=`, `+`, `-`, `@`, tab ou CR ganham `'` na frente (injeção de fórmula) |
| `src/lib/export/zip.ts` | Gerador de ZIP próprio (método STORE, CRC32), sem biblioteca nova, com teste que confere a estrutura |
| `src/lib/export/academy.ts` | Do jsonb de `export_academy_data` para os CSVs (cabeçalhos em português) e o `LEIAME.txt` (o que é cada arquivo, data da exportação, academia) |
| `src/app/app/[academySlug]/settings/export/download/route.ts` | `POST` só: confere a origem (mesmo site), `requireAcademy` + `can.exportAcademyData`, chama a função, devolve `application/zip` com `Content-Disposition` (`beltflow-<slug>-<aaaa-mm-dd>.zip`) e `Cache-Control: no-store`. Erros viram redirecionamento para a página de exportação com a mensagem (`?erro=<chave>`), nunca o erro bruto |
| `src/lib/data/onboarding.ts` e `src/features/onboarding/actions.ts` | `academyOnboarding(academyId)`, `dismissOnboarding` (ação) |
| `src/lib/data/support.ts` e `src/features/support/{actions,schemas}.ts` | `sendSupportMessage` (o `page_path` vem do cabeçalho `x-beltflow-pathname` no servidor, sem query), `mySupportMessages`, `platformSupportMessages`, `setSupportMessageStatus` |
| `src/lib/errors.ts` | Todas as chaves novas em português (inclusive `rate_limited` com texto genérico: "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.") |
| `src/proxy.ts` e `next.config.ts` | **CSP com `nonce`** por requisição, seguindo `node_modules/next/dist/docs/` (Content Security Policy). `script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, `img-src` e `connect-src` com o que o app usa de verdade (Supabase local pela variável de ambiente). Em desenvolvimento, o que o Next exigir (documente). O site público `/a/*` e o portal também recebem a política |
| `src/instrumentation.ts` | `onRequestError` (conferir na documentação instalada): registra no log do servidor `digest`, método, caminho da rota (sem query) e o tipo do erro; nunca o corpo, cookies, e-mail ou nome |
| `tests/unit/*` | CSV (aspas, `;`, BOM, limites), normalização (datas, faixas, parentesco), ligação de colunas, escritor CSV (injeção de fórmula), ZIP (estrutura e CRC), montagem da exportação (nenhuma coluna proibida: foto, token, IP), ações sem `academy_id` do cliente, permissões, `onRequestError` sem dados pessoais, e um teste estático de que nenhuma dependência nova de CSV ou ZIP entrou no `package.json` |

## 3. Telas (frente TELAS)
| Arquivo | Conteúdo |
|---|---|
| `src/app/app/[academySlug]/students/import/**` | Três etapas na mesma página: (1) baixar o modelo + enviar o arquivo + confirmar a ciência dos dados (a mesma frase e versão do cadastro), (2) ligar colunas quando não forem reconhecidas, (3) prévia com contagem ("118 serão criados, 2 menores entram como inativos, 3 já existem, 4 com erro"), tabela por linha com o motivo em português, e o botão laranja "Importar 120 alunos". Resultado com link para a lista de alunos e o botão "Baixar o resultado" (CSV). Só dono e admin; a entrada é um botão secundário "Importar planilha" na lista de alunos |
| `src/app/app/[academySlug]/settings/export/**` | Só dono: o que vem e o que não vem no arquivo, a última exportação (data e quem fez) e o botão laranja "Baixar os dados" (formulário `POST` para a rota). Aparece também na academia suspensa |
| Início da academia | Cartão "Primeiros passos" (dono e admin): os 6 passos com link, marcados pelo dado real, contador "3 de 6", "Não mostrar mais"; some quando todos estiverem feitos ou dispensado |
| Fale com a BeltFlow | Item no menu do app (todos os papéis) que abre uma folha: tipo (pílulas), texto com contador, aviso "Não escreva dados de alunos aqui", enviar; abaixo, "Suas mensagens" com a situação. Funciona na academia suspensa |
| `src/app/platform/messages/**` | Lista com filtro por situação, academia, autor, tipo, página de origem e data; mudar para "Vista" ou "Resolvida". Item "Mensagens" no menu da plataforma com o número de novas |
| Telas de erro | `error.tsx` do app (e as outras que existirem) mostram "Código do erro: <digest>" em texto pequeno e selecionável quando houver `digest`, e sugerem mandar o código pelo "Fale com a BeltFlow" quando a pessoa estiver na academia |
| `tests/e2e/pilot.spec.ts`, `pilot-mobile.spec.ts`, `pilot-helpers.ts` | Importar um CSV sintético (com erro, duplicado, menor sem responsável), conferir a prévia, confirmar, ver os alunos; reimportar e ver tudo duplicado; professor sem acesso; exportar e abrir o ZIP no teste (conferir os nomes dos arquivos e que um aluno de outra academia não aparece); primeiros passos com `nova.dono@` marcando ao criar uma turma; mensagem enviada aparece na plataforma; academia suspensa exporta e manda mensagem, mas não importa; desktop e 375 px |
| CSP no E2E | Um fixture (em `tests/e2e/helpers.ts` ou novo) que escuta `securitypolicyviolation` e falha o teste quando houver violação, ligado em todos os specs |

Visual v2 e a skill `beltflow-brand`: no máximo uma ação laranja por tela, pílulas, alvos de 44 px, nada de botão inerte, sem rolagem lateral em 375 px. Textos em português do Brasil, sem travessão como pontuação.

## 4. Coordenador
- `scripts/backup-local.mjs` e `scripts/restore-local.mjs` (cópia com `pg_dump` pelo container `supabase_db_beltflow`, restauração e conferência das contagens), `docs/OPERATIONS.md` (backup, restauração, logs, como achar um erro pelo código) e `docs/PILOT_TRAINING.md`.
- Verificação: integração, `npm run check`, `test:db`, sabotagens, mutações, `db lint`, perf, E2E duas vezes no mesmo servidor.
- Revisões (segurança com foco em importação, exportação, CSP e isolamento; banco adversarial; UX com capturas em `docs/sprints/sprint-10/captures-10a/`) e a rodada de correções.
- Fechamento: relatório `docs/sprints/SPRINT_10A.md` e os documentos (DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, DATA_INVENTORY, DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY, `CLAUDE.md`).
