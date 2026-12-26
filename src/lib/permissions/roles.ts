import { ALERT_KINDS, type AlertKind } from "@/lib/actions/domain";
import { type SessionStatus, sessionWindowEndsAt } from "@/lib/classes/domain";
import type { Database } from "@/types/database";

export type AcademyRole = Database["public"]["Enums"]["academy_role"];
export type MembershipStatus = Database["public"]["Enums"]["membership_status"];

export const ROLE_LABELS: Record<AcademyRole, string> = {
  owner: "Dono / Mestre",
  admin: "Administrador",
  instructor: "Professor",
  financial: "Financeiro",
};

export const STATUS_LABELS: Record<MembershipStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  removed: "Removido",
};

/**
 * Espelho de private.can_manage_role (SQL). O banco é a fonte de verdade;
 * esta função só decide o que a interface oferece. Testado em tests/unit.
 */
export function canManageRole(actor: AcademyRole, target: AcademyRole): boolean {
  switch (actor) {
    case "owner":
      return target === "admin" || target === "instructor" || target === "financial";
    case "admin":
      return target === "instructor" || target === "financial";
    default:
      return false;
  }
}

export function assignableRoles(actor: AcademyRole): AcademyRole[] {
  return (["admin", "instructor", "financial"] as const).filter((r) => canManageRole(actor, r));
}

export function canManageTeam(actor: AcademyRole): boolean {
  return assignableRoles(actor).length > 0;
}

// ---------------------------------------------------------------------------
// Sprint 02 — alunos, responsáveis, professores e configurações.
// Espelho das checagens das RPCs (supabase/migrations/20261219000100_students.sql).
// ---------------------------------------------------------------------------
export type StudentStatus = Database["public"]["Enums"]["student_status"];

const STAFF_WRITERS: AcademyRole[] = ["owner", "admin", "instructor"];
const MANAGERS: AcademyRole[] = ["owner", "admin"];
const EVERY_ROLE: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
/** Sprint 05 (D-S5-5): dono, admin e financeiro leem; só dono e financeiro gravam. */
const FINANCE_READERS: AcademyRole[] = ["owner", "admin", "financial"];
const FINANCE_WRITERS: AcademyRole[] = ["owner", "financial"];

