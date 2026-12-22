import "server-only";

import { CONFIRM_REASON_TEXT, type ConfirmReason } from "@/lib/graduation/approval";
import type {
  Criterion,
  EligibilityRow,
  EligibilityWarning,
  Reduction,
  Situation,
  StepKind,
} from "@/lib/graduation/domain";
import type { BeltColor, BeltTrack, GraduationKind } from "@/lib/graduation/official-rules";
import type { StartingBeltBlock, StartingBeltRow } from "@/lib/graduation/starting-belts";
import { fetchAllRows } from "@/lib/paging";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// DAL da graduação (Sprint 04). Tudo roda com a sessão do usuário: o RLS (e o require_role das
// RPCs) decide o que cada papel vê, e as consultas filtram academy_id além disso. A elegibilidade
// é calculada só no banco (graduation_eligibility); aqui só se lê e se traduz para camelCase.

const ELIGIBILITY_ERROR = "Falha ao calcular a graduação.";
const BELTS_ERROR = "Falha ao carregar as faixas.";
const SYSTEMS_ERROR = "Falha ao carregar os critérios de graduação.";
const HISTORY_ERROR = "Falha ao carregar o histórico de graduação.";
const STARTING_BELTS_ERROR = "Falha ao carregar as faixas a confirmar.";

type EligibilityDbRow = {
  student_id: string;
  full_name: string;
  status: string;
  birth_date: string;
  declared_belt: BeltColor | null;
  declared_degree: number | null;
  track: BeltTrack | null;
  belt: BeltColor | null;
  degree: number | null;
  belt_since: string | null;
  last_graduated_on: string | null;
  step_kind: string | null;
  target_level_id: string | null;
  target_belt: BeltColor | null;
  target_degree: number | null;
  situation: string;
  within_official: boolean | null;
  within_academy: boolean | null;
  criteria: unknown;
  reductions: unknown;
  warnings: unknown;
  year_age: number;
};

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function mapEligibilityRow(r: EligibilityDbRow): EligibilityRow {
  return {
    studentId: r.student_id,
    fullName: r.full_name,
    status: r.status,
    birthDate: r.birth_date,
    declaredBelt: r.declared_belt,
    declaredDegree: r.declared_degree,
    track: r.track,
    belt: r.belt,
    degree: r.degree,
    beltSince: r.belt_since,
    lastGraduatedOn: r.last_graduated_on,
    stepKind: (r.step_kind as StepKind | null) ?? null,
    targetLevelId: r.target_level_id,
    targetBelt: r.target_belt,
    targetDegree: r.target_degree,
    situation: r.situation as Situation,
    withinOfficial: r.within_official,
    withinAcademy: r.within_academy,
    criteria: asArray<Criterion>(r.criteria),
    reductions: asArray<Reduction>(r.reductions),
    warnings: asArray<EligibilityWarning>(r.warnings),
    yearAge: r.year_age,
  };
}

/**
 * Elegibilidade de todos os alunos das listas (studentId nulo) ou de um aluno, na data `on`
 * (nula = hoje no fuso da academia). Financeiro recebe `forbidden` do banco: não chame para ele.
 */
export async function getEligibility(
  academyId: string,
  studentId: string | null = null,
  on: string | null = null,
): Promise<EligibilityRow[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows<EligibilityDbRow>(
    (from, to) =>
      supabase
        .rpc(
          "graduation_eligibility",
          { p_academy_id: academyId, p_student_id: studentId as string, p_on: on as string },
          { count: "exact" },
        )
        .range(from, to) as unknown as PromiseLike<{
        data: EligibilityDbRow[] | null;
        error: unknown;
        count?: number | null;
      }>,
    ELIGIBILITY_ERROR,
  );
  return rows.map(mapEligibilityRow);
}

/**
 * Matrícula de cada aluno da academia (cartões da tela Graduação: "Matrícula 0006, 12 anos").
 * Só id e número: o resto do cartão vem da elegibilidade.
 */
export async function getRegistrationNumbers(academyId: string): Promise<Map<string, number>> {
  const supabase = await createClient();
  const rows = await fetchAllRows<{ id: string; registration_number: number }>(
    (from, to) =>
      supabase
        .from("students")
        .select("id, registration_number", { count: "exact" })
        .eq("academy_id", academyId)
        .order("id")
        .range(from, to),
    "Falha ao carregar as matrículas.",
  );
  return new Map(rows.map((r) => [r.id, r.registration_number]));
}

export type CurrentBelt = { track: BeltTrack; belt: BeltColor; degree: number };

/** Faixa ATUAL confirmada de cada aluno (student_belts, os quatro papéis). */
export async function getStudentBelts(academyId: string): Promise<Map<string, CurrentBelt>> {
  const supabase = await createClient();
  type Row = { student_id: string; track: BeltTrack; belt: BeltColor; degree: number };
  const rows = await fetchAllRows<Row>(
    (from, to) =>
      supabase
        .rpc("student_belts", { p_academy_id: academyId }, { count: "exact" })
        .range(from, to) as unknown as PromiseLike<{
        data: Row[] | null;
        error: unknown;
        count?: number | null;
      }>,
    BELTS_ERROR,
  );
  return new Map(
    rows.map((r) => [r.student_id, { track: r.track, belt: r.belt, degree: r.degree }]),
  );
}

