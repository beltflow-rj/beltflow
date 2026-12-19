# Sprint 06a — Contrato entre as frentes de trabalho

Este arquivo existe para que as frentes rodem em paralelo sem pisar umas nas outras. Ele manda sobre o `SPRINT_06_PLAN.md` onde os dois divergem, porque incorpora as respostas do fundador de 19/12/2026 (`docs/DECISIONS.md`):
- D-S6-0: dividir;
- D-S6-2: faixa sempre, grau só se a academia pedir;
- D-S6-3: vários modelos, editados pelo dono;
- D-S6-4: histórico só para o dono.

Branch: `feature/sprint-06a-certificates` (a partir do `develop` com os PRs #7 e #8). Ninguém faz commit fora dos seus arquivos; use só `git add <arquivos>`.

## 1. Regras de negócio
1. **Passos com certificado:**
   - `graduations.kind = 'promotion'` que muda a faixa, inclusive a passagem do infantil para o adulto;
   - `kind = 'track_change'`;
   - um grau (`kind = 'promotion'` com a mesma faixa e grau maior) só se `academies.degree_certificates = true`;
   - o `starting_point` nunca gera certificado;
   - a graduação não pode estar anulada (`voided_at is null`).
   - A regra fica numa única função SQL `private.graduation_certifiable(graduation_id) returns boolean`, comparando com a graduação anterior do mesmo aluno. O TypeScript não repete essa regra: ele lê o que o banco devolve.
2. **Um certificado ativo por graduação** (índice único parcial `where revoked_at is null`).
3. **Snapshot imutável, gravado na emissão.** Corrigir exige cancelar, com motivo, e emitir de novo.
4. **Número:** `AAAA-NNNN`, sequencial por academia e ano da emissão no fuso da academia (`private.today_in`). O contador fica travado com `FOR NO KEY UPDATE` na mesma transação.
5. **Emissão idempotente:** `issue_certificate(graduation, request_id)`. Reenviar com o mesmo `request_id` devolve o id já emitido.
6. **Cancelamento:** uma vez só, com motivo de 3 a 300 caracteres. O professor só cancela os que ele emitiu; o dono cancela qualquer um. A anulação da graduação cancela o certificado na mesma transação, com o motivo `Graduação anulada: <motivo>`.
7. **O PDF é gerado na hora** a partir do snapshot, sem arquivo guardado. A rota é do Node e responde com `Cache-Control: no-store`.

## 2. Permissões (SQL e `src/lib/permissions/roles.ts`, com db-mirror)
| Chave TS | Quem | Usada em |
|---|---|---|
| `seeCertificates` | dono, admin, professor | RLS de `certificates`; DAL; rotas de PDF |
| `issueCertificate` (portão do papel) | dono, professor; o professor só com a marca `graduation.approve` (como o `canApproveGraduation`) | `issue_certificate`, `issue_certificates_for_date` |
| `revokeCertificate` | igual a `issueCertificate`; o professor só os que emitiu | `revoke_certificate` |
| `seeCertificateSettings` | dono, admin | RLS de `certificate_settings`; prévia |
| `editCertificateSettings` | só o dono | `save_certificate_settings`; upload do logo |

- O financeiro não vê certificado (D-S4-13).
- A equipe BeltFlow (Super Admin) só liga e desliga `degree_certificates`, pela RPC `set_degree_certificates`.

## 3. Banco (migration `20261224000100_certificates.sql`; frente BANCO)
- `academies.degree_certificates boolean not null default false`.
- **`certificate_settings`**
  - **Colunas:**
    - `academy_id`, `version int`, chave primária `(academy_id, version)`;
    - `template_key text check in ('classic','modern','minimal')`;
    - `accent_color text check ~ '^#[0-9A-F]{6}$'`;
    - `title text` (3–60);
    - `body text` (10–400). Só aceita os campos `{nome}`, `{faixa}`, `{data}`, `{cidade}` e `{academia}`; qualquer outro `{x}` é recusado;
    - `lineage_line text null` (≤ 120);
    - `extra_signatures jsonb`: array de 0 a 2 objetos `{name 2–60, role 2–40}`;
    - `logo_path text null`;
    - `created_by uuid`, `created_at`.
  - **Versões:** imutável; cada gravação cria a versão seguinte. Toda academia, as que já existem e as novas (trigger no insert de `academies`), nasce com a versão 1 do padrão:
    - modelo `classic`;
    - cor `#1D4ED8`;
    - título `Certificado de Graduação`;
    - texto `Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.`
- **`certificate_counters`** `(academy_id, year, last_number)`: sem grant para `authenticated`.
- **`certificates`**
  - **Colunas:**
    - `id`, `academy_id`, `graduation_id`, com a FK composta `(academy_id, graduation_id)`;
    - `settings_version int`, `render_version int`;
    - `number text`, único por academia;
    - `snapshot jsonb`;
    - `issued_by`, `issued_at`;
    - `request_id uuid`, único `(academy_id, request_id)`;
    - `revoked_by`, `revoked_at`, `revocation_reason`.
  - **Imutável:** não aceita UPDATE nem DELETE, a não ser pela RPC de cancelamento.
- **`snapshot`**: é o tipo `CertificateSnapshot` em `src/lib/certificates/types.ts`, com as chaves em snake_case. O `src/lib/certificates/types.ts` é da frente PDF e entra primeiro.
  - **Aluno e graduação:**
    - `student_name`;
    - `belt_color`, um valor do enum `belt_color`;
    - `degree`;
    - `is_kids_belt` (boolean);
    - `graduated_on` (`YYYY-MM-DD`).
  - **Academia:** `academy_name`, `academy_city` (null quando não há).
  - **Aprovador:** `approver_name`, `approver_belt`, `approver_degree` (null quando não há).
  - **Modelo:** `template_key`, `accent_color`, `title`, `body`, `lineage_line`, `extra_signatures`, `logo_path`.
  - **Emissão:** `number`, `issued_on` (`YYYY-MM-DD`, no fuso da academia).
- **RPCs** (todas `SECURITY DEFINER` com `search_path = ''`, papel literal, chaves de erro em `RAISE EXCEPTION`):
  - `issue_certificate(p_graduation_id uuid, p_request_id uuid, p_render_version int) returns uuid`;
  - `issue_certificates_for_date(p_academy_id uuid, p_date date, p_render_version int) returns int`. Devolve quantos emitiu e pula os que já têm certificado ativo; é idempotente por natureza;
  - `revoke_certificate(p_certificate_id uuid, p_reason text) returns void`;
  - `save_certificate_settings(p_academy_id uuid, p_template_key text, p_accent_color text, p_title text, p_body text, p_lineage_line text, p_extra_signatures jsonb, p_logo_path text) returns int`. Devolve a versão nova;
  - `set_degree_certificates(p_academy_id uuid, p_enabled boolean) returns void`. Só Super Admin;
  - `certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid default null) returns table(graduation_id, student_id, student_name, belt_color, degree, graduated_on, approver_name, certificate_id, certificate_number, revoked, issued_by_name, revoked_by_name)`. Lista as graduações certificáveis do período (com `p_student_id`, só as do aluno, e o período pode passar de 366 dias; aluno de outra academia: `not_found`). O certificado é o ativo quando existe (`revoked = false`); sem ativo, o último cancelado (`revoked = true`); sem nenhum, colunas nulas. `issued_by_name` e `revoked_by_name` vêm do perfil (null quando não há). Período inválido: `invalid_period`. Quem vê: `seeCertificates`. Migration `20261224000200_certificate_candidates_student.sql`;
  - `void_graduation` (existente) passa a cancelar o certificado ativo.
- **Chaves de erro novas** (traduzidas em `src/lib/errors.ts`, frente APP):
  - `certificate_not_eligible`;
  - `certificate_already_issued` (outro `request_id`, com um ativo);
  - `certificate_not_found`;
  - `certificate_already_revoked`;
  - `certificate_revoke_not_own`;
  - `invalid_certificate_input`;
  - `invalid_certificate_settings`.
- **Storage:** bucket privado `academy-assets`, com o caminho `<academy_id>/certificate-logo-<uuid>.png|jpg`, PNG ou JPEG até 1 MB. Políticas iguais às de `student-photos`: o dono escreve, e quem tem `seeCertificateSettings` ou `seeCertificates` lê.
- **Seed:** a Academia Demo com a versão 2 das configurações (modelo `modern`), 2 certificados emitidos (adulto e infantil) e 1 cancelado.
- **Testes:**
  - pgTAP `26_certificates.sql` (isolamento por UUID, matriz, imutabilidade, idempotência, cascata, numeração com concorrência, regra de certificável);
  - sabotagens S45 em diante;
  - mutações C01 em diante;
  - `DATABASE.md`;
  - tipos regenerados em `src/types/database.ts`.

## 4. PDF (frente PDF)
- **`src/lib/certificates/types.ts`:** `CertificateSnapshot`, `TemplateKey = 'classic' | 'modern' | 'minimal'`, `RENDER_VERSION` (número inteiro, começa em 1).
- **`src/lib/certificates/text.ts`:**
  - `fillBody(body, snapshot)`: troca os campos usando o texto de faixa e grau do `src/lib/graduation/domain.ts`, e a data por extenso em pt-BR;
  - `validateBodyFields(body)`: devolve os campos desconhecidos.
- **`src/lib/certificates/render.ts`:** `renderCertificatesPdf(items: { snapshot: CertificateSnapshot; logo: Uint8Array | null; revoked: boolean }[]): Promise<Uint8Array>`.
  - Uma página A4 deitada por item, com as fontes Manrope estáticas embutidas e recortadas.
  - Os bytes são estáveis: datas e ids do PDF fixos, derivados do snapshot.
  - Se faltar um glifo, lança `CertificateGlyphError`.
  - Um item cancelado leva a marca "CANCELADO".
- **`src/lib/certificates/preview.ts`:** `previewSnapshot(settings, academy)` monta um snapshot fictício para a prévia, com "Aluno Exemplo", faixa azul e a data de hoje.
- **Arquivos:**
  - fontes em `brand/fonts/` (Manrope estática Regular, SemiBold e Bold, OFL, com o arquivo de licença);
  - `outputFileTracingIncludes` no `next.config`;
  - `docs/sprints/sprint-06/check-pdf.mjs`;
  - testes unitários de bytes estáveis, texto extraído, glifos ("João", "Conceição", "Müller", "Łukasz") e todas as faixas e graus.
- **Os 3 modelos** seguem as maquetes de `docs/design/certificado/` (frente DESIGN).

## 5. App (frente APP)
- **Permissões e erros:** `roles.ts` e `tests/unit/db-mirror.test.ts` (as RPCs novas no `RPC_PERMISSION` e a RLS das tabelas novas); `src/lib/errors.ts` e o teste dele.
- **`src/lib/certificates/settings-schema.ts`:** Zod das configurações, as mesmas regras do SQL.
- **`src/lib/data/certificates.ts`** (DAL; o tenant vem de `requireAcademy`):
  - `listCertificateCandidates(academy, {from, to})`;
  - `getCertificate(academy, id)`;
  - `listCertificatesForGraduations(academy, graduationIds)`;
  - `getCurrentCertificateSettings(academy)`;
  - `getCertificateLogo(academy, path)`, que devolve os bytes do Storage.
- **`src/features/certificates/actions.ts`** (Server Actions com `useActionState` e Zod):
  - `issueCertificateAction` (`requestId` em campo escondido, como o pagamento);
  - `issueCertificatesForDateAction`;
  - `revokeCertificateAction`;
  - `saveCertificateSettingsAction` (com o upload opcional do logo, conferindo tipo e tamanho);
  - `setDegreeCertificatesAction`, na plataforma.
- **Rotas** (`runtime = 'nodejs'`, `no-store`, papel conferido, 404 para quem não pode ou para outra academia):
  - `GET /app/[academySlug]/certificates/[certificateId]/pdf`;
  - `GET /app/[academySlug]/certificates/print?date=YYYY-MM-DD`: os certificados ativos da data num PDF só;
  - `GET /app/[academySlug]/settings/certificate/preview?version=N`: a versão salva, com dados fictícios.
- **Testes unitários** das actions e das rotas, com o escopo da academia.

## 6. Telas (frente TELAS; visual atual, mobile primeiro, skill `beltflow-brand`)
- **Ficha do aluno, seção "Graduação":** em cada passo certificável:
  - "Emitir certificado" (quem pode);
  - "Baixar certificado" e "Cancelar certificado", com motivo;
  - os cancelados aparecem riscados, com o motivo.
- **`/graduation/certificates`:** filtro por período (padrão: os últimos 90 dias), com as seções:
  - "Sem certificado";
  - "Emitidos";
  - "Emitir todos desta data" e "Baixar para imprimir" por data.
  - Link no início da Graduação.
- **`/settings/certificate`:**
  - **Dono:** escolha do modelo (3 cartões), cor (paleta curta com 6 cores da marca e um campo hex), título, texto com os campos, linhagem, até 2 assinaturas extras e o logo, mais a prévia em PDF.
  - **Admin:** só a prévia.
  - Link nas Configurações.
- **Plataforma (`/platform`):** um interruptor "Certificado também nos graus" por academia.

## 7. Quem é dono de quê
| Frente | Arquivos |
|---|---|
| DESIGN | `docs/design/certificado/**` |
| PDF | `package.json` e `package-lock.json` (só a biblioteca de PDF e o fontkit, se preciso), `brand/fonts/**`, `src/lib/certificates/{types,text,render,preview}.ts` e `src/lib/certificates/templates/**`, `next.config.ts`, `tests/unit/certificates-*.test.ts` (render, text, preview), `docs/sprints/sprint-06/check-pdf.mjs` |
| BANCO | `supabase/**`, `scripts/pgtap-sabotage.mjs`, `scripts/db-mirror-mutations.mjs`, `src/types/database.ts`, `docs/DATABASE.md`. **É a única frente que roda `db:reset` e `test:db`** |
| APP | `src/lib/permissions/roles.ts`, `tests/unit/db-mirror.test.ts`, `src/lib/errors.ts` e o teste dele, `src/lib/certificates/settings-schema.ts`, `src/lib/data/certificates.ts`, `src/features/certificates/**`, as rotas `.../certificates/**/route.ts` e `.../settings/certificate/preview/route.ts`, `tests/unit/certificates-actions*.test.ts` e `tests/unit/certificates-routes*.test.ts` |
| TELAS | `src/components/certificates/**`, `src/app/app/[academySlug]/graduation/certificates/page.tsx`, `src/app/app/[academySlug]/settings/certificate/page.tsx`, as mudanças pontuais na ficha (seção Graduação), na home da Graduação, nas Configurações e na `/platform` |
| COORDENADOR (Claude principal) | integração, `npm run check`, E2E, relatório, CHANGELOG, `DECISIONS.md`, memória |

**Ninguém roda `npm run build`, E2E nem `db:reset`**, a não ser a frente dona; build e E2E ficam com o coordenador. Os testes unitários podem rodar com `npx vitest run <arquivo>`.