export const can = {
  editStudents: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeNotes: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seePhotos: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  archiveStudents: (r: AcademyRole) => MANAGERS.includes(r),
  editGuardians: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  linkGuardians: (r: AcademyRole) => MANAGERS.includes(r),
  manageInstructors: (r: AcademyRole) => MANAGERS.includes(r),
  editSettings: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 03 (turmas e chamada): RPCs de cada permissão no bloco do fim do arquivo.
  manageClasses: (r: AcademyRole) => MANAGERS.includes(r),
  manageEnrollments: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  // Sprint 10c (D-10c-1): matrícula com data anterior a hoje, até 30 dias. O professor matricula a
  // partir de hoje (manageEnrollments).
  backdateEnrollments: (r: AcademyRole) => MANAGERS.includes(r),
  takeAttendance: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeAttendanceDetails: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeAttendanceRate: (r: AcademyRole) => EVERY_ROLE.includes(r),
  // Sprint 04 (graduação): RPCs e RLS de cada permissão no bloco do fim do arquivo.
  seeCurrentBelt: (r: AcademyRole) => EVERY_ROLE.includes(r),
  seeGraduation: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  manageGraduationRules: (r: AcademyRole) => r === "owner",
  grantGraduationApproval: (r: AcademyRole) => r === "owner",
  /**
   * Só o PORTÃO DO PAPEL das RPCs de aprovação (dono e professor). Nunca decide sozinho: o professor
   * precisa da marca "graduation.approve". Use canApproveGraduation e canVoidGraduation; um teste
   * estático falha se este nome aparecer fora deste arquivo e do db-mirror.
   */
  graduationApproverRole: (r: AcademyRole) => r === "owner" || r === "instructor",
  // Sprint 05 (mensalidades): RPCs e RLS no bloco do fim do arquivo.
  seeFinance: (r: AcademyRole) => FINANCE_READERS.includes(r),
  manageFinance: (r: AcademyRole) => FINANCE_WRITERS.includes(r),
  // Sprint 19c: ligar e desligar "Registra pagamentos" de um professor (set_payment_recorder).
  grantPaymentRecording: (r: AcademyRole) => r === "owner",
  /**
   * Só o PORTÃO DO PAPEL de quem recebe pagamento. Nunca decide sozinho: o professor precisa da marca
   * "payments.record". Use canRecordPayments.
   */
  paymentRecorderRole: (r: AcademyRole) => FINANCE_WRITERS.includes(r) || r === "instructor",
  // Sprint 06a (certificados): RPCs, RLS e Storage no bloco do fim do arquivo.
  seeCertificates: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  seeCertificateSettings: (r: AcademyRole) => MANAGERS.includes(r),
  editCertificateSettings: (r: AcademyRole) => r === "owner",
  // Sprint 06b (histórico de alterações): só o dono (D-S6-4). RPCs no bloco do fim do arquivo.
  seeAudit: (r: AcademyRole) => r === "owner",
  // Sprint 07a (portal do aluno e do responsável): RPCs e RLS no bloco do fim do arquivo.
  managePortalAccess: (r: AcademyRole) => MANAGERS.includes(r),
  seePortalAccess: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  verifyGuardianLink: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 07b (CRM de interessados e site da academia): RPCs no bloco do fim do arquivo.
  seeLeads: (r: AcademyRole) => MANAGERS.includes(r),
  manageLeads: (r: AcademyRole) => MANAGERS.includes(r),
  deleteLead: (r: AcademyRole) => r === "owner",
  showOnSite: (r: AcademyRole) => MANAGERS.includes(r),
  publishSite: (r: AcademyRole) => r === "owner",
  /** A aparência do aplicativo (Sprint 20a): a BeltFlow prepara, e só o dono aprova (approve_academy_app_look). */
  approveAppLook: (r: AcademyRole) => r === "owner",
  // Sprint 08a (ações e resultados): RPCs no bloco do fim do arquivo. Quais avisos cada papel vê
  // é alertKindsFor (abaixo), espelho de private.alert_kinds_for.
  seeActions: (r: AcademyRole) => EVERY_ROLE.includes(r),
  configureActions: (r: AcademyRole) => r === "owner",
  seeResults: (r: AcademyRole) => MANAGERS.includes(r),
  setContactOptOut: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 08b (campeonatos): RPCs e RLS no bloco do fim do arquivo. O professor só mexe nos
  // alunos das turmas dele (conferido no banco, private.competition_can_manage).
  seeChampionships: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  manageAcademyChampionships: (r: AcademyRole) => MANAGERS.includes(r),
  manageCompetitionEntries: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  // Sprint 09a (assinatura da academia com a BeltFlow): RPCs no bloco do fim do arquivo.
  seeAcademySubscription: (r: AcademyRole) => r === "owner",
  seeBillingBanner: (r: AcademyRole) => EVERY_ROLE.includes(r),
  // Sprint 10a (pronto para o piloto): RPCs no bloco do fim do arquivo.
  importStudents: (r: AcademyRole) => MANAGERS.includes(r),
  exportAcademyData: (r: AcademyRole) => r === "owner",
  sendSupportMessage: (r: AcademyRole) => EVERY_ROLE.includes(r),
  seeOnboarding: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 12 (D-S12-2): save_reported_baseline, clear_reported_baseline e a leitura da tabela (RLS).
  editReportedBaseline: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 14 (M2): save_announcement e withdraw_announcement; a leitura é da equipe inteira (RLS).
  manageAnnouncements: (r: AcademyRole) => MANAGERS.includes(r),
  seeAnnouncements: (r: AcademyRole) => EVERY_ROLE.includes(r),
  // Sprint 19b: add_no_class_days e remove_no_class_days; a leitura é da equipe inteira (RLS).
  manageNoClassDays: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 19b: set_planned_absence, clear_planned_absence e a leitura da tabela (RLS). O financeiro, não.
  managePlannedAbsence: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  // Sprint 19b (T5): class_day_trials, só o nome e a idade de quem vem para a experimental.
  seeDayTrials: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  // Sprint 19b: absent_all_sessions, quem faltou a todas as aulas do período. Sem dinheiro.
  seeAbsentAll: (r: AcademyRole) => STAFF_WRITERS.includes(r),
  // Sprint 15 (D-S15-3): a lista "Ainda não vieram", nas Ações. Desde a Sprint 19b, never_came_students.
  seeNeverCame: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 18: os Ativos sem turma ou sem plano e os menores sem responsável legal, na Visão geral e em Alunos. Sem RPC: ver o fim do arquivo.
  seeToComplete: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 20b: notice_settings, set_notice_setting e notice_reach (quem tem o aplicativo). A lista de quem atrasou,
  // overdue_students, é de paymentRecorderRole: use canRecordPayments.
  manageNotices: (r: AcademyRole) => MANAGERS.includes(r),
  // Sprint 20c: send_student_message, withdraw_student_message, student_message_readers e a leitura da tabela (RLS). O
  // professor só retira o que ele mesmo escreveu.
  writeStudentMessages: (r: AcademyRole) => STAFF_WRITERS.includes(r),
};