type StartingBeltDbRow = {
  student_id: string;
  full_name: string;
  registration_number: number;
  birth_date: string;
  declared_belt: BeltColor | null;
  declared_degree: number | null;
  level_id: string | null;
  belt: BeltColor | null;
  degree: number | null;
  belt_since: string | null;
  degree_since: string | null;
  blocked_by: string | null;
  reasons: unknown;
};

/**
 * Fila de "Conferir faixas" (starting_belt_queue): quem ainda não tem a faixa confirmada, por nome.
 * Só para aprovadores (os outros recebem `forbidden` do banco). Vai inteira para a página, que
 * mostra 20 por vez: daqui sai só o que a tela usa.
 */
export async function getStartingBeltQueue(academyId: string): Promise<StartingBeltRow[]> {
  const supabase = await createClient();
  const rows = await fetchAllRows<StartingBeltDbRow>(
    (from, to) =>
      supabase
        .rpc("starting_belt_queue", { p_academy_id: academyId }, { count: "exact" })
        .range(from, to) as unknown as PromiseLike<{
        data: StartingBeltDbRow[] | null;
        error: unknown;
        count?: number | null;
      }>,
    STARTING_BELTS_ERROR,
  );
  return rows.map((r) => ({
    studentId: r.student_id,
    fullName: r.full_name,
    registrationNumber: r.registration_number,
    birthDate: r.birth_date,
    declared: r.declared_belt !== null,
    levelId: r.level_id,
    belt: r.belt ?? r.declared_belt ?? "white",
    degree: r.degree ?? r.declared_degree ?? 0,
    beltSince: r.belt_since,
    degreeSince: r.degree_since,
    blockedBy: r.blocked_by as StartingBeltBlock | null,
    // Motivo que o app ainda não conhece não vira linha em branco na tela.
    reasons: asArray<ConfirmReason>(r.reasons).filter((x) => Object.hasOwn(CONFIRM_REASON_TEXT, x)),
  }));
}

export type DeclaredBeltDates = { beltSince: string | null; degreeSince: string | null };

/**
 * Datas da faixa que vieram na planilha (student_declared_belt_dates). Valem só para a faixa e o
 * grau da ficha: o banco as apaga quando a declarada muda (D-10d-9). Nulo se não vieram.
 */
export async function getDeclaredBeltDates(
  academyId: string,
  studentId: string,
): Promise<DeclaredBeltDates | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("student_declared_belt_dates")
    .select("belt_since, degree_since")
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar as datas da planilha.");
  return data ? { beltSince: data.belt_since, degreeSince: data.degree_since } : null;
}

export type BeltLevel = {
  id: string;
  belt: BeltColor;
  position: number;
  active: boolean;
  maxDegrees: number;
  minMonthsInBelt: number | null;
  degreeMinMonths: number | null;
  beltMinClasses: number | null;
  degreeMinClasses: number | null;
  requireAllDegrees: boolean;
};

export type BeltSystem = {
  id: string;
  track: BeltTrack;
  templateVersion: string;
  reviewedAt: string | null;
  levels: BeltLevel[];
};

/** As duas trilhas da academia com as faixas em ordem (dono, admin e professor). */
export async function getBeltSystems(academyId: string): Promise<BeltSystem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("belt_systems")
    .select(
      "id, track, template_version, reviewed_at, belt_levels (id, belt, position, active, max_degrees, min_months_in_belt, degree_min_months, belt_min_classes, degree_min_classes, require_all_degrees)",
    )
    .eq("academy_id", academyId)
    .order("track");
  if (error) throw new Error(SYSTEMS_ERROR);
  return (data ?? []).map((s) => ({
    id: s.id,
    track: s.track,
    templateVersion: s.template_version,
    reviewedAt: s.reviewed_at,
    levels: [...(s.belt_levels ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        id: l.id,
        belt: l.belt,
        position: l.position,
        active: l.active,
        maxDegrees: l.max_degrees,
        minMonthsInBelt: l.min_months_in_belt,
        degreeMinMonths: l.degree_min_months,
        beltMinClasses: l.belt_min_classes,
        degreeMinClasses: l.degree_min_classes,
        requireAllDegrees: l.require_all_degrees,
      })),
  }));
}

export type GraduationRecord = {
  id: string;
  kind: GraduationKind;
  track: BeltTrack | null;
  belt: BeltColor | null;
  degree: number;
  graduatedOn: string;
  beltSince: string | null;
  priorKidsBelt: BeltColor | null;
  withinOfficial: boolean;
  withinAcademy: boolean;
  officialExceptions: string[];
  justification: string | null;
  notes: string | null;
  approvedBy: string;
  approvedAt: string;
  approverName: string;
  approverBelt: BeltColor;
  approverDegree: number | null;
  voidedAt: string | null;
  voidReason: string | null;
  voiderName: string | null;
};

