# Sprint 06b — Histórico de alterações: relatório

**Data:** 19/12/2026. **Branch:** `feature/sprint-06b-audit`, a partir da `feature/sprint-06a-certificates`.
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR.
**Contrato:** `docs/sprints/sprint-06/CONTRACT_06B.md` (seções 2, 3 e 4), a partir do `docs/sprints/SPRINT_06_PLAN.md` (seções 3, 5.9 e 7, C9 e C10) e das decisões D-S6-0 e D-S6-4.

## Objetivo
O dono vê quem mudou o quê na academia, e quando, sem que nenhum dado sensível apareça. Antes, dono e admin liam pela API as linhas inteiras do `audit_logs`, com observações, motivos, justificativas, telefones e e-mails, no antes e no depois.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| C9 | Auditoria legível, paginada, filtrável, sem conteúdo de campo sensível, só para quem pode; SELECT direto no `audit_logs` não devolve nada | ✅ | pgTAP 28 (72 asserções), pgTAP 02 e 17 ajustados, teste estático `tests/unit/audit-map.test.ts`, db-mirror (`can.seeAudit`), sabotagens S82 a S106, mutações A01 a A11, E2E `tests/e2e/audit.spec.ts` |
| C10 | Lista da auditoria em menos de 300 ms com 100 mil linhas | ✅ | `node supabase/tests/perf/audit_feed.mjs`: pior mediana **8,9 ms** (7 cenários) |

## Testes executados (verificação final, 19/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` | lint sem problemas, tipos ok, **1951 testes unitários** em 71 arquivos, build ok |
| `npm run test:db` | **1451 asserções pgTAP** em 29 arquivos (28 é novo: 72; o 02 ganhou 1) |
| `npx supabase db lint --schema public,private --level warning --fail-on error` | nenhum erro |
| `node scripts/db-mirror-mutations.mjs` | **141 mutações**, 0 escaparam (11 novas, A01 a A11) |
| `node scripts/pgtap-sabotage.mjs` | **106 sabotagens**, todas pegas, schema intacto (25 novas, S82 a S106) |
| `node supabase/tests/perf/audit_feed.mjs` | 100 036 linhas; medianas de 0,8 a 8,9 ms (primeira página, pessoa, tipo, página funda, 366 dias, filtros juntos, pessoas do filtro) |
| `npx playwright test`, duas vezes seguidas no mesmo servidor (`next start -p 3100`, `PLAYWRIGHT_BASE_URL`), depois de `db:reset` | **128 passaram e 9 pulados** em cada rodada (137 testes; 16 novos do histórico, 8 rodam em cada projeto) |

## O que foi entregue
- **Banco** (migration `20261225000100_audit_feed.sql`):
  - `audit_logs` sem grant e sem policy para `authenticated` e `anon` (a RLS continua ligada, sem policy);
  - o mapa privado com negação por padrão: `private.audit_entities` (24 tabelas, 6 tipos), `private.audit_field_map` (uma decisão por coluna) e `private.audit_value_labels` (rótulos dos enums, os mesmos do app);
  - `audit_feed` (só o dono; com a academia nula, só a Super Admin e só as linhas sem academia), com 50 por página, cursor `created_at|id`, período padrão de 30 dias e máximo de 366, filtros de pessoa e tipo; consulta de texto fixo com `EXECUTE ... USING`;
  - `audit_actors` (as pessoas do filtro);
  - o índice `(academy_id, actor_id, created_at desc)`.
  - Detalhes em `docs/DATABASE.md`.
