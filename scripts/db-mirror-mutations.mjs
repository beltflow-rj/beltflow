/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Teste de mutação do tests/unit/db-mirror.test.ts (e, desde a 06b, do audit-map.test.ts): prova que o espelho SQL ↔ TypeScript pega
// divergências. Cada mutação muda UM trecho da migration ou do TypeScript, como alguém faria por
// engano, roda só o db-mirror e confere que ele falha. Uma mutação que passa ("ESCAPOU") é um
// buraco no teste; um trecho que não existe mais ("SUMIU") pede a atualização desta lista.
//
// Roda numa cópia temporária (src, migrations, o teste e a configuração do Vitest, com um link
// para o node_modules): os arquivos do repositório nunca são alterados, e dá para rodar com outro
// trabalho em andamento. Não usa banco. Uso: node scripts/db-mirror-mutations.mjs [--shard=1/6]
// As migrations medidas ficam na lista MIGRATIONS (uma por sprint); cada mutação diz o arquivo.
// Saída 1 se alguma mutação escapar ou sumir.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Migrations medidas, uma por sprint (a mais nova no fim). Cada mutação diz em qual mexe.
const MIGRATIONS = [
  "supabase/migrations/20261220000100_classes_attendance.sql",
  "supabase/migrations/20261221000100_graduation.sql",
  "supabase/migrations/20261221000200_graduation_performance.sql",
  "supabase/migrations/20261221000300_graduation_history_order.sql",
  "supabase/migrations/20261221000400_graduation_explicit_types.sql",
  "supabase/migrations/20261222000100_attendance_ordering.sql",
  "supabase/migrations/20261223000100_finance.sql",
  "supabase/migrations/20261223000200_finance_review_fixes.sql",
  "supabase/migrations/20261223000300_academy_attendance_rate.sql",
  "supabase/migrations/20261223000400_payment_request_id.sql",
  "supabase/migrations/20261224000100_certificates.sql",
  "supabase/migrations/20261224000200_certificate_candidates_student.sql",
  "supabase/migrations/20261224000300_certificates_review_fixes.sql",
  "supabase/migrations/20261225000100_audit_feed.sql",
  "supabase/migrations/20261226000100_portal.sql",
  "supabase/migrations/20261226000200_portal_today_pending.sql",
  "supabase/migrations/20261226000300_portal_review_fixes.sql",
  "supabase/migrations/20261227000100_crm_site.sql",
  "supabase/migrations/20261227000300_lead_outcome_list.sql",
  "supabase/migrations/20261227000400_crm_site_review_fixes.sql",
  "supabase/migrations/20261227000500_crm_conversion_guardian.sql",
  "supabase/migrations/20261228000100_actions.sql",
  "supabase/migrations/20261228000200_results.sql",
  "supabase/migrations/20261228000400_actions_review_fixes.sql",
  "supabase/migrations/20261229000100_championships.sql",
  "supabase/migrations/20261229000200_results_rows_student.sql",
  "supabase/migrations/20261229000300_championships_review_fixes.sql",
  "supabase/migrations/20261230000100_platform_billing.sql",
  "supabase/migrations/20261230000200_academy_write_guard.sql",
  "supabase/migrations/20261230000300_billing_review_fixes.sql",
  "supabase/migrations/20261231000100_pilot_readiness.sql",
  "supabase/migrations/20261231000200_pilot_review_fixes.sql",
  "supabase/migrations/20261231000300_enrollment_backdate.sql",
  "supabase/migrations/20261231000400_enrollment_backdate_review.sql",
  "supabase/migrations/20270101000400_enrollment_dates.sql",
  "supabase/migrations/20270101000500_attendance_truth.sql",
  "supabase/migrations/20270101000700_invoice_due_dates.sql",
  "supabase/migrations/20270101000800_access_and_invites.sql",
  "supabase/migrations/20270101000910_privacy.sql",
  "supabase/migrations/20270101000920_graduation_rules.sql",
  "supabase/migrations/20270101001100_import_classes_plans.sql",
  "supabase/migrations/20270101001300_photo_removal_and_approver_name.sql",
  "supabase/migrations/20270101001400_erase_academy.sql",
  "supabase/migrations/20270101001600_archived_student_photo.sql",
  "supabase/migrations/20270101001700_reported_baselines.sql",
  "supabase/migrations/20270101001800_rehearsal_fixes.sql",
  "supabase/migrations/20270101001900_announcements.sql",
  "supabase/migrations/20270101002100_portal_invitation_validity.sql",
  "supabase/migrations/20270101002200_no_class_days.sql",
  "supabase/migrations/20270101002300_absence_rules.sql",
  "supabase/migrations/20270101002400_days_reads.sql",
  "supabase/migrations/20270101002600_payment_recorders.sql",
  "supabase/migrations/20270101003100_invoice_extras.sql",
];
// SQL04P recria funções da SQL04 (vale a definição mais nova): mute a versão em vigor.
// SQL04H recria refresh_student_rank e void_graduation (desempate do histórico).
// SQL04T recria step_criteria, approve_graduation e confirm_starting_belt (tipos explícitos).
// SQLAO recria record_attendance (defesa contra a inversão de marcações): S19, S21, S29 e S35.
// SQL05 cria o financeiro; SQL05R recria as RPCs de escrita (revisão do banco); SQL05A é a frequência
// média da academia; SQL05P recria record_payment com o id do envio (idempotência).
// SQL06 cria os certificados e recria void_graduation (com a cascata): G16, G18, G22, G29 e G35
// passam a mutar a versão em vigor, nela. SQL06S recria certificate_candidates (por aluno).
// SQL06R (revisão do banco da 06a) recria o núcleo da emissão, issue_certificate, o lote,
// revoke_certificate, save_certificate_settings e certificate_candidates: C01 a C06, C10, C12 e C24
// mutam a versão em vigor, nela.
// SQL06B (Sprint 06b) cria audit_feed, audit_actors e o mapa do histórico: A01 a A11, pegas pelo
// db-mirror (papéis) e pelo tests/unit/audit-map.test.ts (mapa, campos sensíveis e rótulos).
// SQL07A (Sprint 07a) cria o portal e recria o lote do dia (pula o filho de quem chama): C03 passa
// a mutar a versão em vigor, nela. P01 a P10: papéis das RPCs e da RLS dos convites (db-mirror)
// e o mapa do histórico das colunas novas (audit-map). SQL07AT recria portal_overview,
// portal_schedule e portal_contexts (o "hoje" e a linha pendente): P10 muta a versão em vigor, nela.
// SQL07AR (correções das revisões da 07a) recria create_portal_invitation, revoke_portal_invitation
// e verify_guardian_link: P01 a P03 mutam a versão em vigor, nela.
// SQL07B (Sprint 07b) cria o CRM e o site: L01 a L13, papéis das RPCs e da RLS dos leads (db-mirror)
// e o mapa do histórico com a máscara (audit-map). SQL07BO recria add_lead_event (resultado em
// lista fechada) e troca o rótulo da origem "site": L14 muta a versão em vigor, nela. SQL07BR
// (correções da revisão da 07b) recria update_lead_stage, add_lead_event e convert_lead_to_student:
// L02 e L03 mutam a versão em vigor, nela. SQL07BG (correções de UX da 07b) recria
// convert_lead_to_student com o responsável da criança: L04 muta a versão em vigor, nela.
// SQL08A (Sprint 08a) cria os avisos e SQL08R os resultados: K01 a K20, a matriz dos avisos
// (private.alert_kinds_for = alertKindsFor), os papéis das RPCs, as listas fechadas e o mapa do
// histórico das tabelas e colunas novas. SQL08X (correções das revisões da 08a) recria list_alerts,
// refresh_academy_alerts, act_on_alert, dismiss_alert, save_alert_settings, save_message_template,
// academy_results, academy_results_rows e delete_lead: K06 a K10, K12, K13, K15 e L05 mutam a versão
// em vigor, nela. K21 a K31: ordem de urgência, lista única de caracteres, "mensagem enviada",
// refresh_graduation_alerts e as colunas novas no mapa do histórico.
// SQL08B (Sprint 08b) cria os campeonatos: M01 a M21, os papéis das RPCs e da RLS (catálogo fora da
// conta do portal), a plataforma e o portal fora da matriz, o filtro do professor, as UFs, o link
// oficial numa função só, as chaves de erro, a matriz do TypeScript e o mapa do histórico. SQL08S
// recria academy_results_rows (com o aluno de cada linha): K13 muta a versão em vigor, nela. SQL08C
// (correções das revisões da 08b) recria medal_board, save_competition_entry,
// record_competition_result, portal_competitions e championship_from_payload: M01, M04, M05, M09 e
// M13 mutam a versão em vigor, nela. M22 a M38: a lista única de caracteres (Cf e largura total), as
// unidades do peso medido com NFKC, o CHECK do peso, is_team_member, os candidatos e a chave nova.
// SQL10A (Sprint 10a) cria a importação, a exportação, os primeiros passos e as mensagens: M62 a M72,
// os papéis das RPCs novas, a plataforma fora da matriz, a porta de leitura, o guarda e o mapa do histórico.
// P01 passa a mutar a versão em vigor de create_portal_invitation, nela.
// SQL10F (correções das revisões da 10a) recria import_students, send_support_message e
// platform_support_messages: M62, M65 e M68 mutam a versão em vigor, nela; M74 a M79 são novas.
// SQL10C (Sprint 10c) recria enroll_student com a data retroativa; SQL10CR (revisão de segurança)
// recria de novo com a trava: M80 e M81 mutam a versão em vigor, nela. M82 e M83: o app.
// SQLACC (revisão antes do piloto) recria accept_invitation, create_invitation e verify_guardian_link:
// M42, M43 e P03 mutam a versão em vigor, nela. SQLROLL recria
// portal_overview, student_attendance_summary e academy_attendance_rate: S04, S26, S37 e F06. SQL10DI
// recria import_students (M62, M68, M77 a M79); SQLINV, os RPCs da mensalidade (F01, F02); SQLPRIV, os
// conversão (L04); SQLGRAD, step_criteria (G32). SQLPHOTO recria
// certificate_candidates (C12). SQLERASE recria os guardas (G20). SQLARCH recria set_student_photo (C25).
// SQLBASE (Sprint 12) cria os números de antes (N01 a N03).
// SQLMURAL (Sprint 14) cria o Mural (N04 a N12).
// SQLDAYS, SQLABS e SQLREADS (Sprint 19b): dias sem aula, ausência combinada e as leituras (N13 a N19); a exportação
// (M73), o portal (P10) e o prazo do professor (S01, S02) mutam a versão em vigor, nelas.
// SQLRECV (Sprint 19c): o professor que dá baixa (N20 a N23); recria set_graduation_approver (G06) e record_payment (F01).
// SQLEXTRA (Sprint 21c) recria my_platform_subscription e preview_platform_invoices, com os R$ 100: M48 e M60.
const [
  SQL,
  SQL04,
  SQL04P,
  _SQL04H,
  SQL04T,
  SQLAO,
  SQL05,
  SQL05R,
  _SQL05A,
  _SQL05P,
  SQL06,
  _SQL06S,
  SQL06R,
  SQL06B,
  SQL07A,
  _SQL07AT,
  _SQL07AR,
  SQL07B,
  SQL07BO,
  SQL07BR,
  _SQL07BG,
  SQL08A,
  _SQL08R,
  SQL08X,
  SQL08B,
  _SQL08S,
  SQL08C,
  SQL09A,
  GUARD,
  SQL09R,
  SQL10A,
  SQL10F,
  _SQL10C,
  SQL10CR,
  _SQLENR,
  SQLROLL,
  SQLINV,
  SQLACC,
  SQLPRIV,
  SQLGRAD,
  SQL10DI,
  SQLPHOTO,
  SQLERASE,
  SQLARCH,
  SQLBASE,
  SQLREH,
  SQLMURAL,
  SQLINVITE,
  SQLDAYS,
  SQLABS,
  SQLREADS,
  SQLRECV,
  SQLEXTRA,
] = MIGRATIONS;
const FOUNDATION = "supabase/migrations/20261218000100_foundation.sql";
const DOMAIN = "src/lib/classes/domain.ts";
const ROLES = "src/lib/permissions/roles.ts";
const VALID = "src/lib/validations/classes.ts";
const ERRORS = "src/lib/errors.ts";
const MURAL = "src/lib/announcements/domain.ts";
const TYPES = "src/types/database.ts";
const INVITATIONS = "src/lib/invitations.ts";
const OFFICIAL = "src/lib/graduation/official-rules.ts";