/** Status para os quais o papel pode mudar um aluno que está em `from`. */
export function allowedStatusTargets(role: AcademyRole, from: StudentStatus): StudentStatus[] {
  if (!can.editStudents(role)) return [];
  const all: StudentStatus[] = ["experimental", "active", "on_leave", "inactive", "cancelled"];
  return all.filter((to) => {
    if (to === from) return false;
    if (role === "instructor" && (to === "cancelled" || from === "cancelled")) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Sprint 03 — turmas, grade, matrícula na turma, chamada e frequência.
// Espelho das checagens das RPCs e da RLS
// (supabase/migrations/20261220000100_classes_attendance.sql):
//   manageClasses         save_class, set_class_archived              dono, admin
//   manageEnrollments     enroll_student, unenroll_student            dono, admin, professor (D-S3-2)
//   backdateEnrollments   enroll_student com p_starts_on antes de hoje  dono, admin (D-10c-1)
//   takeAttendance        open_session, record_attendance,
//                         close_session, cancel_session, reopen_session,
//                         set_session_instructor                      dono, admin, professor
//   seeAttendanceDetails  RLS attendance_select                       dono, admin, professor (D-S3-10)
//   seeAttendanceRate     student_attendance_summary                  todos os papéis (D-S3-10); o
//                         financeiro só os últimos 30 dias até hoje (canChooseAttendancePeriod)
// ---------------------------------------------------------------------------

/** O que canEditSession precisa saber da aula (colunas de class_sessions). */
export type EditableSession = {
  startsAt: string | Date;
  durationMinutes: number;
  status: SessionStatus;
};

/**
 * O papel pode mexer na chamada desta aula agora (registrar ou corrigir presenças, fechar,
 * trocar o professor)? Aula cancelada não aceita chamada. Dono e admin mexem a qualquer
 * tempo; o professor só até 72 h depois do FIM da aula, inclusive (private.session_window_open,
 * D-S3-4), com a aula aberta ou já fechada. O banco confere de novo: isto só decide o que a
 * interface oferece.
 */
export function canEditSession(
  role: AcademyRole,
  session: EditableSession,
  now: Date = new Date(),
): boolean {
  if (session.status === "cancelled" || !can.takeAttendance(role)) return false;
  if (MANAGERS.includes(role)) return true;
  return now.getTime() <= sessionWindowEndsAt(session.startsAt, session.durationMinutes).getTime();
}

/**
 * O papel escolhe o período de student_attendance_summary? Quem vê o detalhe das presenças
 * (dono, admin e professor) pede qualquer período de até 366 dias. Quem só vê o percentual (o
 * financeiro, D-S3-10) recebe apenas lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS): outro período
 * dá `forbidden`. Com o período à escolha (um dia só, ou janelas de 30 dias que deslizam), as
 * contagens remontariam a chamada dia a dia.
 */
export function canChooseAttendancePeriod(role: AcademyRole): boolean {
  return can.seeAttendanceDetails(role);
}

// ---------------------------------------------------------------------------
// Sprint 04 — graduação. Espelho das checagens das RPCs e da RLS
// (supabase/migrations/20261221000100_graduation.sql):
//   seeCurrentBelt           student_belts                                todos os papéis (D-S4-13)
//   seeGraduation            graduation_eligibility; RLS de belt_systems,
//                            belt_levels, graduations e student_ranks     dono, admin, professor
//   manageGraduationRules    save_belt_system                             dono (D-S4-2)
//   grantGraduationApproval  set_graduation_approver                      dono (D-S4-2)
//   graduationApproverRole   confirm_starting_belt, approve_graduation,
//                            void_graduation e, na Sprint 10d,
//                            starting_belt_queue e confirm_starting_belts
//                            (portão do papel)                            dono, professor; o professor
//                            só com a marca (canApproveGraduation, D-S4-1)
// A ficha de professor com faixa (D-S4-14) o banco confere à parte (approver_profile_required).
// ---------------------------------------------------------------------------

/** Permissão extra do vínculo que dá poder de aprovar graduação (academy_memberships.permissions). */
export const GRADUATION_APPROVE = "graduation.approve";
/** Permissão extra do vínculo que deixa o professor dar baixa em pagamentos (academy_memberships.permissions). */
export const PAYMENTS_RECORD = "payments.record";
/** Todas as permissões extras aceitas pelo CHECK de academy_memberships.permissions. */
export const MEMBER_PERMISSIONS = [GRADUATION_APPROVE, PAYMENTS_RECORD] as const;

/** O vínculo pode confirmar faixa e aprovar graduação? Dono, ou professor com a marca. */
export function canApproveGraduation(role: AcademyRole, permissions: readonly string[]): boolean {
  if (!can.graduationApproverRole(role)) return false;
  return role === "owner" || permissions.includes(GRADUATION_APPROVE);
}

/**
 * O vínculo pode anular esta graduação (D-S4-12)? Só aprovador; o dono anula qualquer passo, o
 * professor com a marca só o que ele mesmo aprovou. O banco ainda confere que é o passo ativo mais
 * recente do aluno (graduation_not_latest).
 */
export function canVoidGraduation(
  role: AcademyRole,
  permissions: readonly string[],
  approvedBy: string,
  userId: string,
): boolean {
  if (!canApproveGraduation(role, permissions)) return false;
  return role === "owner" || approvedBy === userId;
}

// ---------------------------------------------------------------------------
// Sprint 05 — mensalidades. Espelho das RPCs e da RLS
// (supabase/migrations/20261223000100_finance.sql), D-S5-5:
//   seeFinance     RLS de membership_plans, student_subscriptions, invoices e
//                  payments; finance_summary                                  dono, admin, financeiro
//   manageFinance  update_finance_settings, save_membership_plan,
//                  set_plan_archived, subscribe_student, end_subscription,
//                  void_subscription (20270101000300), generate_invoices,
//                  cancel_invoice, reverse_payment                           dono, financeiro
// O professor não vê dinheiro, menos o que o dono liberou para receber (Sprint 19c,
// supabase/migrations/20270101002600_payment_recorders.sql):
//   grantPaymentRecording  set_payment_recorder                                dono
//   paymentRecorderRole    record_payment, find_open_invoices,
//                          my_received_payments, my_payment_receipt
//                          (portão do papel)                                   dono, financeiro; o professor
//                          só com a marca (canRecordPayments)
// ---------------------------------------------------------------------------

/** O vínculo pode registrar pagamento? Dono, financeiro, ou professor com a marca. */
export function canRecordPayments(role: AcademyRole, permissions: readonly string[]): boolean {
  if (!can.paymentRecorderRole(role)) return false;
  return role !== "instructor" || permissions.includes(PAYMENTS_RECORD);
}

/**
 * As telas "Receber" e "Recebi hoje" (Sprint 19c): só o professor com a marca. Dono e financeiro registram no
 * Financeiro, que mostra mais.
 */
export function seesReceive(role: AcademyRole, permissions: readonly string[]): boolean {
  return role === "instructor" && canRecordPayments(role, permissions);
}

// ---------------------------------------------------------------------------
// Sprint 06a — certificados de graduação. Espelho das RPCs, da RLS e do Storage
// (supabase/migrations/20261224000100_certificates.sql; contrato em
// docs/sprints/sprint-06/CONTRACT_06A.md, seção 2):
//   seeCertificates          RLS de certificates; certificate_candidates;
//                            leitura do logo (academy-assets); rotas de PDF     dono, admin, professor
//                                                                              (o financeiro não, D-S4-13)
//   seeCertificateSettings   RLS de certificate_settings; leitura do logo;
//                            rota da prévia                                     dono, admin
//   editCertificateSettings  save_certificate_settings; envio do logo           dono
//   canIssueCertificate      issue_certificate, issue_certificates_for_date     dono; professor só com
//                            (o mesmo portão de aprovar graduação)              a marca graduation.approve
//   canRevokeCertificate     revoke_certificate                                 como emitir; o professor
//                                                                              só os que ele emitiu
//   set_degree_certificates  só Super Admin (equipe BeltFlow), fora da matriz da academia.
// O banco é a fonte de verdade: estas funções só decidem o que a interface oferece.
// ---------------------------------------------------------------------------

/** O vínculo pode emitir certificado? Quem aprova graduação: o dono, ou o professor com a marca. */
export function canIssueCertificate(role: AcademyRole, permissions: readonly string[]): boolean {
  return canApproveGraduation(role, permissions);
}

/**
 * O vínculo pode cancelar este certificado? Só quem pode emitir; o dono cancela qualquer um, o
 * professor com a marca só os que ele mesmo emitiu (certificate_revoke_not_own).
 */
export function canRevokeCertificate(
  role: AcademyRole,
  permissions: readonly string[],
  issuedBy: string,
  userId: string,
): boolean {
  if (!canIssueCertificate(role, permissions)) return false;
  return role === "owner" || issuedBy === userId;
}

// ---------------------------------------------------------------------------
// Sprint 06b — histórico de alterações. Espelho das RPCs
// (supabase/migrations/20261225000100_audit_feed.sql; contrato em
// docs/sprints/sprint-06/CONTRACT_06B.md):
//   seeAudit   audit_feed, audit_actors      dono (D-S6-4)
// O audit_logs não tem SELECT direto para ninguém da academia: a leitura é só pela RPC, que monta o
// texto com o mapa de campos (negação por padrão). A Super Admin lê, pela mesma RPC com a academia
// nula, só as linhas sem academia (fora da matriz da academia).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 07a — portal do aluno e do responsável. Espelho das RPCs da equipe
// (supabase/migrations/20261226000100_portal.sql; contrato em
// docs/sprints/sprint-07/CONTRACT_07A.md; plano, seção 6):
//   managePortalAccess   create_portal_invitation, revoke_portal_invitation,
//                        revoke_portal_access                                 dono, admin (D-S7-4)
//   seePortalAccess      situação do acesso na ficha e o filtro da lista        dono, admin, professor
//   verifyGuardianLink   verify_guardian_link                                 dono, admin
// O portal NÃO usa esta matriz: a conta do aluno ou do responsável não tem membership. A porta do
// portal é requirePortal (src/lib/auth/portal.ts), e as RPCs portal_* e as do convite
// (get_portal_invitation_preview, accept_portal_invitation) conferem a própria conta no banco
// (private.portal_can_see_student, e-mail confirmado), sem private.require_role. Por isso elas
// ficam fora do RPC_PERMISSION do db-mirror, que só cobre as RPCs que exigem papel da equipe; um
// teste do db-mirror confere que nenhuma delas chama require_role.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 07b — CRM de interessados e site da academia. Espelho das RPCs da equipe
// (supabase/migrations/20261227000100_crm_site.sql; contrato em
// docs/sprints/sprint-07/CONTRACT_07B.md; plano, seção 6):
//   seeLeads      SELECT de leads e lead_events (RLS)                          dono, admin (D-S7-11)
//   manageLeads   create_lead, update_lead_stage, add_lead_event,
//                 convert_lead_to_student                                      dono, admin
//   deleteLead    delete_lead, release_spam_lead, discard_spam_leads           dono
//   showOnSite    set_class_show_on_site                                       dono, admin
//   publishSite   set_site_published                                           dono
// Fora da matriz da academia: editSite é da equipe BeltFlow (platform_save_academy_site, só
// platform_admins, D-S7-6); public_site é do anônimo (a única função do `anon`);
// submit_public_lead é só da chave de serviço (src/lib/public/lead-intake.ts, D-S7-8).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 08a — ações da academia e resultados. Espelho das RPCs
// (supabase/migrations/20261228000100_actions.sql e 20261228000200_results.sql; contrato em
// docs/sprints/sprint-08/CONTRACT_08A.md; plano, seção 6, D-S8-3):
//   seeActions        refresh_academy_alerts, list_alerts, alert_counts,
//                     alert_history, act_on_alert, snooze_alert, dismiss_alert   todos os papéis; cada
//                     um só os avisos de alertKindsFor (e o professor só os
//                     alunos das turmas dele, conferido no banco)
//   configureActions  save_alert_settings, save_message_template; o p_force de
//                     refresh_academy_alerts                                     dono
//   seeResults        academy_results, academy_results_rows                      dono, admin
//   setContactOptOut  set_contact_opt_out                                        dono, admin
// alert_settings e message_templates têm SELECT para os membros (o admin só lê a configuração).
// purge_old_alerts é só da chave de serviço, fora da matriz da academia.
// ---------------------------------------------------------------------------

/**
 * Os tipos de aviso que o papel vê (tabela 6 do plano), na ordem de ALERT_KINDS. Espelho de
 * private.alert_kinds_for(p_role, p_is_approver): o banco filtra list_alerts, alert_counts e as
 * ações por esta lista; aqui só decide o que a interface oferece (filtros, configuração).
 * `isApprover`: o vínculo aprova graduação (canApproveGraduation); só pesa para o professor.
 */
export function alertKindsFor(role: AcademyRole, isApprover: boolean): AlertKind[] {
  const visible: Record<AcademyRole, readonly AlertKind[]> = {
    owner: ALERT_KINDS,
    admin: [
      "absence_short",
      "absence_long",
      "invoice_overdue",
      "lead_unattended",
      "certificate_pending",
      "class_low_attendance",
    ],
    instructor: isApprover
      ? ["absence_short", "absence_long", "graduation_ready", "certificate_pending"]
      : ["absence_short", "absence_long", "certificate_pending"],
    financial: ["invoice_overdue"],
  };
  const kinds = visible[role] ?? [];
  return ALERT_KINDS.filter((kind) => kinds.includes(kind));
}

/** alertKindsFor a partir do vínculo (papel e marcas): a marca "Aprova graduações" do professor. */
export function alertKindsForMembership(
  role: AcademyRole,
  permissions: readonly string[],
): AlertKind[] {
  return alertKindsFor(role, canApproveGraduation(role, permissions));
}

// ---------------------------------------------------------------------------
// Sprint 08b — campeonatos. Espelho das RPCs e da RLS
// (supabase/migrations/20261229000100_championships.sql; contrato em
// docs/sprints/sprint-08/CONTRACT_08B.md; plano, seção 6):
//   seeChampionships            list_championships, get_championship,
//                               list_competition_entries, student_competitions,
//                               medal_board; RLS de championships (evento da
//                               academia)                                       dono, admin, professor
//                                                                               (o financeiro não)
//   manageAcademyChampionships  save_academy_championship,
//                               archive_academy_championship                    dono, admin
//   manageCompetitionEntries    save_competition_entry, delete_competition_entry,
//                               record_competition_result,
//                               clear_competition_result                        dono, admin, professor; o
//                               professor só dos alunos com matrícula vigente numa turma ativa em que
//                               ele é o professor padrão (private.competition_can_manage; a coluna
//                               can_manage das listas diz quais)
// O professor LÊ todas as inscrições da academia (tabela 6: "Ver campeonatos e resultados").
// Fora da matriz da academia: o catálogo da BeltFlow é da equipe da plataforma
// (platform_save_championship e platform_archive_championship, só platform_admins), e
// portal_competitions é da conta do aluno adulto ou do responsável legal conferido
// (private.portal_resolve). Nenhuma das três chama require_role.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 09a — assinatura da academia com a BeltFlow (cobrança manual). Espelho das RPCs
// (supabase/migrations/20261230000100_platform_billing.sql; contrato em
// docs/sprints/sprint-09/CONTRACT_09A.md; plano, seção 9, D-S9-11):
//   seeAcademySubscription  my_platform_subscription, my_platform_invoices          dono
//                           my_contract_status, my_contract, my_contract_acceptances e
//                           accept_platform_contract (Sprint 21b)                   dono
//   seeBillingBanner        academy_billing_banner                                  todos os papéis;
//                           o banco só manda `suspended`/`cancelled` para a equipe, e
//                           `trial_ending`, `past_due` e `over_limit` só para o dono
// O financeiro cuida das mensalidades dos alunos (Sprint 05), não da conta da academia com a
// BeltFlow: fica de fora. Fora da matriz da academia: toda a gestão da cobrança (planos, situação,
// faturas, pagamentos, números e instruções) é da equipe BeltFlow (platform_*, set_academy_plan,
// extend_trial, suspend_academy e afins, só platform_admins, sem require_role e sem o guarda de
// escrita, porque a plataforma grava na academia suspensa).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 10a — pronto para o piloto. Espelho das RPCs
// (supabase/migrations/20261231000100_pilot_readiness.sql e seguintes; contrato em
// docs/sprints/sprint-10/CONTRACT_10A.md, seção 1; plano, seções 3 a 6, D-S10-3):
//   importStudents      import_students (prévia e gravação)                    dono, admin; a
//                       academia suspensa recusa as duas (guarda de escrita da 09a)
//                       undo_student_import (Sprint 11b, D-S11-4)               dono, admin
//   exportAcademyData   export_academy_data                                    dono; funciona na
//                       academia suspensa (o dado é dela)
//   sendSupportMessage  send_support_message, my_support_messages              todos os papéis;
//                       também na academia suspensa
//   seeOnboarding       academy_onboarding, dismiss_onboarding                 dono, admin
// Fora da matriz da academia: platform_support_messages e set_support_message_status são só da
// equipe BeltFlow (platform_admins, sem require_role).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 15 — "Ainda não vieram", nas Ações (contrato em docs/sprints/sprint-15/CONTRACT.md, parte B;
// D-S15-3).
//   seeNeverCame   never_came_students (20270101002300)                       dono, admin
// A leitura é listNeverCame (src/lib/data/never-came.ts).
// O banco também deixa o professor ler as presenças (seeAttendanceDetails): quem o deixa fora da lista é a
// página, que nem chama a leitura. O financeiro não lê presença nenhuma.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 18 — alunos para completar. Não há RPC: a leitura é pela RLS de students, class_enrollments e, só para
// quem grava dinheiro (manageFinance), student_subscriptions.
//   seeToComplete  countToComplete e o filtro toComplete de listStudents (src/lib/data/students.ts)   dono, admin
// O administrador não fica sabendo de quem está sem plano: a página não pede os planos. O financeiro já tem os
// sem plano em Gerar mensalidades.
// ---------------------------------------------------------------------------