- **App:** `can.seeAudit` (só o dono) espelhado no db-mirror; o DAL `src/lib/data/audit.ts`; as regras puras em `src/lib/audit/domain.ts`; a ação "Carregar mais" em `src/features/audit/actions.ts`, que confere de novo os filtros e o cursor.
- **Tela** `/app/[academySlug]/settings/history` (visual atual da branch; o design v2 entra depois):
  - linha do tempo por dia ("Hoje", "Ontem", "Quinta-feira, 17 de dezembro de 2026"), com a hora, quem, a frase, sobre quem e o que mudou (até 3 campos abertos, o resto em "Mais N campos");
  - filtros de período, pessoa e tipo num formulário GET (o filtro fica na URL), com "Limpar filtros" e aviso de filtro inválido;
  - "Carregar mais", com mensagem quando não há mais;
  - estado vazio com frase;
  - no celular, um botão "Filtros: …" abre a folha de baixo com os mesmos campos;
  - link "Ver histórico" nas Configurações, só para o dono.
- **E2E na porta 3100:** o `playwright.config.ts` aceita `PLAYWRIGHT_BASE_URL` (sem ela, a 3000 de sempre). A confirmação de e-mail do `signUpAndConfirm` segue no app testado, e o teste de redirecionamento da fundação aceita a porta da URL base.

## Revisões
- **Segurança** (revisor independente, adversarial): nenhum achado alto ou médio.
  - **Baixos, corrigidos:**
    - o nome de um ex-integrante da equipe BeltFlow aparecia depois de ele sair do `platform_admins` (L1), e o de qualquer ator de fora da academia (L2). Agora quem nunca teve vínculo com a academia aparece sempre como "Equipe BeltFlow" (S104 e pgTAP E14);
    - um valor de enum ou de permissão desconhecido saía cru. Agora sai "valor não reconhecido" (S105);
    - uma data de fim muito no futuro dava erro bruto do banco. Agora dá `invalid_period` (S106).
  - **Conferido e seguro:** tabela e coluna fora do mapa, campo só no antes, aluno apagado, assunto de outra academia, papéis (inclusive dono suspenso), grants das funções privadas, injeção nos filtros e as guardas da página, do DAL e da ação.
- **E2E:** achou e corrigiu a rolagem horizontal do botão de filtros no celular com um resumo longo.

## Decisões para o fundador confirmar
1. **Nomes de pessoas não mostram o antes e o depois.** Nome do aluno, do responsável e do professor aparecem como "Nome: alterado". A linha diz sobre quem é pelo nome **atual** do registro. Nomes de turma, plano e academia mostram o antes e o depois.
2. **"Equipe BeltFlow":** quem mexe numa academia sem ser dela (hoje, só a equipe da plataforma) aparece assim, sem o nome da pessoa. O contrato pedia "o nome do perfil".
3. **Tipos do filtro:** "Configurações e turmas" inclui academia, configurações, turmas, grade, matrículas na turma e modelo do certificado. "Equipe" inclui vínculos, convites e fichas de professor. A faixa atual e os critérios de graduação entram em "Graduações e certificados".
4. **Descrição do plano e referência do pagamento** são texto livre e ficam escondidas ("preenchido"/"alterado").
5. **Mudanças derivadas aparecem como linhas próprias:** por exemplo, aprovar uma graduação também gera "atualizou a faixa atual de um aluno".

## Riscos e pendências
- **LGPD:** as cópias completas continuam no `audit_logs`. Só a leitura mudou, e a retenção continua sem prazo. O fluxo de exclusão a pedido do titular terá de tratar essas cópias (`docs/legal/DATA_INVENTORY.md`, 4.9).
- **Mapa:** toda tabela auditada nova precisa de entradas no mapa numa migration nova. O teste estático falha se faltar, e a negação por padrão protege enquanto isso.
- **Super Admin:** a RPC já lê as linhas sem academia, mas ainda não há tela na plataforma.
- **Mudança de segurança em tabela antiga:** quem lia o `audit_logs` direto (só testes) passou a usar a RPC ou o `postgres`. Nada no app lia.

## Próximos passos
1. O fundador aprova a 06b, confirma as decisões e autoriza o push e o PR.
2. Aplicar o design v2 na tela do histórico quando ele estiver integrado.