/** [nome, arquivo, trecho original (aparece uma vez só), trecho mutado] */
const MUTATIONS = [
  // Migration da Sprint 03: janela, papéis, policies, CHECKs, enums, JSON e regras das RPCs.
  ["S01 janela 72 h vira 73 h", SQLREADS, "+ interval '72 hours';", "+ interval '73 hours';"],
  ["S02 janela <= vira <", SQLREADS, "select now() <= p_starts_at", "select now() < p_starts_at"],
  [
    "S03 save_class aceita professor",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "S04 resumo sem o financeiro",
    SQLROLL,
    "v_academy, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    "v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]",
  ],
  [
    "S05 financeiro lê attendance",
    SQL,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "S06 turmas só para gestores",
    SQL,
    "create policy classes_select on public.classes for select to authenticated\n  using (private.is_academy_member(academy_id));",
    "create policy classes_select on public.classes for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
  ],
  [
    "S07 nome da turma 2..80 vira 2..60",
    SQL,
    "check (char_length(btrim(name)) between 2 and 80)",
    "check (char_length(btrim(name)) between 2 and 60)",
  ],
  [
    "S08 capacidade 1..500 vira 1..200",
    SQL,
    "check (capacity between 1 and 500)",
    "check (capacity between 1 and 200)",
  ],
  [
    "S09 dia da semana 0..6 vira 1..7",
    SQL,
    "check (weekday between 0 and 6)",
    "check (weekday between 1 and 7)",
  ],
  [
    "S10 duração mínima 15 vira 10",
    SQL,
    "constraint class_sessions_duration_range check (duration_minutes between 15 and 300)",
    "constraint class_sessions_duration_range check (duration_minutes between 10 and 300)",
  ],
  [
    "S11 motivo do cancelamento (CHECK) 3 vira 5",
    SQL,
    "char_length(btrim(cancel_reason)) between 3 and 300",
    "char_length(btrim(cancel_reason)) between 5 and 300",
  ],
  [
    "S12 motivo do cancelamento (RPC) 3 vira 5",
    SQL,
    "not between 3 and 300 then raise exception 'reason_required'",
    "not between 5 and 300 then raise exception 'reason_required'",
  ],
  [
    "S13 marcação nova 'late'",
    SQL,
    "('present', 'absent', 'excused')",
    "('present', 'absent', 'excused', 'late')",
  ],
  [
    "S14 ordem dos status da aula",
    SQL,
    "('open', 'closed', 'cancelled')",
    "('open', 'cancelled', 'closed')",
  ],
  [
    "S15 CHECK sem nome",
    SQL,
    "constraint classes_capacity_range check (capacity between 1 and 500)",
    "check (capacity between 1 and 500)",
  ],
  [
    "S16 chave de erro sem tradução",
    SQL,
    "not between 3 and 300 then raise exception 'reason_required'",
    "not between 3 and 300 then raise exception 'reason_missing'",
  ],
  [
    "S17 chave JSON starts_at vira start_time",
    SQL,
    "e.item - array['weekday', 'starts_at', 'duration_minutes'] = '{}'::jsonb",
    "e.item - array['weekday', 'start_time', 'duration_minutes'] = '{}'::jsonb",
  ],
  [
    "S18 grade com até 20 horários",
    SQL,
    "jsonb_array_length(p_schedules) > 28",
    "jsonb_array_length(p_schedules) > 20",
  ],
  [
    "S19 chamada com até 200 marcações",
    SQLAO,
    "jsonb_array_length(p_entries) not between 1 and 300",
    "jsonb_array_length(p_entries) not between 1 and 200",
  ],
  [
    "S20 dow vira isodow",
    SQL,
    "extract(dow from p_session_date)",
    "extract(isodow from p_session_date)",
  ],
  [
    "S21 janela vale para o admin, não para o professor",
    SQLAO,
    "Dono e admin: sem janela.\n  if v_role = 'instructor'",
    "Dono e admin: sem janela.\n  if v_role = 'admin'",
  ],
  [
    "S22 matrícula aceita inativo",
    // enroll_student em vigor é a da Sprint 10c (revisão): a mutação vale nela.
    SQL10CR,
    "v_student.status not in ('experimental', 'active', 'on_leave')",
    "v_student.status not in ('experimental', 'active', 'on_leave', 'inactive')",
  ],
  [
    "S23 escrita direta em attendance",
    SQL,
    "-- 6. RPCs",
    "create policy attendance_insert on public.attendance for insert to authenticated with check (private.has_academy_role(academy_id, array['owner']::public.academy_role[]));\n-- 6. RPCs",
  ],
  [
    "S24 require_role sem lista literal",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, private.manager_roles());",
  ],
  [
    "S25 duas listas de papéis na mesma RPC",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);",
  ],
  ["S26 período máximo 366 vira 20", SQLROLL, "r p_to - p_from > 366", "r p_to - p_from > 20"],
  [
    "S27 horário só em dezenas de minuto",
    SQL,
    "'^([01][0-9]|2[0-3]):[0-5][0-9]$'",
    "'^([01][0-9]|2[0-3]):[0-5]0$'",
  ],
  ["S28 idade mínima < máxima (estrito)", SQL, "min_age <= max_age", "min_age < max_age"],
  [
    "S29 marcação recusada em aula fechada",
    SQLAO,
    "if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;\n  if v_session.session_date",
    "if v_session.status = 'closed' then raise exception 'session_cancelled'; end if;\n  if v_session.session_date",
  ],
  [
    "S30 CHECK de minuto cheio removido",
    SQL,
    "  constraint class_schedules_whole_minute check (extract(second from starts_at) = 0),\n",
    "",
  ],
  [
    "S31 aula extra com até 240 min",
    SQL,
    "or p_duration_minutes not between 15 and 300 then",
    "or p_duration_minutes not between 15 and 240 then",
  ],
  [
    "S32 grade com até 240 min",
    SQL,
    "::integer between 15 and 300",
    "::integer between 15 and 240",
  ],
  ["S33 duração com 2 dígitos", SQL, "'^[0-9]{1,3}$'", "'^[0-9]{1,2}$'"],
  ["S34 dia da semana do JSON 1..7", SQL, "'^[0-6]$'", "'^[1-7]$'"],
  [
    "S35 marcação nova recusa afastado (a matrícula aceita)",
    SQLAO,
    "and (s.archived_at is not null or s.status not in ('experimental', 'active', 'on_leave'))",
    "and (s.archived_at is not null or s.status not in ('experimental', 'active'))",
  ],
  [
    "S37 contagens escondidas do professor, não do financeiro",
    SQLROLL,
    "  if v_role = 'financial' then\n    return query select null::integer",
    "  if v_role = 'instructor' then\n    return query select null::integer",
  ],
  // Migration da Sprint 04: regra oficial, papéis, marca, policies, CHECKs, enums e escrita.
  [
    "G01 laranja infantil a partir dos 11",
    SQL04,
    "('kids',   'orange',        9, 10, 15, null, null),",
    "('kids',   'orange',        9, 11, 15, null, null),",
  ],
  [
    "G02 azul com 18 meses oficiais",
    SQL04,
    "('adults', 'blue',          2, 16, null, 4, 24),",
    "('adults', 'blue',          2, 16, null, 4, 18),",
  ],
  [
    "G03 preta com 7 graus oficiais",
    SQL04,
    "('adults', 'black',         5, 19, null, 6, null),",
    "('adults', 'black',         5, 19, null, 7, null),",
  ],
  [
    "G04 financeiro vê a elegibilidade (versão em vigor: o invólucro da 08a)",
    GUARD,
    "perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_student_id is not null",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  if p_student_id is not null",
  ],
  [
    "G05 admin muda os critérios",
    SQL04,
    "perform private.require_role(v_sys.academy_id, array['owner']::public.academy_role[]);",
    "perform private.require_role(v_sys.academy_id, array['owner', 'admin']::public.academy_role[]);",
  ],
  [
    "G06 admin liga a marca",
    SQLRECV,
    "perform private.require_role(v_m.academy_id, array['owner']::public.academy_role[]);\n  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;\n  if v_m.status <> 'active' or v_m.role <> 'instructor' then raise",
    "perform private.require_role(v_m.academy_id, array['owner', 'admin']::public.academy_role[]);\n  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;\n  if v_m.status <> 'active' or v_m.role <> 'instructor' then raise",
  ],
  [
    "G07 admin aprova graduação",
    SQL04,
    "v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);",
    "v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "G08 professor aprova sem a marca",
    SQL04,
    "if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then",
    "if false then",
  ],
  [
    "G09 approver_profile com outra marca",
    SQL04,
    "'graduation.approve' = any (m.permissions)",
    "'graduation.approver' = any (m.permissions)",
  ],
  [
    "G10 financeiro sem a faixa atual",
    GUARD,
    "$\nbegin\n  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    "$\nbegin\n  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]",
  ],
  [
    "G11 financeiro lê o histórico",
    SQL04,
    "create policy graduations_select on public.graduations for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "create policy graduations_select on public.graduations for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "G12 escrita direta em graduations",
    SQL04,
    "-- 9. RPCs",
    "create policy graduations_insert on public.graduations for insert to authenticated with check (private.has_academy_role(academy_id, array['owner']::public.academy_role[]));\n-- 9. RPCs",
  ],
  [
    "G13 CHECK sem a exceção juvenile_purple",
    SQL04,
    "'juvenile_blue', 'juvenile_purple'\n  ]::text[]",
    "'juvenile_blue'\n  ]::text[]",
  ],
  [
    "G14 approve_graduation sem a exceção juvenile_purple",
    SQL04T,
    "'juvenile_blue', 'juvenile_purple')",
    "'juvenile_blue')",
  ],
  [
    "G15 graduation_kind ganha 'correction'",
    SQL04,
    "('starting_point', 'promotion', 'track_change')",
    "('starting_point', 'promotion', 'track_change', 'correction')",
  ],
  [
    "G16 o admin (não o dono) anula o passo de outro",
    SQL06,
    "private.actor_role(v_g.academy_id) <> 'owner'",
    "private.actor_role(v_g.academy_id) <> 'admin'",
  ],
  [
    "G17 approve_graduation sem for update",
    SQL04T,
    "where s.id = p_student_id for update;\n  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;\n  if not private.student_graduable(v_s) then raise exception 'student_not_graduable'; end if;\n\n  select * into v_rank",
    "where s.id = p_student_id;\n  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;\n  if not private.student_graduable(v_s) then raise exception 'student_not_graduable'; end if;\n\n  select * into v_rank",
  ],
  [
    "G18 void_graduation apaga student_ranks direto",
    SQL06,
    "perform private.refresh_student_rank(v_g.student_id);",
    "delete from public.student_ranks r where r.student_id = v_g.student_id;\n  perform private.refresh_student_rank(v_g.student_id);",
  ],
  [
    "G19 approve_graduation altera o histórico",
    SQL04T,
    "    raise exception 'graduation_not_forward';\n  end;\n\n  perform private.refresh_student_rank(v_s.id);",
    "    raise exception 'graduation_not_forward';\n  end;\n\n  update public.graduations set notes = notes where id = v_id;\n  perform private.refresh_student_rank(v_s.id);",
  ],
  [
    "G20 guard volta a ter pg_trigger_depth",
    SQLERASE,
    "  if tg_op = 'DELETE' then\n    if private.erasing_academy(old.academy_id) then return old; end if;\n    raise exception 'immutable_record';\n  end if;\n  -- Exclusão a pedido (private.erase_student): só saem os textos.",
    "  if pg_trigger_depth() > 1 then return coalesce(new, old); end if;\n  if tg_op = 'DELETE' then\n    if private.erasing_academy(old.academy_id) then return old; end if;\n    raise exception 'immutable_record';\n  end if;\n  -- Exclusão a pedido (private.erase_student): só saem os textos.",
  ],
  [
    "G21 justificativa (CHECK) 10 vira 5",
    SQL04,
    "justification is null or char_length(btrim(justification)) between 10 and 500",
    "justification is null or char_length(btrim(justification)) between 5 and 500",
  ],
  [
    "G22 motivo da anulação (RPC) até 200",
    SQL06,
    "char_length(v_reason) not between 10 and 300",
    "char_length(v_reason) not between 10 and 200",
  ],
  [
    "G23 padrão da trilha com outra versão",
    SQL04,
    "template_version  text not null default 'ibjjf-3.3-2026-06',",
    "template_version  text not null default 'ibjjf-3.3-2026-07',",
  ],
  [
    "G24 chave de erro sem tradução",
    SQL04,
    "raise exception 'approver_profile_required'",
    "raise exception 'approver_profile_missing'",
  ],
  [
    "G25 faixa infantil anterior aceita a branca",
    SQL04,
    "prior_kids_belt in (\n      'grey_white',",
    "prior_kids_belt in (\n      'white', 'grey_white',",
  ],
  [
    "G26 marca também para o admin (CHECK)",
    SQL04,
    "check (permissions = '{}'::text[] or role = 'instructor');",
    "check (permissions = '{}'::text[] or role in ('instructor', 'admin'));",
  ],
  ["G27 ficha sem faixa aprova", SQL04, "and i.active and i.belt is not null", "and i.active"],
  [
    "G28 trigger do aprovador sem conferir quem anula",
    SQL04,
    "v_profile := private.approver_profile(new.academy_id, new.voided_by);",
    "v_profile := private.approver_profile(new.academy_id, new.approved_by);",
  ],
  [
    "G29 graduação aprovada sem private.require_approver",
    SQL06,
    "  v_profile := private.require_approver(v_g.academy_id);",
    "  v_profile := private.approver_profile(v_g.academy_id, (select auth.uid()));",
  ],
  [
    "G30 teto de graus da academia 10 vira 12",
    SQL04,
    "coalesce(r.official_max_degrees, 10)",
    "coalesce(r.official_max_degrees, 12)",
  ],
  [
    "G31 regra oficial em vigor sem o filtro do template",
    SQL04P,
    "  from private.official_belt_rule_rows r\n  where r.template_version = p_template\n",
    "  from private.official_belt_rule_rows r\n",
  ],
  [
    "G32 step_criteria lê outra versão do template",
    SQLGRAD,
    "where r.template_version = 'ibjjf-3.3-2026-06' and r.track = v_cur_track",
    "where r.template_version = 'ibjjf-3.3-2026-07' and r.track = v_cur_track",
  ],
  [
    "G33 tabela das regras oficiais aberta à API",
    SQL04P,
    "revoke all on private.official_belt_rule_rows from public, anon, authenticated;",
    "grant select on private.official_belt_rule_rows to authenticated;",
  ],
  [
    "G34 tabela das regras oficiais carregada de outro jeito",
    SQL04P,
    "from private.official_belt_rules('ibjjf-3.3-2026-06') r;",
    "from private.official_belt_rules('ibjjf-3.3-2026-06') r where r.track = 'adults';",
  ],
  [
    "G35 void_graduation (versão em vigor) sem for update",
    SQL06,
    "where s.id = v_g.student_id for update;",
    "where s.id = v_g.student_id;",
  ],
  // Sprint 06a: certificados (SQL06 e SQL06S).
  [
    "C01 marca da emissão vale para o admin",
    SQL06R,
    "if v_role = 'instructor' and not private.has_permission(v_g.academy_id, 'graduation.approve')",
    "if v_role = 'admin' and not private.has_permission(v_g.academy_id, 'graduation.approve')",
  ],
  [
    "C02 issue_certificate aceita o admin",
    SQL06R,
    "v_role := private.require_role(v_g.academy_id, array['owner', 'instructor']::public.academy_role[]);",
    "v_role := private.require_role(v_g.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "C03 lote aceita o admin",
    SQL07A,
    "v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);",
    "v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "C04 revoke_certificate sem a marca do professor",
    SQL06R,
    "if v_role = 'instructor' and not private.has_permission(v_c.academy_id, 'graduation.approve') then\n    raise exception 'forbidden';\n  end if;\n",
    "",
  ],
  [
    "C05 quem cancela o de outra pessoa vira o admin",
    SQL06R,
    "if v_role <> 'owner' and v_c.issued_by",
    "if v_role <> 'admin' and v_c.issued_by",
  ],
  [
    "C06 motivo do cancelamento (RPC) 3 vira 5",
    SQL06R,
    "char_length(v_reason) not between 3 and 300",
    "char_length(v_reason) not between 5 and 300",
  ],
  [
    "C07 motivo do cancelamento (CHECK) até 200",
    SQL06,
    "char_length(btrim(revocation_reason)) between 3 and 300",
    "char_length(btrim(revocation_reason)) between 3 and 200",
  ],
  [
    "C08 financeiro lê os certificados",
    SQL06,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "C09 professor lê o modelo",
    SQL06,
    "using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
  ],
  [
    "C10 admin grava o modelo",
    SQL06R,
    "perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
  ],
  [
    "C11 set_degree_certificates sem o portão do Super Admin",
    SQL06,
    "  if not private.is_platform_admin() then raise exception 'forbidden'; end if;\n",
    "",
  ],
  [
    "C12 candidatos (versão em vigor) sem o professor",
    SQLPHOTO,
    "begin\n  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_from is null",
    "begin\n  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  if p_from is null",
  ],
  [
    "N01 o professor grava os números de antes",
    SQLBASE,
    "begin\n  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  if num_nonnulls(",
    "begin\n  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if num_nonnulls(",
  ],
  [
    "N02 a tela dos números de antes só para o dono",
    ROLES,
    "editReportedBaseline: (r: AcademyRole) => MANAGERS.includes(r)",
    'editReportedBaseline: (r: AcademyRole) => r === "owner"',
  ],
  [
    "N03 o Histórico mostra o id de quem informou",
    SQLBASE,
    "('reported_baselines', 'updated_by', 'Alterado por', false, false, 'text', null),",
    "('reported_baselines', 'updated_by', 'Alterado por', true, true, 'text', null),",
  ],
  [
    "N04 o professor publica no mural",
    SQLMURAL,
    "begin\n  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  v_today",
    "begin\n  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  v_today",
  ],
  [
    "N05 a tela do mural só para o dono",
    ROLES,
    "manageAnnouncements: (r: AcademyRole) => MANAGERS.includes(r)",
    'manageAnnouncements: (r: AcademyRole) => r === "owner"',
  ],
  [
    "N06 o Histórico mostra o texto do recado",
    SQLMURAL,
    "('announcements', 'body', 'Texto', false, true, 'text', null),",
    "('announcements', 'body', 'Texto', true, true, 'text', null),",
  ],
  [
    "N07 o financeiro deixa de ler o mural",
    SQLMURAL,
    "create policy announcements_select on public.announcements for select to authenticated\n  using (private.is_academy_member(academy_id));",
    "create policy announcements_select on public.announcements for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
  ],
  [
    "N08 o portal dos recados não confere a conta",
    SQLMURAL,
    "v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);",
    "v_academy uuid := (select a.id from public.academies a where a.slug = p_academy_slug);",
  ],
  [
    "N09 título do recado de até 120 no banco",
    SQLMURAL,
    "char_length(title) between 3 and 80",
    "char_length(title) between 3 and 120",
  ],
  [
    "N10 recado de até 60 dias no banco",
    SQLMURAL,
    "p_expires_on > v_today + 90",
    "p_expires_on > v_today + 60",
  ],
  ["N11 até 30 recados valendo no banco", SQLMURAL, ">= 20 then", ">= 30 then"],
  [
    "N12 recado de até 2.000 caracteres na tela",
    MURAL,
    "export const ANNOUNCEMENT_BODY_MAX = 1000;",
    "export const ANNOUNCEMENT_BODY_MAX = 2000;",
  ],
  [
    "C25 a suspensa também troca a foto",
    SQLARCH,
    "  if p_path is null then\n    -- Pedido de titular",
    "  if true then\n    -- Pedido de titular",
  ],
  [
    "C13 contador aberto à API",
    SQL06,
    "grant select on public.certificate_settings, public.certificates to authenticated;",
    "grant select on public.certificate_settings, public.certificates, public.certificate_counters to authenticated;",
  ],
  [
    "C14 financeiro lê o logo",
    SQL06,
    "array['owner', 'admin', 'instructor']::public.academy_role[]));\ncreate policy academy_assets_insert",
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));\ncreate policy academy_assets_insert",
  ],
  [
    "C15 admin envia o logo (policy em vigor: a do guarda da 09a)",
    GUARD,
    "array['owner']::public.academy_role[])\n                       then private.require_writable_academy(private.photo_academy(name)) else false end);\n\ndrop policy academy_assets_delete",
    "array['owner', 'admin']::public.academy_role[])\n                       then private.require_writable_academy(private.photo_academy(name)) else false end);\n\ndrop policy academy_assets_delete",
  ],
  [
    "C16 logo sobrescrito (policy de UPDATE)",
    SQL06,
    "create policy academy_assets_delete",
    "create policy academy_assets_update on storage.objects for update to authenticated\n  using (bucket_id = 'academy-assets');\ncreate policy academy_assets_delete",
  ],
  [
    "C17 chave de erro sem tradução",
    SQL06,
    "raise exception 'certificate_revoke_not_own'",
    "raise exception 'certificate_revoke_other'",
  ],
  [
    "C18 título do modelo até 80",
    SQL06,
    "char_length(btrim(title)) between 3 and 60",
    "char_length(btrim(title)) between 3 and 80",
  ],
  [
    "C19 cor do modelo aceita minúsculas",
    SQL06,
    "check (accent_color ~ '^#[0-9A-F]{6}$')",
    "check (accent_color ~ '^#[0-9A-Fa-f]{6}$')",
  ],
  [
    "C20 modelo novo 'bold'",
    SQL06,
    "check (template_key in ('classic', 'modern', 'minimal'))",
    "check (template_key in ('classic', 'modern', 'minimal', 'bold'))",
  ],
  [
    "C21 campo {apelido} aceito no texto",
    SQL06,
    "'cidade', 'academia')",
    "'cidade', 'academia', 'apelido')",
  ],
  [
    "C22 três assinaturas extras",
    SQL06,
    "jsonb_array_length(p_value) > 2",
    "jsonb_array_length(p_value) > 3",
  ],
  // A cascata da anulação e a trava do contador: desde a revisão do banco da 06a, o db-mirror
  // confere as duas na definição em vigor (antes, só as sabotagens S45 e S46 e o script de
  // concorrência pegavam).
  [
    "C23 anulação sem a cascata do certificado",
    SQL06,
    "where graduation_id = v_g.id and academy_id = v_g.academy_id and revoked_at is null;",
    "where false;",
  ],
  [
    "C24 contador sem a trava (FOR NO KEY UPDATE)",
    SQL06R,
    "c.year = v_year for no key update;",
    "c.year = v_year;",
  ],
  // Fundação: o "membro" passaria a depender do papel.
  [
    "S36 is_academy_member filtra papel",
    FOUNDATION,
    "      and m.status = 'active'\n  );\n$$;\n\ncreate function private.has_academy_role",
    "      and m.status = 'active'\n      and m.role <> 'financial'\n  );\n$$;\n\ncreate function private.has_academy_role",
  ],
  // TypeScript: domínio, papéis, validações, erros e tipos gerados.
  [
    "T01 janela de correção 71 h",
    DOMAIN,
    "export const CORRECTION_WINDOW_HOURS = 72;",
    "export const CORRECTION_WINDOW_HOURS = 71;",
  ],
  [
    "T02 todos veem o detalhe das presenças",
    ROLES,
    "seeAttendanceDetails: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "seeAttendanceDetails: (r: AcademyRole) => EVERY_ROLE.includes(r),",
  ],
  [
    "T03 só gestores matriculam",
    ROLES,
    "manageEnrollments: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "manageEnrollments: (r: AcademyRole) => MANAGERS.includes(r),",
  ],
  ["T04 nome da turma até 81", VALID, "  nameMax: 80,", "  nameMax: 81,"],
  [
    "T05 horário guarda os segundos",
    VALID,
    "  .transform((value) => value.slice(0, 5));\n\n/** Horário opcional",
    "  .transform((value) => value);\n\n/** Horário opcional",
  ],
  [
    "T06 ordem do público da turma",
    DOMAIN,
    'export const CLASS_AUDIENCES = ["kids", "adults", "all"] as const;',
    'export const CLASS_AUDIENCES = ["adults", "kids", "all"] as const;',
  ],
  [
    "T07 tipos gerados desatualizados",
    TYPES,
    '"attendance_status": ["present", "absent", "excused"]',
    '"attendance_status": ["present", "absent"]',
  ],
  [
    "T08 canEditSession <= vira <",
    ROLES,
    "return now.getTime() <= sessionWindowEndsAt",
    "return now.getTime() < sessionWindowEndsAt",
  ],
  [
    "T09 cliente envia dropIn",
    VALID,
    '    status: z.enum(ATTENDANCE_STATUSES, { error: "Marcação inválida." }).nullable(),\n',
    '    status: z.enum(ATTENDANCE_STATUSES, { error: "Marcação inválida." }).nullable(),\n    dropIn: z.boolean().optional(),\n',
  ],
  ["T10 invalid_period sem tradução", ERRORS, '  invalid_period: "Período inválido.",\n', ""],
  [
    "T11 semana começa na segunda",
    DOMAIN,
    '  "Domingo",\n  "Segunda-feira",',
    '  "Segunda-feira",\n  "Domingo",',
  ],
  ["T12 grade com até 30 horários", VALID, "  schedulesMax: 28,", "  schedulesMax: 30,"],
  [
    "T13 canEditSession ignora aula cancelada",
    ROLES,
    'if (session.status === "cancelled" || !can.takeAttendance(role)) return false;',
    "if (!can.takeAttendance(role)) return false;",
  ],
  [
    "T14 mensagem cita afastado entre os inelegíveis",
    ERRORS,
    "entrar na turma nem na chamada (arquivado, inativo ou cancelado)",
    "entrar na turma nem na chamada (arquivado, afastado ou cancelado)",
  ],
  [
    "T15 capacidade no Zod até 501",
    VALID,
    "    capacity: optionalWholeNumber(\n      L.capacityMin,\n      L.capacityMax,",
    "    capacity: optionalWholeNumber(\n      L.capacityMin,\n      L.capacityMax + 1,",
  ],
  [
    "U01 admin passa no portão do aprovador",
    ROLES,
    // Sem o nome do portão (o teste estático de graduation-permissions o restringe a roles.ts).
    '(r: AcademyRole) => r === "owner" || r === "instructor",',
    '(r: AcademyRole) => r === "owner" || r === "instructor" || r === "admin",',
  ],
  [
    "U02 financeiro vê a elegibilidade",
    ROLES,
    "seeGraduation: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "seeGraduation: (r: AcademyRole) => EVERY_ROLE.includes(r),",
  ],
  [
    "U03 professor muda os critérios",
    ROLES,
    'manageGraduationRules: (r: AcademyRole) => r === "owner",',
    'manageGraduationRules: (r: AcademyRole) => r === "owner" || r === "instructor",',
  ],
  [
    "U04 canApproveGraduation ignora a marca",
    ROLES,
    'return role === "owner" || permissions.includes(GRADUATION_APPROVE);',
    "return true;",
  ],
  [
    "U05 canVoidGraduation deixa anular o de outro",
    ROLES,
    'return role === "owner" || approvedBy === userId;',
    "return true;",
  ],
  [
    "U06 permissão extra nova no TypeScript",
    ROLES,
    "export const MEMBER_PERMISSIONS = [GRADUATION_APPROVE, PAYMENTS_RECORD] as const;",
    'export const MEMBER_PERMISSIONS = [GRADUATION_APPROVE, PAYMENTS_RECORD, "graduation.void"] as const;',
  ],
  [
    "U07 marrom a partir dos 17 no TypeScript",
    OFFICIAL,
    '    belt: "brown",\n    position: 4,\n    minAge: 18,',
    '    belt: "brown",\n    position: 4,\n    minAge: 17,',
  ],
  [
    "U08 roxa com 12 meses no TypeScript",
    OFFICIAL,
    "    officialMaxDegrees: 4,\n    baseMinMonths: 18,",
    "    officialMaxDegrees: 4,\n    baseMinMonths: 12,",
  ],
  [
    "U09 exceção a menos no TypeScript",
    OFFICIAL,
    '  "juvenile_purple",\n] as const;',
    "] as const;",
  ],
  [
    "U10 ordem dos tipos de graduação",
    OFFICIAL,
    '  "starting_point",\n  "promotion",\n  "track_change",\n];',
    '  "promotion",\n  "starting_point",\n  "track_change",\n];',
  ],
  [
    "U11 versão do template no TypeScript",
    OFFICIAL,
    'export const TEMPLATE_VERSION = "ibjjf-3.3-2026-06";',
    'export const TEMPLATE_VERSION = "ibjjf-3.3-2026-07";',
  ],
  [
    "U12 void_not_own sem tradução",
    ERRORS,
    '  void_not_own: "Você só pode anular as graduações que você aprovou. Peça ao dono.",\n',
    "",
  ],
  // Sprint 05: papéis das RPCs (versão em vigor) e RLS das quatro tabelas.
  [
    "F01 registrar pagamento aceita o admin",
    SQLRECV,
    "end if;\n  v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);",
    "end if;\n  v_role := private.require_role(v_inv.academy_id, array['owner', 'admin', 'financial', 'instructor']::public.academy_role[]);",
  ],
  [
    "F02 gerar mensalidades aceita o professor",
    SQLINV,
    "perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);\n  v_today",
    "perform private.require_role(p_academy_id, array['owner', 'instructor', 'financial']::public.academy_role[]);\n  v_today",
  ],
  [
    "F03 resumo do mês sem o admin",
    GUARD,
    "perform private.require_read_role(p_academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);",
    "perform private.require_read_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);",
  ],
  [
    "F04 RLS das mensalidades para o professor",
    SQL05,
    "create policy invoices_select on public.invoices for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));",
    "create policy invoices_select on public.invoices for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "F05 RLS dos pagamentos sem o admin",
    SQL05,
    "create policy payments_select on public.payments for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));",
    "create policy payments_select on public.payments for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'financial']::public.academy_role[]));",
  ],
  [
    "F06 frequência da academia sem o financeiro",
    SQLROLL,
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  v_to",
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  v_to",
  ],
  [
    "F07 estorno aceita o admin",
    SQL05R,
    "perform private.require_role(v_pay.academy_id, array['owner', 'financial']::public.academy_role[]);",
    "perform private.require_role(v_pay.academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);",
  ],
  // Sprint 06b: histórico de alterações (papéis no db-mirror; mapa no audit-map.test.ts).
  [
    "A01 audit_feed aceita o admin",
    GUARD,
    "perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);\n    v_tz",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n    v_tz",
  ],
  [
    "A02 audit_actors aceita o admin",
    GUARD,
    "perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);\n  return query",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  return query",
  ],
  [
    "A03 can.seeAudit aceita o admin",
    ROLES,
    'seeAudit: (r: AcademyRole) => r === "owner",',
    'seeAudit: (r: AcademyRole) => r === "owner" || r === "admin",',
  ],
  [
    "A04 chave invalid_cursor sem tradução",
    ERRORS,
    '  invalid_cursor: "Não foi possível carregar mais alterações. Atualize a página.",\n',
    "",
  ],
  [
    "A05 observação da graduação liberada no mapa",
    SQL06B,
    "('graduations', 'notes', 'Observações', false,",
    "('graduations', 'notes', 'Observações', true,",
  ],
  [
    "A06 telefone do aluno liberado no mapa",
    SQL06B,
    "('students', 'phone', 'Telefone', false,",
    "('students', 'phone', 'Telefone', true,",
  ],
  [
    "A07 coluna auditada sem decisão no mapa",
    SQL06B,
    "  ('payments', 'reference', 'Referência', false, true, 'text', null),\n",
    "",
  ],
  [
    "A08 tabela auditada fora do mapa",
    SQL06B,
    "  ('membership_plans', 'payments', 'Plano', 'um plano'),\n",
    "",
  ],
  [
    "A09 rótulo de enum diferente do app",
    SQL06B,
    "('payment_method', 'pix', 'Pix')",
    "('payment_method', 'pix', 'PIX')",
  ],
  ["A10 valor de enum sem rótulo", SQL06B, "  ('student_status', 'cancelled', 'Cancelado'),\n", ""],
  [
    "A11 tipo do mapa que a tela não conhece",
    SQL06B,
    "('classes', 'settings', 'Turma', 'uma turma')",
    "('classes', 'turmas', 'Turma', 'uma turma')",
  ],
  // Sprint 07a: portais (papéis no db-mirror; mapa do histórico no audit-map.test.ts).
  [
    "P01 create_portal_invitation aceita o professor",
    // A versão em vigor (com o limite de convites) é a da Sprint 10a.
    SQL10A,
    "  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- Sprint 10a: limite de convites por academia (o mesmo balde dos convites da equipe).",
    "  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  -- Sprint 10a: limite de convites por academia (o mesmo balde dos convites da equipe).",
  ],
  [
    "P02 revoke_portal_invitation aceita o professor",
    // Em vigor desde 20261230000300 (BD-B7: porta dos pedidos de titular).
    SQL09R,
    "perform private.require_privacy_role(v_inv.academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_privacy_role(v_inv.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "P03 verify_guardian_link aceita o professor",
    SQLACC,
    "perform private.require_role(v_academy, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "P04 RLS dos convites com o financeiro",
    SQL07A,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "P05 RLS dos convites sem o professor",
    SQL07A,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
  ],
  [
    "P06 e-mail do convite liberado no mapa",
    SQL07A,
    "('portal_invitations', 'email', 'E-mail', false,",
    "('portal_invitations', 'email', 'E-mail', true,",
  ],
  [
    "P07 token do convite liberado no mapa",
    SQL07A,
    "('portal_invitations', 'token_hash', 'Código do convite', false,",
    "('portal_invitations', 'token_hash', 'Código do convite', true,",
  ],
  [
    "P08 quem conferiu o vínculo sem decisão no mapa",
    SQL07A,
    "  ('student_guardians', 'verified_by', 'Conferido por', false, false, 'text', null),\n",
    "",
  ],
  [
    "P09 convite do portal fora do mapa",
    SQL07A,
    "insert into private.audit_entities (entity, kind, label, noun) values\n  ('portal_invitations', 'students', 'Convite do portal', 'um convite do portal');\n",
    "",
  ],
  [
    "P10 portal_overview chama require_role (matriz da equipe)",
    SQLABS,
    "  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);\n  v_today date := private.today_in(v_academy);\n  v_now timestamp",
    "  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);\n  v_role public.academy_role := private.require_role(v_academy, array['owner']::public.academy_role[]);\n  v_today date := private.today_in(v_academy);\n  v_now timestamp",
  ],
  [
    "P11 o convite do portal volta a 7 dias no banco",
    SQLINVITE,
    "set default (now() + interval '30 days');",
    "set default (now() + interval '7 days');",
  ],
  [
    "P12 a tela diz 7 dias no convite do portal",
    INVITATIONS,
    "PORTAL_INVITATION_DAYS = 30;",
    "PORTAL_INVITATION_DAYS = 7;",
  ],
  [
    "P13 a tela diz 30 dias no convite da equipe",
    INVITATIONS,
    "TEAM_INVITATION_DAYS = 7;",
    "TEAM_INVITATION_DAYS = 30;",
  ],
  // Sprint 07b: CRM e site (papéis no db-mirror; mapa do histórico e máscara no audit-map.test.ts).
  [
    "L01 create_lead aceita o professor",
    SQL07B,
    "  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  if p_source is null",
    "  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_source is null",
  ],
  [
    "L02 update_lead_stage aceita o professor",
    SQL07BR,
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  v_from := v_lead.stage;",
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  v_from := v_lead.stage;",
  ],
  [
    "L03 add_lead_event aceita o financeiro",
    SQL07BR,
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  if p_kind is null",
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  if p_kind is null",
  ],
  [
    "L04 convert_lead_to_student aceita o professor",
    SQLPRIV,
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  if v_lead.stage = 'lost'",
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  perform private.lead_require_workable(v_lead);\n  if v_lead.stage = 'lost'",
  ],
  [
    "L05 delete_lead aceita o admin",
    // Em vigor desde 20261230000300 (BD-B7: porta dos pedidos de titular).
    SQL09R,
    "  perform private.require_privacy_role(v_lead.academy_id, array['owner']::public.academy_role[]);\n  perform private.purge_lead_alert_notes(array[v_lead.id]);",
    "  perform private.require_privacy_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.purge_lead_alert_notes(array[v_lead.id]);",
  ],
  [
    "L06 release_spam_lead aceita o admin",
    SQL07B,
    "  perform private.require_role(v_lead.academy_id, array['owner']::public.academy_role[]);\n  if not v_lead.suspected_spam",
    "  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);\n  if not v_lead.suspected_spam",
  ],
  [
    "L07 discard_spam_leads aceita o admin",
    SQL07B,
    "  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);\n  delete from public.leads l where l.academy_id = p_academy_id and l.suspected_spam;",
    "  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  delete from public.leads l where l.academy_id = p_academy_id and l.suspected_spam;",
  ],
  [
    "L08 set_class_show_on_site sem o admin",
    SQL07B,
    "perform private.require_role(v_class.academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(v_class.academy_id, array['owner']::public.academy_role[]);",
  ],
  [
    "L09 set_site_published aceita o admin",
    SQL07B,
    "  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);\n  if p_published is null",
    "  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  if p_published is null",
  ],
  [
    "L10 RLS dos leads com o professor",
    SQL07B,
    "create policy leads_select on public.leads for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
    "create policy leads_select on public.leads for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
  ],
  [
    "L11 RLS do histórico só do dono",
    SQL07B,
    "create policy lead_events_select on public.lead_events for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
    "create policy lead_events_select on public.lead_events for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner']::public.academy_role[]));",
  ],
  [
    "L12 telefone do interessado liberado no mapa",
    SQL07B,
    "('leads', 'phone', 'Telefone', false,",
    "('leads', 'phone', 'Telefone', true,",
  ],
  [
    "L13 mensagem fora da máscara do gatilho",
    SQL07B,
    "private.audit_row_masked('full_name', 'phone', 'email', 'participant_first_name', 'message');",
    "private.audit_row_masked('full_name', 'phone', 'email', 'participant_first_name');",
  ],
  [
    "L14 rótulo da origem diferente do app",
    SQL07BO,
    "('lead_source', 'site', 'Site da academia')",
    "('lead_source', 'site', 'Site')",
  ],
  [
    "L15 nota do histórico liberada no mapa",
    SQL07B,
    "('lead_events', 'note', 'Nota', false,",
    "('lead_events', 'note', 'Nota', true,",
  ],
  [
    "L16 interessado fora do mapa",
    SQL07B,
    "  ('leads', 'students', 'Interessado', 'um interessado'),\n",
    "",
  ],
  ["L17 etapa sem rótulo", SQL07B, "  ('lead_stage', 'lost', 'Perdido'),\n", ""],
  [
    "L18 coluna show_on_site sem decisão no mapa",
    SQL07B,
    "  ('classes', 'show_on_site', 'Aparece no site', true, true, 'bool', null),\n",
    "",
  ],
  // Sprint 08a: quem vê qual aviso (private.alert_kinds_for = alertKindsFor), papéis e listas.
  [
    "K01 admin vê pronto para avaliação",
    SQL08A,
    "when p_role = 'admin' then array['absence_short',",
    "when p_role = 'admin' then array['graduation_ready', 'absence_short',",
  ],
  [
    "K02 professor que aprova sem pronto para avaliação",
    SQL08A,
    "when p_role = 'instructor' and p_is_approver then array['absence_short', 'absence_long', 'graduation_ready', 'certificate_pending']",
    "when p_role = 'instructor' and p_is_approver then array['absence_short', 'absence_long', 'certificate_pending']",
  ],
  [
    "K03 financeiro vê ausência",
    SQL08A,
    "when p_role = 'financial' then array['invoice_overdue']",
    "when p_role = 'financial' then array['invoice_overdue', 'absence_short']",
  ],
  [
    "K04 dono sem turma com baixa frequência",
    SQL08A,
    "'graduation_ready', 'certificate_pending', 'class_low_attendance']::text[]\n    when p_role = 'admin'",
    "'graduation_ready', 'certificate_pending']::text[]\n    when p_role = 'admin'",
  ],
  [
    "K05 professor sem a marca vê pronto para avaliação",
    SQL08A,
    "when p_role = 'instructor' then array['absence_short', 'absence_long', 'certificate_pending']",
    "when p_role = 'instructor' then array['absence_short', 'absence_long', 'certificate_pending', 'graduation_ready']",
  ],
  [
    "K06 list_alerts sem o financeiro",
    GUARD,
    "  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  select * into v_viewer from private.alert_viewer(p_academy_id);\n  v_tz := private.academy_timezone(p_academy_id);",
    "  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  select * into v_viewer from private.alert_viewer(p_academy_id);\n  v_tz := private.academy_timezone(p_academy_id);",
  ],
  [
    "K07 refresh_academy_alerts sem o professor",
    SQLREH,
    "v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);",
    "v_role := private.require_role(p_academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);",
  ],
  [
    "K08 act_on_alert sem o financeiro",
    SQL08X,
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;\n  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;\n  if p_channel",
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;\n  if v_alert.status not in ('open', 'snoozed') then raise exception 'alert_closed'; end if;\n  if p_channel",
  ],
  [
    "K09 save_alert_settings aceita o admin",
    SQL08X,
    "array['owner']::public.academy_role[]);\n  if p_settings is null",
    "array['owner', 'admin']::public.academy_role[]);\n  if p_settings is null",
  ],
  [
    "K10 save_message_template aceita o admin",
    SQL08X,
    "array['owner']::public.academy_role[]);\n  if p_kind is null",
    "array['owner', 'admin']::public.academy_role[]);\n  if p_kind is null",
  ],
  [
    "K11 set_contact_opt_out aceita o financeiro",
    // Em vigor desde 20261230000300 (BD-B7: porta dos pedidos de titular).
    SQL09R,
    "perform private.require_privacy_role(v_academy, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_privacy_role(v_academy, array['owner', 'admin', 'financial']::public.academy_role[]);",
  ],
  [
    "K12 academy_results aceita o professor",
    GUARD,
    "array['owner', 'admin']::public.academy_role[]);\n  perform private.results_check_month(p_academy_id, p_month);\n  v_today",
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  perform private.results_check_month(p_academy_id, p_month);\n  v_today",
  ],
  [
    "K13 academy_results_rows só do dono",
    GUARD,
    "array['owner', 'admin']::public.academy_role[]);\n  perform private.results_check_month(p_academy_id, p_month);\n  if p_metric",
    "array['owner']::public.academy_role[]);\n  perform private.results_check_month(p_academy_id, p_month);\n  if p_metric",
  ],
  [
    "K14 tipo de aviso fora do app",
    SQL08A,
    "    'graduation_ready', 'certificate_pending', 'class_low_attendance')),\n  constraint alerts_subject_type",
    "    'graduation_ready', 'certificate_pending', 'class_low_attendance', 'birthday')),\n  constraint alerts_subject_type",
  ],
  [
    "K15 motivo da dispensa fora do app",
    SQL08X,
    "if p_reason is null or p_reason not in ('handled_elsewhere', 'student_notified', 'not_applicable', 'other')",
    "if p_reason is null or p_reason not in ('handled_elsewhere', 'student_notified', 'other')",
  ],
  [
    "K16 canal novo só no banco",
    SQL08A,
    "constraint alert_events_channel check (channel is null or channel in ('whatsapp', 'phone', 'in_person', 'other')),",
    "constraint alert_events_channel check (channel is null or channel in ('whatsapp', 'phone', 'in_person', 'sms', 'other')),",
  ],
  [
    "K17 modelo de mensagem para tipo sem texto no app",
    SQL08A,
    "constraint message_templates_kind check (kind in ('absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended')),",
    "constraint message_templates_kind check (kind in ('absence_short', 'absence_long', 'invoice_overdue', 'lead_unattended', 'graduation_ready')),",
  ],
  [
    'K18 "não quer mensagens" sem decisão no mapa',
    SQL08A,
    "  ('students', 'contact_opt_out', 'Não quer mensagens', true, true, 'bool', null),\n",
    "",
  ],
  [
    "K19 configurações de ações fora do mapa",
    SQL08A,
    "  ('alert_settings', 'settings', 'Configurações de ações', 'as configurações de ações'),\n",
    "",
  ],
  [
    "K21 ordem de urgência só no banco",
    SQL08X,
    "select array['absence_long', 'invoice_overdue',",
    "select array['invoice_overdue', 'absence_long',",
  ],
  [
    "K22 banco aceita o tab na nota",
    SQL08X,
    "'[\\u0001-\\u0009\\u000b-",
    "'[\\u0001-\\u0008\\u000b-",
  ],
  ["K23 banco aceita o U+2028", SQL08X, "\\u2028-\\u2029", "\\u2029"],
  [
    'K24 act_on_alert sem "mensagem enviada"',
    SQL08X,
    "'left_message', 'message_sent')\n     or char_length",
    "'left_message')\n     or char_length",
  ],
  [
    'K25 CHECK do resultado sem "mensagem enviada"',
    SQL08X,
    "check (outcome is null or outcome in ('reached', 'no_answer', 'left_message', 'message_sent'));",
    "check (outcome is null or outcome in ('reached', 'no_answer', 'left_message'));",
  ],
  [
    "K26 refresh_graduation_alerts sem o financeiro",
    SQL08X,
    "  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  select * into v_viewer from private.alert_viewer(p_academy_id);\n  if not coalesce",
    "  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  select * into v_viewer from private.alert_viewer(p_academy_id);\n  if not coalesce",
  ],
  [
    "K27 dispensa com a lista de caracteres do CRM",
    SQL08X,
    "or char_length(v_note) > 300 or private.alert_text_unsafe(v_note) then\n    raise exception 'alert_invalid_reason';",
    "or char_length(v_note) > 300 or private.has_unsafe_text(v_note, true) then\n    raise exception 'alert_invalid_reason';",
  ],
  [
    "K28 falha da rodada fora do mapa do histórico",
    SQL08X,
    "  ('alert_settings', 'last_refresh_error_at', 'Última falha da atualização dos avisos', false, false, 'datetime', null),\n",
    "",
  ],
  [
    "K29 ordem de urgência só no app",
    "src/lib/actions/domain.ts",
    '  "absence_long",\n  "invoice_overdue",\n  "lead_unattended",\n  "absence_short",',
    '  "invoice_overdue",\n  "absence_long",\n  "lead_unattended",\n  "absence_short",',
  ],
  [
    "K30 app aceita o tab na nota",
    "src/lib/actions/messages.ts",
    "  [0x0000, 0x0009],",
    "  [0x0000, 0x0008],",
  ],
  [
    'K31 app sem "mensagem enviada"',
    "src/lib/actions/domain.ts",
    'export const ALERT_OUTCOMES = ["reached", "no_answer", "left_message", "message_sent"] as const;',
    'export const ALERT_OUTCOMES = ["reached", "no_answer", "left_message"] as const;',
  ],
  [
    "K20 última atualização dos avisos no histórico",
    SQL08A,
    "('alert_settings', 'last_refreshed_at', 'Última atualização dos avisos', false, false, 'datetime', null),",
    "('alert_settings', 'last_refreshed_at', 'Última atualização dos avisos', true, true, 'datetime', null),",
  ],

  // Sprint 08b — campeonatos.
  [
    "M01 medal_board aceita o financeiro",
    GUARD,
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_year is null",
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  if p_year is null",
  ],
  [
    "M02 save_academy_championship aceita o professor",
    SQL08B,
    "array['owner', 'admin']::public.academy_role[]);\n  if p_championship_id is not null then",
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_championship_id is not null then",
  ],
  [
    "M03 archive_academy_championship só do dono",
    SQL08B,
    "array['owner', 'admin']::public.academy_role[]);\n  select c.academy_id into v_owner",
    "array['owner']::public.academy_role[]);\n  select c.academy_id into v_owner",
  ],
  [
    "M04 save_competition_entry sem o professor",
    SQL08C,
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  if p_payload is null",
    "array['owner', 'admin']::public.academy_role[]);\n  if p_payload is null",
  ],
  [
    "M05 record_competition_result aceita o financeiro",
    SQL08C,
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);\n  if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;\n  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, true);\n  select * into v_championship",
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, false);\n  if not private.competition_can_manage(p_academy_id, v_entry.student_id) then raise exception 'forbidden'; end if;\n  v_entry := private.competition_entry_row(p_academy_id, p_entry_id, true);\n  select * into v_championship",
  ],
  [
    "M06 RLS do evento da academia com o financeiro",
    SQL08B,
    "private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "M07 catálogo lido pela conta do portal",
    SQL08B,
    "(academy_id is null and (private.is_team_member() or private.is_platform_admin()))",
    "(academy_id is null)",
  ],
  [
    "M08 catálogo escrito sem conferir a plataforma",
    SQL08B,
    "if not private.is_platform_admin() then raise exception 'forbidden'; end if;\n  if p_championship_id is not null then",
    "if p_championship_id is not null then",
  ],
  [
    "M09 portal de campeonatos sem conferir a conta",
    SQL08C,
    "v_academy uuid := private.portal_resolve(p_slug, p_student_id);",
    "v_academy uuid := (select a.id from public.academies a where a.slug = p_slug);",
  ],
  [
    "M10 professor com matrícula futura",
    SQL08B,
    "        and e.starts_on <= private.today_in(p_academy_id)\n",
    "",
  ],
  [
    "M11 UF a mais no CHECK dos campeonatos",
    SQL08B,
    "constraint championships_state check (state in ('AC','AL',",
    "constraint championships_state check (state in ('XX','AC','AL',",
  ],
  [
    "M12 CHECK do link fora da função única",
    SQL08B,
    "constraint championships_official_url check (private.is_safe_official_url(official_url))",
    "constraint championships_official_url check (official_url ~ '^https://')",
  ],
  [
    "M13 RPC confere o link com outra regra",
    SQL08C,
    "if not coalesce(private.is_safe_official_url(r.official_url), false) then",
    "if r.official_url !~ '^https://' then",
  ],
  [
    "M14 chave de erro dos campeonatos sem tradução",
    ERRORS,
    '  competition_result_too_early:\n    "O resultado só pode ser registrado a partir do dia de início do campeonato.",\n',
    "",
  ],
  [
    "M15 app mostra campeonatos ao financeiro",
    ROLES,
    "seeChampionships: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "seeChampionships: (r: AcademyRole) => EVERY_ROLE.includes(r),",
  ],
  [
    "M16 app: evento da academia só do dono",
    ROLES,
    "manageAcademyChampionships: (r: AcademyRole) => MANAGERS.includes(r),",
    'manageAcademyChampionships: (r: AcademyRole) => r === "owner",',
  ],
  [
    "M17 app: professor sem atletas e resultados",
    ROLES,
    "manageCompetitionEntries: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "manageCompetitionEntries: (r: AcademyRole) => MANAGERS.includes(r),",
  ],
  [
    "M18 campeonatos fora do mapa do histórico",
    SQL08B,
    "  ('championships', 'settings', 'Campeonato', 'um campeonato'),\n",
    "",
  ],
  [
    "M19 nota do resultado aparece no histórico",
    SQL08B,
    "('competition_results', 'notes', 'Observações', false, true, 'text', null);",
    "('competition_results', 'notes', 'Observações', true, true, 'text', null);",
  ],
  [
    "M20 divisão de peso sem decisão no mapa",
    SQL08B,
    "  ('competition_entries', 'weight_division', 'Divisão de peso', true, true, 'text', null),\n",
    "",
  ],
  [
    "M21 colocação sem rótulo no histórico",
    SQL08B,
    "  ('competition_placement', 'disqualified', 'Desclassificado'),\n",
    "",
  ],

  // Correções das revisões da 08b (20261229000300).
  ["M22 SQL: caracteres sem U+200B a U+200F", SQL08C, "\\u200b-\\u200f", ""],
  [
    "M23 app: caracteres sem U+200B a U+200F",
    "src/lib/championships/domain.ts",
    "  [0x200b, 0x200f],\n",
    "",
  ],
  [
    "M24 app: largura total sem o ９",
    "src/lib/championships/domain.ts",
    "[0xff10, 0xff19] as const",
    "[0xff10, 0xff18] as const",
  ],
  ["M25 SQL: peso medido sem pound", SQL08C, "|libra|pound)", "|libra)"],
  [
    "M26 app: peso medido sem pound",
    "src/lib/championships/domain.ts",
    '"libra", "pound"] as const',
    '"libra"] as const',
  ],
  ["M27 SQL: peso medido sem NFKC", SQL08C, "normalize(p_text, NFKC) ~*", "p_text ~*"],
  [
    "M28 CHECK do peso sem a função do peso medido",
    SQL08C,
    "\n         and not private.has_measured_weight(weight_division)",
    "",
  ],
  [
    "M29 CHECK do peso sem a lista de caracteres",
    SQL08C,
    "\n         and not private.championship_text_unsafe(weight_division, false)",
    "",
  ],
  [
    "M30 nome do evento com a lista do CRM",
    SQL08C,
    "or private.championship_text_unsafe(r.name, false)",
    "or private.has_unsafe_text(r.name, false)",
  ],
  [
    "M31 nota do resultado com a lista das notas da 08a",
    SQL08C,
    "private.championship_text_unsafe(v_notes, true)",
    "private.alert_text_unsafe(v_notes)",
  ],
  [
    "M32 inscrição sem conferir o peso medido na RPC",
    SQL08C,
    "\n     or private.has_measured_weight(v_weight)",
    "",
  ],
  [
    "M33 catálogo lido pelo financeiro (is_team_member)",
    SQL08C,
    "and m.role in ('owner', 'admin', 'instructor'));",
    "and m.role in ('owner', 'admin', 'instructor', 'financial'));",
  ],
  [
    "M34 candidatos sem o filtro do professor",
    GUARD,
    "\n    and private.competition_can_manage(p_academy_id, s.id)",
    "",
  ],
  [
    "M35 candidatos com aluno inativo",
    GUARD,
    "s.status::text = any ('{experimental,active,on_leave}'::text[])",
    "s.status::text = any ('{experimental,active,on_leave,inactive}'::text[])",
  ],
  [
    "M36 candidatos com aluno arquivado",
    GUARD,
    "where s.academy_id = p_academy_id and s.archived_at is null",
    "where s.academy_id = p_academy_id",
  ],
  [
    "M37 candidatos para o financeiro",
    GUARD,
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  select * into v_championship from public.championships c\n  where c.id = p_championship_id",
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  select * into v_championship from public.championships c\n  where c.id = p_championship_id",
  ],
  [
    "M38 chave championship_has_results sem tradução",
    ERRORS,
    '  championship_has_results:\n    "Este campeonato já tem resultados lançados: ele não pode ser cancelado nem ter o início mudado para depois de hoje. Para isso, apague os resultados antes.",\n',
    "",
  ],
  // Sprint 09a: cobrança da BeltFlow e o guarda de escrita da academia suspensa.
  [
    "M39 require_role sem o guarda",
    GUARD,
    "  perform private.require_writable_academy(p_academy_id);\n  return v_role;",
    "  return v_role;",
  ],
  [
    "M40 guarda antes do papel (revela a suspensão a quem não é da academia)",
    GUARD,
    "  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;\n  -- Sprint 09a: academia suspensa é somente leitura (as leituras usam private.require_read_role).\n  perform private.require_writable_academy(p_academy_id);",
    "  perform private.require_writable_academy(p_academy_id);\n  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;",
  ],
  [
    "M41 guarda que não olha a situação",
    SQL09A,
    "if exists (select 1 from public.academies a where a.id = p_academy_id and a.status = 'suspended') then",
    "if exists (select 1 from public.academies a where a.id = p_academy_id and a.status = 'active') then",
  ],
  [
    "M42 aceitar convite de equipe sem o guarda",
    SQLACC,
    "  perform private.require_writable_academy(v_inv.academy_id);\n\n  select * into v_existing",
    "\n  select * into v_existing",
  ],
  [
    "M43 convidar sem o guarda",
    SQLACC,
    "  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;\n  perform private.require_writable_academy(p_academy_id);\n  -- Sprint 10a",
    "  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;\n  -- Sprint 10a",
  ],
  [
    "M44 nome da academia sem o guarda (policy)",
    GUARD,
    "  using (case when private.has_academy_role(id, array['owner', 'admin']::public.academy_role[])\n              then private.require_writable_academy(id) else false end)",
    "  using (private.has_academy_role(id, array['owner', 'admin']::public.academy_role[]))",
  ],
  [
    "M45 foto do aluno sem o guarda (Storage)",
    GUARD,
    "              and case when private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])\n                       then private.require_writable_academy(private.photo_academy(name)) else false end\n              and private.photo_student_exists(name));",
    "              and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])\n              and private.photo_student_exists(name));",
  ],
  [
    "M46 escrita pela porta de leitura (plano de mensalidade)",
    SQL05R,
    "  v_plan public.membership_plans;\nbegin\n  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);",
    "  v_plan public.membership_plans;\nbegin\n  perform private.require_read_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);",
  ],
  [
    "M47 porta de leitura com o guarda",
    SQL09A,
    "  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;\n  return v_role;\nend;\n$$;\n\n-- Porta da plataforma",
    "  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;\n  perform private.require_writable_academy(p_academy_id);\n  return v_role;\nend;\n$$;\n\n-- Porta da plataforma",
  ],
  [
    "M48 assinatura lida pelo admin",
    // Em vigor desde 20270101003100 (recriada com os R$ 100 da personalização).
    SQLEXTRA,
    "  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);\n  return query\n  select pl.code",
    "  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  return query\n  select pl.code",
  ],
  [
    "M49 faixa de aviso sem o financeiro",
    // Em vigor desde 20261230000300 (recriada com support_contact).
    SQL09R,
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  select * into v_sub",
    "array['owner', 'admin', 'instructor']::public.academy_role[]);\n  select * into v_sub",
  ],
  [
    "M50 SELECT direto nas faturas da BeltFlow",
    SQL09A,
    "alter table public.platform_settings enable row level security;",
    "alter table public.platform_settings enable row level security;\ngrant select on public.platform_invoices to authenticated;",
  ],
  [
    "M51 rótulo da situação diferente do app",
    SQL09A,
    "('platform_subscription_status', 'active', 'Em dia'),",
    "('platform_subscription_status', 'active', 'Ativa'),",
  ],
  [
    "M52 situação nova no CHECK sem rótulo",
    SQL09A,
    "check (stored_status in ('pilot', 'trial', 'active', 'suspended', 'cancelled'))",
    "check (stored_status in ('pilot', 'trial', 'active', 'suspended', 'cancelled', 'frozen'))",
  ],
  [
    "M53 referência do pagamento à mostra no histórico",
    SQL09A,
    "('platform_payments', 'reference', 'Referência', false, true, 'text', null),",
    "('platform_payments', 'reference', 'Referência', true, true, 'text', null),",
  ],
  [
    "M54 coluna da assinatura fora do mapa do histórico",
    SQL09A,
    "  ('platform_subscriptions', 'grace_days', 'Carência (dias)', true, true, 'number', null),\n",
    "",
  ],
  [
    "M55 forma de pagamento com outro rótulo",
    SQL09A,
    "('platform_payment_method', 'transfer', 'Transferência'),",
    "('platform_payment_method', 'transfer', 'TED'),",
  ],
  // Correções das revisões da 09a (20261230000300_billing_review_fixes.sql).
  [
    "M56 desfazer o vínculo do responsável aceita o professor",
    SQL09R,
    "perform private.require_privacy_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_privacy_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "M57 função comum pela porta de titular (escapa do guarda)",
    SQL05R,
    "  v_plan public.membership_plans;\nbegin\n  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);",
    "  v_plan public.membership_plans;\nbegin\n  perform private.require_privacy_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);",
  ],
  [
    "M58 rótulo do motivo da suspensão diferente do app",
    SQL09R,
    "('platform_suspended_reason', 'non_payment', 'Falta de pagamento'),",
    "('platform_suspended_reason', 'non_payment', 'Inadimplência'),",
  ],
  [
    "M59 motivo da suspensão em texto cru no histórico",
    SQL09R,
    "('platform_subscriptions', 'suspended_reason', 'Motivo da suspensão', true, true, 'enum', 'platform_suspended_reason'),",
    "('platform_subscriptions', 'suspended_reason', 'Motivo da suspensão', true, true, 'text', null),",
  ],
  [
    "M60 prévia das faturas sem checar a plataforma",
    SQLEXTRA,
    "  perform private.require_platform_admin();\n  v_period := private.platform_check_period(p_period);\n  return query",
    "  v_period := private.platform_check_period(p_period);\n  return query",
  ],
  [
    "M61 porta de titular com o guarda da suspensa",
    SQL09R,
    "  return v_role;\nend;\n$$;\n\n-- -----------------------------------------------------------------------------\n-- 6. Escrita da plataforma",
    "  perform private.require_writable_academy(p_academy_id);\n  return v_role;\nend;\n$$;\n\n-- -----------------------------------------------------------------------------\n-- 6. Escrita da plataforma",
  ],
  // Sprint 10a (20261231000100_pilot_readiness.sql): papéis das RPCs novas (espelho de can.*), a
  // plataforma fora da matriz, a porta de leitura usada para gravar, o guarda e o mapa do histórico.
  [
    "M62 o professor importa alunos",
    SQL10DI,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
    "perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  -- A ciência",
  ],
  [
    "M63 o professor vê os primeiros passos",
    SQL10A,
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  v_dismissed",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  v_dismissed",
  ],
  [
    "M64 o financeiro não lê as próprias mensagens",
    SQL10A,
    "  perform private.require_read_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  return query",
    "  perform private.require_read_role(p_academy_id,\n    array['owner', 'admin', 'instructor']::public.academy_role[]);\n  return query",
  ],
  [
    "M65 lista de mensagens da plataforma sem a plataforma",
    SQL10F,
    "  perform private.require_platform_admin();\n  if p_status is not null and",
    "  if p_status is not null and",
  ],
  [
    "M66 situação da mensagem pela matriz da academia",
    SQL10A,
    "  perform private.require_platform_admin();\n  if p_status is null or",
    "  perform private.require_read_role(p_id, array['owner']::public.academy_role[]);\n  if p_status is null or",
  ],
  [
    "M67 dispensar os passos pela porta de leitura",
    SQL10A,
    "perform private.require_unguarded_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  insert into",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  insert into",
  ],
  [
    "M68 importar sem o guarda da suspensa",
    SQL10DI,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
    "perform private.require_unguarded_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
  ],
  [
    "M69 histórico mostra quem importou",
    SQL10A,
    "('student_imports', 'created_by', 'Importada por', false, false, 'text', null),",
    "('student_imports', 'created_by', 'Importada por', true, true, 'text', null),",
  ],
  [
    "M70 coluna da exportação sem decisão no mapa",
    SQL10A,
    "  ('data_exports', 'exported_by', 'Exportada por', false, false, 'text', null),\n  ('data_exports', 'exported_at', 'Exportada em', true, true, 'datetime', null);",
    "  ('data_exports', 'exported_by', 'Exportada por', false, false, 'text', null);",
  ],
  [
    "M71 exportação fora do mapa do histórico",
    SQL10A,
    "  ('student_imports', 'students', 'Importação de planilha', 'uma importação de planilha'),\n  ('data_exports', 'settings', 'Exportação dos dados', 'uma exportação dos dados da academia');",
    "  ('student_imports', 'students', 'Importação de planilha', 'uma importação de planilha');",
  ],
  [
    "M72 importação com um tipo fora do filtro",
    SQL10A,
    "('student_imports', 'students', 'Importação de planilha'",
    "('student_imports', 'imports', 'Importação de planilha'",
  ],
  // Coordenador da 10a: o espelho passou a ler a porta private.require_unguarded_role; abrir a
  // exportação ao admin tem de ser pego pela comparação com can.exportAcademyData.
  [
    "M73 o admin exporta os dados da academia",
    SQLDAYS,
    "perform private.require_unguarded_role(p_academy_id, array['owner']::public.academy_role[]);",
    "perform private.require_unguarded_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
  ],
  // Correções das revisões da 10a (20261231000200_pilot_review_fixes.sql): a versão em vigor de
  // import_students, send_support_message e platform_support_messages.
  [
    "M74 o financeiro não manda mensagem (versão em vigor)",
    SQL10F,
    "  perform private.require_unguarded_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  -- BD-B7",
    "  perform private.require_unguarded_role(p_academy_id,\n    array['owner', 'admin', 'instructor']::public.academy_role[]);\n  -- BD-B7",
  ],
  [
    "M75 mensagem pela porta de leitura (versão em vigor)",
    SQL10F,
    "  perform private.require_unguarded_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  -- BD-B7",
    "  perform private.require_read_role(p_academy_id,\n    array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);\n  -- BD-B7",
  ],
  [
    "M76 lista da plataforma pela matriz da academia",
    SQL10F,
    "  perform private.require_platform_admin();\n  if p_status is not null and",
    "  perform private.require_read_role(null, array['owner']::public.academy_role[]);\n  if p_status is not null and",
  ],
  [
    "M77 importar pela porta de leitura",
    SQL10DI,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
  ],
  [
    "M78 chave nova da importação sem tradução",
    SQL10DI,
    "then raise exception 'import_too_large'; end if;",
    "then raise exception 'import_body_too_big'; end if;",
  ],
  [
    "M79 o admin importa sem poder (só o dono)",
    SQL10DI,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  -- A ciência",
    "perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);\n  -- A ciência",
  ],
  // Sprint 10c (D-10c-1): a data retroativa da matrícula, no banco e no app.
  [
    "M80 o professor usa a data retroativa",
    SQL10CR,
    "if v_role not in ('owner', 'admin') then raise",
    "if v_role not in ('owner', 'admin', 'instructor') then raise",
  ],
  ["M81 prazo de 29 dias no banco", SQL10CR, "v_start < v_today - 30", "v_start < v_today - 29"],
  [
    "M82 o app oferece a data retroativa ao professor",
    ROLES,
    "backdateEnrollments: (r: AcademyRole) => MANAGERS.includes(r),",
    "backdateEnrollments: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
  ],
  [
    "M83 prazo de 31 dias na tela",
    DOMAIN,
    "export const ENROLLMENT_BACKDATE_DAYS = 30;",
    "export const ENROLLMENT_BACKDATE_DAYS = 31;",
  ],
  // Sprint 19b: dias sem aula, ausência combinada e as leituras novas.
  [
    "N13 o professor registra dia sem aula",
    SQLDAYS,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  v_today := private.today_in(p_academy_id);\n  if p_starts_on",
    "perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);\n  v_today := private.today_in(p_academy_id);\n  if p_starts_on",
  ],
  [
    "N14 o financeiro lê a ausência combinada",
    SQLDAYS,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.is_academy_member(academy_id));",
  ],
  [
    "N15 o motivo do dia sem aula aparece no histórico",
    SQLDAYS,
    "('no_class_periods', 'reason', 'Motivo', false, true, 'text', null),",
    "('no_class_periods', 'reason', 'Motivo', true, true, 'text', null),",
  ],
  [
    "N16 chave nova sem tradução",
    SQLDAYS,
    "raise exception 'planned_absence_date';",
    "raise exception 'planned_absence_day';",
  ],
  [
    "N17 o professor vê quem ainda não veio",
    SQLABS,
    "perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "N18 o financeiro vê quem vem para a experimental",
    SQLREADS,
    "perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);",
    "perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);",
  ],
  // Sprint 19c: o professor que dá baixa em pagamentos.
  [
    "N20 registrar não confere a marca",
    SQLRECV,
    "  perform private.require_payment_mark(v_inv.academy_id, v_role);\n  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.\n  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;\n  -- A espera na fila pode ser longa: o papel e a marca valem os de agora, e não os de quando ele enviou.\n  v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);\n  perform private.require_payment_mark(v_inv.academy_id, v_role);\n",
    "  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.\n  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;\n  -- A espera na fila pode ser longa: o papel e a marca valem os de agora, e não os de quando ele enviou.\n  v_role := private.require_role(v_inv.academy_id, array['owner', 'financial', 'instructor']::public.academy_role[]);\n",
  ],
  [
    "N21 a marca errada abre o recebimento",
    SQLRECV,
    "private.has_permission(p_academy_id, 'payments.record')",
    "private.has_permission(p_academy_id, 'graduation.approve')",
  ],
  [
    "N22 a tela deixa todo professor receber",
    ROLES,
    'return role !== "instructor" || permissions.includes(PAYMENTS_RECORD);',
    "return true;",
  ],
  [
    "N23 o administrador libera o professor",
    SQLRECV,
    "perform private.require_role(v_m.academy_id, array['owner']::public.academy_role[]);\n  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;\n  if v_m.status <> 'active' or v_m.role <> 'instructor' or p_allowed",
    "perform private.require_role(v_m.academy_id, array['owner', 'admin']::public.academy_role[]);\n  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;\n  if v_m.status <> 'active' or v_m.role <> 'instructor' or p_allowed",
  ],
  [
    "N19 a tela mostra o dia sem aula para o professor editar",
    ROLES,
    "manageNoClassDays: (r: AcademyRole) => MANAGERS.includes(r),",
    "manageNoClassDays: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
  ],
];

