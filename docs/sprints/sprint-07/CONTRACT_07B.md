# Sprint 07b — Site da academia e CRM de interessados: contrato entre as frentes

**A especificação** é `docs/sprints/SPRINT_07_PLAN.md`, aprovada pelo fundador em 19/12/2026 com todas as decisões da seção 11 como recomendadas (D-S7-6: a equipe BeltFlow edita texto e logo do site, o dono publica e despublica; D-S7-7: sem cache compartilhado; D-S7-8: chave de serviço isolada; D-S7-10: 180 dias e anonimização; D-S7-11: CRM para dono e admin; D-S7-12: "Ligar" e "Abrir WhatsApp" só como links; D-S7-13: `/a/<slug>`; D-S7-15: conversão conta quando o aluno passa a ativo; D-S7-16: textos provisórios versionados; D-S7-17: indexável quando publicado). Para a 07b valem:
- as seções 4 (4.1 a 4.4) e 5 ("07b");
- a seção 6 (as linhas da 07b);
- as seções 7 e 8 ("07b");
- a seção 9, com S1 a S10, G1 e G2.

**Branch:** `feature/sprint-07b-site-crm`, criada a partir da `feature/sprint-07a-portals` concluída (ordem dos PRs: 06a → 06b → design v2 → 07a → 07b).
**Visual:** design v2 claro (`docs/design/DESIGN_V2.md`, peças de `src/components/app/**`). O site público tem layout próprio, sem a moldura do app, seguindo a marca (`.claude/skills/beltflow-brand/`).

## Nomes fixados (todas as frentes usam estes)
- **Migrations:** `supabase/migrations/20261227000100_crm_site.sql` (tabelas, RLS, RPCs) e, se precisar, `000200` em diante.
- **Tabelas e colunas:** `leads`, `lead_events`, `academy_sites`, `public_rate_limits`, `classes.show_on_site` (padrão `false`), bucket público `site-assets` (`<academy_id>/logo-<uuid>.png|jpg`).
- **Enums (texto com CHECK nomeado ou enum, a frente do banco decide e registra):**
  - etapa: `new`, `contacted`, `trial_scheduled`, `converted`, `lost`;
  - origem: `site`, `walk_in`, `instagram`, `referral`, `phone`, `other`;
  - motivo da perda: `price`, `schedule`, `distance`, `no_response`, `other`;
  - período: `morning`, `afternoon`, `evening`;
  - evento: `stage_change`, `contact_attempt`, `trial_scheduled`, `site_request`, `note`;
  - canal: `whatsapp`, `phone`, `in_person`, `instagram`, `other`.
- **Gatilho de auditoria mascarada:** `private.audit_row_masked()` (colunas pessoais gravadas como "alterado", sem conteúdo), em `leads` e `lead_events`; `academy_sites` com `private.audit_row()`. Todas as tabelas novas entram em `private.audit_entities` e no mapa de campos (teste estático `tests/unit/audit-map.test.ts`).
- **RPCs:**
  - `public_site(p_slug)` — **única** função executável pelo `anon`; lista fechada de campos; só academia ativa com site publicado;
  - `submit_public_lead(p_slug, p_payload jsonb, p_ip_hash text)` — **só `service_role`**;
  - `create_lead(p_academy_id, ...)`, `update_lead_stage(p_lead_id, p_stage, p_trial_on, p_trial_class_id, p_lost_reason)`, `add_lead_event(p_lead_id, ...)`, `convert_lead_to_student(p_lead_id, ...)`, `delete_lead(p_lead_id)` (dono), `release_spam_lead(p_lead_id)` e `discard_spam_leads(p_academy_id)` (dono), `anonymize_stale_leads(p_now timestamptz default now())` (sem grant para `authenticated`);
  - `set_class_show_on_site(p_class_id, p_show)` (dono e admin), `platform_save_academy_site(p_slug, ...)` (só `platform_admins`; toca só `academy_sites` e o logo daquela academia), `set_site_published(p_academy_id, p_published)` (dono);
  - todo `revoke execute on all functions in schema public from public, anon` numa migration nova é seguido do `grant execute on function public.public_site(text) to anon`, e há pgTAP **positivo** disso.
