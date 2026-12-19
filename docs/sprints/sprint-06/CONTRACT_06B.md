# Sprint 06b — Histórico de alterações: contrato entre as frentes

**Base:**
- Este contrato vem do `docs/sprints/SPRINT_06_PLAN.md` (seções 3, 5.9 e 7), com as decisões do fundador de 19/12/2026: D-S6-0 (06b separada) e D-S6-4 (só o dono vê, com a leitura passando a ser só pela tela).
- **Branch:** `feature/sprint-06b-audit`, a partir da `feature/sprint-06a-certificates`, que já tem as tabelas de certificado a mapear.
- **A tela** usa os componentes do design v2 (`PageHeader` e afins) se a `feature/design-v2` já estiver integrada quando a frente TELAS começar; senão, usa o visual atual, e o v2 entra depois.

## 1. Regras
1. **Só o dono** vê o "Histórico de alterações" da academia. Admin, professor e financeiro recebem 404. A Super Admin vê só as linhas sem academia, como hoje.
2. **Sem leitura direta:** a migration revoga o `SELECT` direto do `authenticated` no `audit_logs` e remove a policy `audit_logs_select`. Um SELECT direto do dono ou do admin passa a devolver nada, ou `permission denied`; o pgTAP prova os dois.
3. **A leitura passa só pela RPC** `audit_feed(p_academy_id, p_from, p_to, p_actor_id, p_kind, p_cursor)`, com 50 por página, ordem `created_at desc, id desc` e cursor opaco (`created_at|id`).
4. **Período:** o padrão é os últimos 30 dias, com no máximo 366 dias. Os tipos (`p_kind`) são:
   - `payments`: planos, assinaturas, mensalidades e pagamentos;
   - `graduation`: graduações, faixa atual, critérios e certificados;
   - `attendance`: aulas e presenças;
   - `students`: alunos, responsáveis e vínculos;
   - `team`: vínculos, convites e professores;
   - `settings`: academia, configurações, turmas, grade, matrículas e modelo do certificado.
5. **Texto legível montado no banco:**
   - **quando;**
   - **quem:** o nome do perfil; "Sistema" quando não há ator; "Conta removida" quando o perfil sumiu;
   - **ação e entidade traduzidas:** por exemplo, "registrou um pagamento", "aprovou uma graduação", "cancelou um certificado";
   - **resumo do que mudou:** a lista dos campos alterados com o rótulo em pt-BR e, só para os campos liberados, o antes e o depois.
6. **Mapa com negação por padrão:** a tabela `private.audit_field_map (entity, column_name, label, show_value boolean)`, ou uma função, define o que aparece.
   - Uma tabela ou coluna fora do mapa aparece só como "alterado", sem conteúdo.
   - Campos sensíveis **nunca** mostram conteúdo: observações, notas, justificativas, motivos, telefones, e-mails, endereços, documentos, `snapshot`, `criteria_snapshot`, hash de token e dados de saúde.
   - Um **teste estático** (unitário, no estilo do db-mirror) falha se uma tabela com o trigger `audit_row` não tiver entrada no mapa.
7. **Índice novo:** `(academy_id, actor_id, created_at desc)`. A meta é **menos de 300 ms** com 100 mil linhas da academia, medida no banco local por um script em `supabase/tests/perf/`.

## 2. Banco (migration `20261225000100_audit_feed.sql`; frente BANCO)
- **Grants e policy:** revogar o `SELECT` e remover a policy. A Super Admin passa a ler as linhas sem academia por uma RPC própria, `platform_audit_feed`, ou pela mesma `audit_feed` com `p_academy_id null` e checagem de Super Admin.
- **Mapa e funções:** o mapa, as funções de tradução e a `audit_feed` ficam `SECURITY DEFINER` com `search_path = ''` e o papel `owner` literal.
- **Índice:** o `(academy_id, actor_id, created_at desc)`.
- **pgTAP `28_audit_feed.sql`:**
  - isolamento;
  - só o dono;
  - SELECT direto recusado;
  - nada sensível no texto (testar com uma observação, um motivo e um telefone conhecidos);
  - paginação estável;
  - filtros;
  - "Sistema" e "Conta removida".
- **Testes antigos:** os que leem `audit_logs` direto como dono ou admin passam a usar a RPC ou o `postgres`.
- **Verificação:** sabotagens S82 em diante, mutações e o script de desempenho.
- **Seed:** o volume normal. O teste de desempenho gera as 100 mil linhas numa academia sintética, só no script.

## 3. App (frente APP)
- **Permissão:** `can.seeAudit` (só o dono), em `roles.ts`, com o db-mirror.
- **DAL:** `src/lib/data/audit.ts`, com `listAuditFeed(ctx, filters, cursor)`.
- **Teste estático do mapa:** `tests/unit/audit-map.test.ts`, que lê as migrations e acha toda tabela com o trigger `audit_row`.

## 4. Telas (frente TELAS)
- **`/app/[academySlug]/settings/history`,** ou `/history`, como item do grupo de configurações, só para o dono:
  - linha do tempo agrupada por dia;
  - filtros de período, pessoa e tipo;
  - "Carregar mais";
  - estado vazio com frase.
  - **No celular:** filtros numa folha e linhas compactas.
- **E2E:**
  - o dono vê e filtra;
  - o admin recebe 404;
  - uma observação sensível não aparece no texto;
  - "Carregar mais" funciona.

## 5. Donos dos arquivos
| Frente | Arquivos |
|---|---|
| BANCO | `supabase/**`, os scripts de sabotagem e mutação, `src/types/database.ts`, `docs/DATABASE.md`. É a única que roda `db:reset` e `test:db` |
| APP | `roles.ts`, `db-mirror.test.ts`, `src/lib/data/audit.ts`, `tests/unit/audit-*.test.ts`, `src/lib/errors.ts` |
| TELAS | `src/app/app/[academySlug]/settings/history/**`, `src/components/audit/**`, o link nas Configurações, `tests/e2e/audit*.spec.ts` |
| COORDENADOR | integração, verificação, relatório `docs/sprints/SPRINT_06B.md`, CHANGELOG, DECISIONS, memória |