function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), "beltflow-mutations-"));
  for (const item of [
    "src",
    "supabase/migrations",
    "tests/unit/db-mirror.test.ts",
    "tests/unit/audit-map.test.ts",
    "vitest.config.mts",
    "tests/shift-clock.ts",
    "package.json",
  ]) {
    cpSync(path.join(ROOT, item), path.join(dir, item), { recursive: true });
  }
  // "junction" funciona no Windows sem permissão de administrador; nos outros sistemas é ignorado.
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
  return dir;
}

function runMirror(dir) {
  const report = path.join(dir, "mirror-report.json");
  if (existsSync(report)) rmSync(report);
  const vitest = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");
  spawnSync(
    process.execPath,
    [
      vitest,
      "run",
      "tests/unit/db-mirror.test.ts",
      "tests/unit/audit-map.test.ts",
      "--reporter=json",
      `--outputFile=${report}`,
    ],
    { cwd: dir, encoding: "utf8" },
  );
  if (!existsSync(report)) return { failed: null, names: [] };
  const result = JSON.parse(readFileSync(report, "utf8"));
  const names = result.testResults.flatMap((file) =>
    file.assertionResults.filter((test) => test.status === "failed").map((test) => test.title),
  );
  const suiteError = result.testResults.some(
    (file) => file.status === "failed" && file.assertionResults.length === 0,
  );
  return { failed: suiteError ? Math.max(1, result.numFailedTests) : result.numFailedTests, names };
}