- **Chaves de erro:** `lead_*`, `site_*`, `rate_limited` (seção 7, item 9), traduzidas em `src/lib/errors.ts`, com teste.
- **Permissões TS (`src/lib/permissions/roles.ts`, espelhadas em SQL com db-mirror e mutações):** `seeLeads`, `manageLeads` (dono e admin), `deleteLead` (dono), `showOnSite` (dono e admin), `publishSite` (dono). `editSite` é da plataforma (`platform_admins`), não da matriz da academia.
- **Rotas:**
  - site público: `/a/[slug]`, `/a/[slug]/privacidade`, `/a/[slug]/obrigado` (confirmação sem repetir o que foi digitado); POST `/a/[slug]/interesse` (route handler Node);
  - CRM: `/app/[academySlug]/leads` (item "Interessados" no grupo Academia) e `/app/[academySlug]/leads/[leadId]`;
  - site na academia: `/app/[academySlug]/settings/site` (prévia, publicar/despublicar, turmas no site);
  - editor da equipe BeltFlow: `/platform/academies/[slug]/site` (conferir a estrutura atual de `/platform`).
- **Arquivos fixos:**
  - `src/lib/public/lead-intake.ts` — **único** arquivo com `SUPABASE_SECRET_KEY`, `server-only`, cliente sem sessão, só `.rpc("submit_public_lead")`; teste estático em `tests/unit/lead-intake-static.test.ts`;
  - `src/lib/public/site.ts` — leitura pública: cliente Supabase **sem cookies** (sempre `anon`), só `.rpc("public_site")`;
  - `src/lib/data/leads.ts` e `src/features/leads/**` — DAL e ações da equipe;
  - segredo do HMAC do IP: `LEAD_IP_HMAC_SECRET` (só servidor; `.env.example` e `DEPLOYMENT.md`).
- **Site sem sessão e sem cache:** `/a/*` fora da renovação de sessão no `proxy.ts` (nenhum `Set-Cookie`), renderização a cada pedido (conferir em `node_modules/next/dist/docs/`), `Cache-Control: no-store`.
- **Textos provisórios versionados:** aviso de privacidade do site e consentimento do formulário em `src/components/site/legal.ts` (versão `2026-12-site-provisorio`).
- **Seed:** site publicado da Academia Demo (textos fictícios), três turmas no site e uma fora; uma segunda academia com site **não** publicado; leads em todas as etapas, um perdido, um convertido, um anonimizado e um em quarentena. Só "(fictício)" e `@beltflow.test`.

## Frentes e donos de arquivos
| Frente | Arquivos | Observações |
|---|---|---|
| **BANCO** | `supabase/**`, `scripts/pgtap-sabotage.mjs`, `scripts/db-mirror-mutations.mjs`, `src/types/database.ts`, `docs/DATABASE.md` | **Única que roda `db:reset`, `test:db` e os scripts do banco.** Commit cedo da migration e dos tipos. pgTAP `31_crm_site.sql` (e seguintes), sabotagens e mutações do grupo `07b`, S10 (10 mil leads, < 300 ms) |
| **APP** | `src/lib/public/**`, `src/lib/data/leads.ts`, `src/lib/data/site.ts` (lado da equipe), `src/features/leads/**`, `src/features/site/**`, `src/app/a/[slug]/interesse/route.ts`, `proxy.ts`, `src/lib/permissions/roles.ts`, `tests/unit/db-mirror.test.ts`, `src/lib/errors.ts`, `tests/unit/{leads,site,lead-intake}*.test.ts`, `.env.example` | Escreve contra os nomes acima antes dos tipos. A rota: honeypot, tempo mínimo de 3 s, origem, só POST, 16 KB, Zod estrito, HMAC do IP (/64 no IPv6), nunca loga corpo nem IP |
| **TELAS-SITE** | `src/app/a/**` (menos a rota do POST), `src/components/site/**` | Mobile primeiro; botão laranja "Agendar aula experimental"; horários por dia (no celular, um dia por vez em pílulas); formulário acessível; rodapé "Feito com BeltFlow" |
| **TELAS-CRM** | `src/app/app/[academySlug]/leads/**`, `src/components/leads/**`, `src/app/app/[academySlug]/settings/site/**`, `src/components/site-settings/**`, o editor em `src/app/platform/**` (só a página do site), o item "Interessados" no menu e o `StatCard` da Visão geral, a marca "aparece no site" na turma | Mudanças pontuais no menu, na Visão geral e na edição da turma |
| **COORDENADOR** | Integração, `npm run check`, E2E (`tests/e2e/{site,leads}*.spec.ts`, por uma frente E2E), revisões, relatório `docs/sprints/SPRINT_07B.md`, documentos do G2, CHANGELOG, DECISIONS (ADRs da chave de serviço e do cache do site), memória e CLAUDE.md | |

**Regras comuns:**
- Ninguém roda build, E2E nem servidor, fora o coordenador (ou a frente E2E que ele chamar). Só o BANCO usa o banco.
- Commits pequenos em inglês, terminando em "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>", só com `git add <seus arquivos>`.
- Não fazer push. Dados sintéticos. Nada de botão inerte. Nenhum segredo em código ou log.