/** Histórico do aluno, do mais recente ao mais antigo (anuladas incluídas). */
export async function getStudentGraduations(
  academyId: string,
  studentId: string,
): Promise<GraduationRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("graduations")
    .select(
      "id, kind, degree, graduated_on, belt_since, prior_kids_belt, within_official, within_academy, official_exceptions, justification, notes, approved_by, approved_at, approver_name, approver_belt, approver_degree, voided_at, void_reason, voider_name, belt_levels (belt, belt_systems (track))",
    )
    .eq("academy_id", academyId)
    .eq("student_id", studentId)
    .order("graduated_on", { ascending: false })
    .order("approved_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(HISTORY_ERROR);
  return (data ?? []).map((g) => {
    const level = g.belt_levels as unknown as {
      belt: BeltColor;
      belt_systems: { track: BeltTrack } | null;
    } | null;
    return {
      id: g.id,
      kind: g.kind,
      track: level?.belt_systems?.track ?? null,
      belt: level?.belt ?? null,
      degree: g.degree,
      graduatedOn: g.graduated_on,
      beltSince: g.belt_since,
      priorKidsBelt: g.prior_kids_belt,
      withinOfficial: g.within_official,
      withinAcademy: g.within_academy,
      officialExceptions: g.official_exceptions,
      justification: g.justification,
      notes: g.notes,
      approvedBy: g.approved_by,
      approvedAt: g.approved_at,
      approverName: g.approver_name,
      approverBelt: g.approver_belt,
      approverDegree: g.approver_degree,
      voidedAt: g.voided_at,
      voidReason: g.void_reason,
      voiderName: g.voider_name,
    };
  });
}

// ---------------------------------------------------------------- escopo (Server Actions)

async function existsIn(
  table: "belt_levels" | "belt_systems" | "graduations" | "academy_memberships",
  academyId: string,
  id: string,
) {
  if (!uuidSchema.safeParse(id).success) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("academy_id", academyId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Falha ao conferir o registro.");
  return data !== null;
}

/** A faixa (belt_levels) é desta academia? */
export const levelInAcademy = (academyId: string, levelId: string) =>
  existsIn("belt_levels", academyId, levelId);
/** A trilha (belt_systems) é desta academia? */
export const systemInAcademy = (academyId: string, systemId: string) =>
  existsIn("belt_systems", academyId, systemId);
/** A graduação é desta academia? */
export const graduationInAcademy = (academyId: string, graduationId: string) =>
  existsIn("graduations", academyId, graduationId);
/** O vínculo é desta academia (e visível para quem pergunta)? */
export const membershipInAcademy = (academyId: string, membershipId: string) =>
  existsIn("academy_memberships", academyId, membershipId);

// ---------------------------------------------------------------- aprovadores

export type ApproverProfile = {
  fullName: string;
  belt: BeltColor | null;
  degree: number | null;
  active: boolean;
};

/**
 * Ficha de professor ligada ao vínculo (instructors.membership_id): a faixa que vai no histórico e
 * nos avisos do aprovador (regra 15, D-S4-14). Nula se o vínculo não tem ficha.
 */
export async function getApproverProfile(
  academyId: string,
  membershipId: string,
): Promise<ApproverProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("full_name, belt, degree, active")
    .eq("academy_id", academyId)
    .eq("membership_id", membershipId)
    .maybeSingle();
  if (error) throw new Error("Falha ao carregar a ficha de professor.");
  return data
    ? { fullName: data.full_name, belt: data.belt, degree: data.degree, active: data.active }
    : null;
}

export type MemberGraduationInfo = {
  /** Tem a marca "Aprova graduações" (graduation.approve). */
  approves: boolean;
  /** Ficha de professor ativa ligada ao vínculo, com ou sem faixa. */
  hasProfile: boolean;
  /** Ficha de professor ativa com faixa: sem ela, a marca não basta (approver_profile_required). */
  hasBeltProfile: boolean;
};

/** Marca de aprovador e ficha com faixa de cada vínculo da equipe (tela Equipe). */
export async function getTeamGraduationInfo(
  academyId: string,
): Promise<Map<string, MemberGraduationInfo>> {
  const supabase = await createClient();
  const [members, instructors] = await Promise.all([
    supabase.from("academy_memberships").select("id, permissions").eq("academy_id", academyId),
    supabase
      .from("instructors")
      .select("membership_id, belt, active")
      .eq("academy_id", academyId)
      .not("membership_id", "is", null),
  ]);
  if (members.error || instructors.error) throw new Error("Falha ao carregar a equipe.");
  const active = (instructors.data ?? []).filter((i) => i.active);
  const withProfile = new Set(active.map((i) => i.membership_id));
  const withBelt = new Set(active.filter((i) => i.belt !== null).map((i) => i.membership_id));
  return new Map(
    (members.data ?? []).map((m) => [
      m.id,
      {
        approves: m.permissions.includes("graduation.approve"),
        hasProfile: withProfile.has(m.id),
        hasBeltProfile: withBelt.has(m.id),
      },
    ]),
  );
}