for (const file of MIGRATIONS)
  if (!existsSync(path.join(ROOT, file))) {
    console.error(`A migration ${file} não existe: atualize a lista MIGRATIONS.`);
    process.exit(1);
  }

// --shard=2/6 roda só a segunda de seis partes: cada processo tem a sua cópia.
const shard = process.argv.find((a) => a.startsWith("--shard="))?.match(/^--shard=(\d+)\/(\d+)$/);
const SELECTED = shard
  ? MUTATIONS.filter((_, i) => i % Number(shard[2]) === Number(shard[1]) - 1)
  : MUTATIONS;

const dir = sandbox();
let problems = 0;
try {
  const baseline = runMirror(dir);
  if (baseline.failed !== 0) {
    console.error(`O db-mirror já falha sem mutação (${baseline.failed}): corrija antes de medir.`);
    process.exitCode = 1;
  } else {
    for (const [name, file, find, replace] of SELECTED) {
      const target = path.join(dir, file);
      const pristine = readFileSync(target, "utf8");
      const eol = pristine.includes("\r\n") ? "\r\n" : "\n";
      const from = find.replaceAll("\n", eol);
      const to = replace.replaceAll("\n", eol);
      const count = pristine.split(from).length - 1;
      if (count !== 1) {
        problems += 1;
        console.log(`${name.padEnd(52)} SUMIU (trecho encontrado ${count} vezes)`);
        continue;
      }
      writeFileSync(
        target,
        pristine.replace(from, () => to),
      );
      const { failed, names } = runMirror(dir);
      writeFileSync(target, pristine);
      const caught = failed !== null && failed > 0;
      if (!caught) problems += 1;
      const detail = caught ? `${failed} teste(s): ${names.slice(0, 2).join(" | ")}` : "";
      console.log(`${name.padEnd(52)} ${caught ? "PEGA" : "ESCAPOU"} ${detail}`.slice(0, 220));
    }
    console.log(`\n${SELECTED.length} mutações; ${problems} escaparam ou sumiram.`);
    if (problems > 0) process.exitCode = 1;
  }
} finally {
  // Primeiro desfaz o link para o node_modules (sem segui-lo); só então apaga a cópia. Se o link
  // não sair, a cópia fica onde está: nunca uma remoção recursiva com o link no caminho.
  const link = path.join(dir, "node_modules");
  try {
    unlinkSync(link);
  } catch {
    try {
      rmdirSync(link);
    } catch {
      // segue para a checagem abaixo
    }
  }
  if (existsSync(link)) {
    console.error(`Não consegui desfazer o link ${link}; apague ${dir} à mão.`);
    process.exitCode = 1;
  } else {
    rmSync(dir, { recursive: true, force: true });
  }
}
