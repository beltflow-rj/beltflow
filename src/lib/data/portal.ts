import "server-only";

import { notFound } from "next/navigation";
import { z } from "zod";

import { dbDate, parseRows, untyped } from "@/lib/actions/db";
import type { PortalAnnouncement } from "@/lib/announcements/domain";
import type { PortalSession, PortalStudentContext } from "@/lib/auth/portal";
import type { CertificateSnapshot } from "@/lib/certificates/types";
import {
  AGE_DIVISIONS,
  type AgeDivision,
  isSafeOfficialUrl,
  PLACEMENTS,
  type Placement,
} from "@/lib/championships/domain";
import { addDaysIso } from "@/lib/classes/domain";
import { isCertificateLogoPath, readCertificateLogo, toSnapshot } from "@/lib/data/certificates";
import { isUuid } from "@/lib/data/classes";
import { dbErrorKey } from "@/lib/errors";
import { balanceCents } from "@/lib/finance/domain";
import { type PortalMessage, recentMessages } from "@/lib/student-messages/domain";
import { BELT_LABELS, todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

// Leitura do portal do aluno e do responsável (Sprint 07a; plano, seção 3.4). Uma função por RPC
// portal_*; toda RPC recebe o SLUG da URL e o aluno escolhido (requirePortal), e o banco confere os
// dois juntos (private.portal_can_see_student). Cada função devolve SÓ os campos da coluna "Mostra"
// da seção 3.4, escolhidos um a um (lista fechada): um campo novo que a RPC passe a devolver não
// chega ao navegador sem mudar este arquivo e o teste das chaves (tests/unit/portal-data.test.ts,
// critério P6). Qualquer recusa do banco (not_found e as outras chaves nossas) vira 404.

type Enums = Database["public"]["Enums"];
type BeltColor = Enums["belt_color"];
type BeltTrack = Enums["belt_track"];
type GraduationKind = Enums["graduation_kind"];
type AttendanceStatus = Enums["attendance_status"];
type InvoiceStatus = Enums["invoice_status"];
type PaymentMethod = Enums["payment_method"];

/** O que a página do portal passa: o slug e o aluno já resolvidos por requirePortal. */
type PortalTarget = Pick<PortalSession, "academy" | "student">;

/**
 * Erro da RPC do portal: recusa nossa (not_found, invalid_period...) vira 404, sem dizer se existe;
 * erro do sistema (rede, tempo esgotado) segue como erro, sem detalhe para o navegador.
 */
function failPortal(error: { message?: string }, what: string): never {
  if (dbErrorKey(error)) notFound();
  throw new Error(`Falha ao carregar ${what}.`);
}

// ------------------------------------------------------------------ Início

export type PortalOverview = {
  fullName: string;
  /** Hoje (AAAA-MM-DD) no fuso da academia, para "Hoje" e "Amanhã" sem adivinhar o fuso. */
  today: string;
  /** Faixa atual; null quando a academia ainda não confirmou a faixa do aluno. */
  belt: {
    track: BeltTrack | null;
    color: BeltColor;
    degree: number;
    /** Desde quando está nesta faixa (AAAA-MM-DD). */
    since: string | null;
  } | null;
  attendance: {
    present30d: number;
    absent30d: number;
    /** Percentual (0 a 100) dos últimos 30 dias; null sem aula marcada no período. */
    rate30d: number | null;
    /** 90 dias, com a mesma regra do percentual (só aula com a chamada fechada). */
    present90d: number;
    absent90d: number;
    rate90d: number | null;
  };
  /** Semanas seguidas com treino, calculadas dos dados reais; 0 = nenhuma (a tela não mostra). */
  weeksStreak: number;
  nextClass: {
    className: string;
    /** AAAA-MM-DD, no fuso da academia. */
    on: string;
    /** HH:MM:SS, hora local da academia. */
    startsAt: string;
    durationMinutes: number;
  } | null;
  /** A mensalidade em aberto (ou parcial) de vencimento mais próximo. */
  nextInvoice: {
    competence: string;
    dueOn: string;
    amountCents: number;
    paidCents: number;
    status: InvoiceStatus;
    overdue: boolean;
  } | null;
  /**
   * A parada que começa antes do próximo treino, só quando vale para todas as turmas do aluno (Sprint 19b). Nunca o
   * motivo, que é só da equipe.
   */
  noClass: { from: string; until: string } | null;
  /** O telefone da academia (Configurações), só dígitos; null: não há, e a tela não oferece nada. */
  academyPhone: string | null;
};

type OverviewRow = {
  full_name: string;
  track: BeltTrack | null;
  belt: BeltColor | null;
  degree: number | null;
  belt_since: string | null;
  present_30d: number | null;
  absent_30d: number | null;
  attendance_rate_30d: number | null;
  present_90d: number | null;
  absent_90d: number | null;
  attendance_rate_90d: number | null;
  weeks_streak: number | null;
  next_class_name: string | null;
  next_class_on: string | null;
  next_class_starts_at: string | null;
  next_class_duration_minutes: number | null;
  next_invoice_id: string | null;
  next_invoice_competence: string | null;
  next_invoice_due_on: string | null;
  next_invoice_amount_cents: number | null;
  next_invoice_paid_cents: number | null;
  next_invoice_status: InvoiceStatus | null;
  next_invoice_overdue: boolean | null;
  today: string;
  no_class_from: string | null;
  no_class_until: string | null;
  academy_phone: string | null;
};

export function mapOverview(r: OverviewRow): PortalOverview {
  return {
    fullName: r.full_name,
    today: r.today,
    belt: r.belt
      ? { track: r.track, color: r.belt, degree: r.degree ?? 0, since: r.belt_since }
      : null,
    attendance: {
      present30d: r.present_30d ?? 0,
      absent30d: r.absent_30d ?? 0,
      rate30d: r.attendance_rate_30d,
      present90d: r.present_90d ?? 0,
      absent90d: r.absent_90d ?? 0,
      rate90d: r.attendance_rate_90d,
    },
    weeksStreak: r.weeks_streak ?? 0,
    nextClass:
      r.next_class_name && r.next_class_on && r.next_class_starts_at
        ? {
            className: r.next_class_name,
            on: r.next_class_on,
            startsAt: r.next_class_starts_at,
            durationMinutes: r.next_class_duration_minutes ?? 0,
          }
        : null,
    nextInvoice:
      r.next_invoice_id &&
      r.next_invoice_competence &&
      r.next_invoice_due_on &&
      r.next_invoice_status &&
      r.next_invoice_amount_cents !== null
        ? {
            competence: r.next_invoice_competence,
            dueOn: r.next_invoice_due_on,
            amountCents: r.next_invoice_amount_cents,
            paidCents: r.next_invoice_paid_cents ?? 0,
            status: r.next_invoice_status,
            overdue: r.next_invoice_overdue === true,
          }
        : null,
    noClass:
      r.no_class_from && r.no_class_until
        ? { from: r.no_class_from, until: r.no_class_until }
        : null,
    academyPhone: r.academy_phone || null,
  };
}

/** Início: nome, faixa, frequência, semanas seguidas, próximo horário e mensalidade mais próxima. */
export async function getPortalOverview(target: PortalTarget): Promise<PortalOverview> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_overview", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "o início");
  const row = data?.[0];
  if (!row) notFound();
  return mapOverview(row);
}

// ------------------------------------------------------------------ Graduação

export type PortalGraduation = {
  id: string;
  graduatedOn: string;
  kind: GraduationKind;
  track: BeltTrack;
  belt: BeltColor;
  degree: number;
  /** Quem aprovou, pela cópia guardada no histórico (nome e faixa no dia). */
  approverName: string | null;
  approverBelt: BeltColor | null;
  approverDegree: number | null;
};

type GraduationRow = {
  graduation_id: string;
  graduated_on: string;
  kind: GraduationKind;
  track: BeltTrack;
  belt: BeltColor;
  degree: number;
  approver_name: string | null;
  approver_belt: BeltColor | null;
  approver_degree: number | null;
};

export function mapGraduation(r: GraduationRow): PortalGraduation {
  return {
    id: r.graduation_id,
    graduatedOn: r.graduated_on,
    kind: r.kind,
    track: r.track,
    belt: r.belt,
    degree: r.degree,
    approverName: r.approver_name,
    approverBelt: r.approver_belt,
    approverDegree: r.approver_degree,
  };
}

/** Graduação: os passos não anulados, do mais recente ao mais antigo. */
export async function listPortalGraduations(target: PortalTarget): Promise<PortalGraduation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_graduations", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "a graduação");
  return (data ?? []).map(mapGraduation);
}

// ------------------------------------------------------------------ Frequência

/** Dias da lista de aulas da Frequência (plano, 3.4: os últimos 90 dias). */
export const PORTAL_ATTENDANCE_DAYS = 90;

/** Os últimos 90 dias até `today` (AAAA-MM-DD, o hoje da academia que o Início devolve). */
export function portalAttendanceRangeFor(today: string): { from: string; to: string } {
  return { from: addDaysIso(today, -(PORTAL_ATTENDANCE_DAYS - 1)), to: today };
}

/**
 * Sem o hoje da academia à mão: o período da lista termina "hoje" pelo fuso mais a leste do Brasil (America/Noronha), para nunca
 * cortar o dia de hoje de nenhuma academia (o portal não lê o fuso da academia), e começa 90 dias
 * antes (o máximo que a RPC aceita: p_to - p_from <= 90). Numa academia a oeste, perto da meia-noite,
 * a lista pode ter um dia a mais no começo; nunca um a menos.
 */
export function portalAttendanceRange(now: Date = new Date()): { from: string; to: string } {
  const to = todayIn("America/Noronha", now);
  return { from: addDaysIso(to, -PORTAL_ATTENDANCE_DAYS), to };
}

export type PortalAttendanceEntry = {
  /** AAAA-MM-DD. */
  date: string;
  /** HH:MM:SS, hora local da academia. */
  startsAt: string;
  className: string;
  status: AttendanceStatus;
};

type AttendanceRow = {
  session_date: string;
  starts_at: string;
  class_name: string;
  status: AttendanceStatus;
};

export function mapAttendance(r: AttendanceRow): PortalAttendanceEntry {
  return { date: r.session_date, startsAt: r.starts_at, className: r.class_name, status: r.status };
}

/**
 * Frequência: as aulas com marcação do aluno nos últimos 90 dias (sem quem marcou, sem outros
 * alunos). Os percentuais de 30 e 90 dias vêm do Início (getPortalOverview), calculados no fuso da
 * academia.
 */
export async function listPortalAttendance(
  target: PortalTarget,
  range: { from: string; to: string } = portalAttendanceRange(),
): Promise<PortalAttendanceEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_attendance", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
    p_from: range.from,
    p_to: range.to,
  });
  if (error) failPortal(error, "a frequência");
  return (data ?? []).map(mapAttendance);
}

// ------------------------------------------------------------------ Mensalidades

export type PortalPayment = { paidOn: string; amountCents: number; method: PaymentMethod };

export type PortalInvoice = {
  id: string;
  competence: string;
  dueOn: string;
  /** Valor final (o desconto já aplicado; o detalhe do desconto não vai ao portal). */
  amountCents: number;
  paidCents: number;
  status: InvoiceStatus;
  overdue: boolean;
  /** Pagamentos válidos (os estornados não aparecem): data, valor e forma. */
  payments: PortalPayment[];
};

type InvoiceRow = {
  invoice_id: string;
  competence: string;
  due_on: string;
  amount_cents: number;
  paid_cents: number;
  status: InvoiceStatus;
  overdue: boolean | null;
  payments: unknown;
};

const PAYMENT_METHODS: readonly PaymentMethod[] = ["pix", "cash", "card", "transfer", "other"];

/** Os pagamentos do jsonb, só com data, valor e forma (qualquer outra chave fica para trás). */
export function mapPayments(value: unknown): PortalPayment[] {
  if (!Array.isArray(value)) return [];
  const out: PortalPayment[] = [];
  for (const item of value) {
    const p = item as Record<string, unknown> | null;
    if (
      typeof p?.paid_on === "string" &&
      typeof p.amount_cents === "number" &&
      typeof p.method === "string" &&
      (PAYMENT_METHODS as readonly string[]).includes(p.method)
    ) {
      out.push({
        paidOn: p.paid_on,
        amountCents: p.amount_cents,
        method: p.method as PaymentMethod,
      });
    }
  }
  return out;
}

export function mapInvoice(r: InvoiceRow): PortalInvoice {
  return {
    id: r.invoice_id,
    competence: r.competence,
    dueOn: r.due_on,
    amountCents: r.amount_cents,
    paidCents: r.paid_cents,
    status: r.status,
    overdue: r.overdue === true,
    payments: mapPayments(r.payments),
  };
}

/**
 * A cancelada só aparece quando nenhuma outra vale no mesmo mês: a academia cancelou e gerou de novo, e a família lia
 * duas do mesmo mês sem saber qual pagar. Vale para um aluno só. A equipe continua vendo as duas.
 */
export function withoutReplaced<T extends Pick<PortalInvoice, "competence" | "status">>(
  invoices: readonly T[],
): T[] {
  const valid = new Set(invoices.filter((i) => i.status !== "cancelled").map((i) => i.competence));
  return invoices.filter((i) => i.status !== "cancelled" || !valid.has(i.competence));
}

/** Mensalidades: competência, vencimento, valor, situação e pagamentos, da mais recente. */
export async function listPortalInvoices(target: PortalTarget): Promise<PortalInvoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_invoices", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "as mensalidades");
  return withoutReplaced((data ?? []).map(mapInvoice));
}

/**
 * Os recados que a equipe escreveu para o aluno (Sprint 20c), do mais novo ao mais antigo, até 50. Os retirados não vêm, e as
 * observações da equipe não passam por aqui.
 */
export async function listPortalMessages(target: PortalTarget): Promise<PortalMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_student_messages", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "os recados");
  return (data ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    author: m.author_name,
    createdAt: m.created_at,
  }));
}

/** Os recados recentes de cada aluno que a conta vê, para o Início. Só quem tem algum. */
export async function recentPortalMessages(
  portal: Pick<PortalSession, "academy" | "students">,
  now: Date = new Date(),
): Promise<{ student: PortalStudentContext; messages: PortalMessage[] }[]> {
  const all = await Promise.all(
    portal.students.map(async (student) => ({
      student,
      messages: recentMessages(await listPortalMessages({ academy: portal.academy, student }), now),
    })),
  );
  return all.filter(({ messages }) => messages.length > 0);
}

/** O que falta pagar dos filhos que a conta vê, somado, e quanto disso já venceu. Em centavos. */
export type FamilyOpen = { openCents: number; overdueCents: number };

/**
 * A soma do que está em aberto de todos os filhos que a conta vê nesta academia, pelas mesmas mensalidades da página de
 * cada um (o banco confere filho por filho). null para quem tem um filho só, ou nenhum: a página dele já diz.
 */
export async function getFamilyOpen(
  portal: Pick<PortalSession, "academy" | "students">,
): Promise<FamilyOpen | null> {
  const children = portal.students.filter((s) => s.relation === "guardian");
  if (children.length < 2) return null;
  const invoices = await Promise.all(
    children.map((student) => listPortalInvoices({ academy: portal.academy, student })),
  );
  const total: FamilyOpen = { openCents: 0, overdueCents: 0 };
  for (const { status, amountCents, paidCents, overdue } of invoices.flat()) {
    const left = balanceCents(status, amountCents, paidCents);
    total.openCents += left;
    if (overdue) total.overdueCents += left;
  }
  return total;
}

// ------------------------------------------------------------------ Certificados

export type PortalCertificate = {
  id: string;
  number: string;
  issuedOn: string;
  graduatedOn: string;
  belt: BeltColor | null;
  degree: number;
  isKidsBelt: boolean;
};

type CertificateRow = {
  certificate_id: string;
  number: string;
  issued_on: string;
  graduated_on: string;
  belt: BeltColor | null;
  degree: number;
  is_kids_belt: boolean | null;
};

export function mapCertificate(r: CertificateRow): PortalCertificate {
  return {
    id: r.certificate_id,
    number: r.number,
    issuedOn: r.issued_on,
    graduatedOn: r.graduated_on,
    belt: r.belt,
    degree: r.degree,
    isKidsBelt: r.is_kids_belt === true,
  };
}

/** Certificados ativos (os cancelados não aparecem). */
export async function listPortalCertificates(target: PortalTarget): Promise<PortalCertificate[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_certificates", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "os certificados");
  return (data ?? []).map(mapCertificate);
}

/** Caminho do PDF de um certificado pelo portal (abre na mesma conta, sem `?aluno=`). */
export function portalCertificatePdfPath(slug: string, certificateId: string): string {
  return `/portal/${encodeURIComponent(slug)}/certificados/${encodeURIComponent(certificateId)}/pdf`;
}

export type PortalCertificateSnapshot = {
  id: string;
  number: string;
  renderVersion: number;
  snapshot: CertificateSnapshot;
};

/**
 * O snapshot de um certificado ATIVO de um aluno que a conta vê, para a rota do PDF. Só no
 * servidor: o snapshot nunca vai para a página. null quando o id é inválido, o certificado está
 * cancelado, é de outro aluno ou de outra academia (o banco devolve not_found).
 */
export async function getPortalCertificateSnapshot(
  slug: string,
  certificateId: string,
): Promise<PortalCertificateSnapshot | null> {
  if (!isUuid(certificateId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_certificate_snapshot", {
    p_academy_slug: slug,
    p_certificate_id: certificateId,
  });
  if (error) {
    if (dbErrorKey(error)) return null;
    throw new Error("Falha ao carregar o certificado.");
  }
  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.certificate_id,
    number: row.number,
    renderVersion: row.render_version,
    snapshot: toSnapshot(row.snapshot),
  };
}

/**
 * Bytes do logo gravado no snapshot, lidos do bucket privado com a sessão da conta do portal. A
 * policy academy_assets_portal_select (20261226000100_portal.sql, seção 9) deixa a conta ler SÓ o
 * logo do snapshot de um certificado ativo de um aluno que ela vê. Caminho fora do formato, arquivo
 * ausente ou recusado: o certificado sai sem logo (como na rota da equipe), nunca com outro.
 * Storage fora do ar lança, e a rota responde 503.
 */
export async function getPortalCertificateLogo(path: string | null): Promise<Uint8Array | null> {
  if (!path) return null;
  const academyId = path.split("/", 1)[0] ?? "";
  return isCertificateLogoPath(academyId, path) ? readCertificateLogo(path) : null;
}

// ------------------------------------------------------------------ Horários

export type PortalScheduleSlot = {
  className: string;
  /** 0 = domingo ... 6 = sábado (como a grade da turma). */
  weekday: number;
  /** HH:MM:SS. */
  startsAt: string;
  durationMinutes: number;
};

type ScheduleRow = {
  class_name: string;
  weekday: number;
  starts_at: string;
  duration_minutes: number;
};

export function mapSchedule(r: ScheduleRow): PortalScheduleSlot {
  return {
    className: r.class_name,
    weekday: r.weekday,
    startsAt: r.starts_at,
    durationMinutes: r.duration_minutes,
  };
}

/** Horários: a grade das turmas em que o aluno está matriculado, e o hoje da academia. */
export async function getPortalSchedule(
  target: PortalTarget,
): Promise<{ today: string | null; slots: PortalScheduleSlot[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_schedule", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "os horários");
  const rows = data ?? [];
  return { today: rows[0]?.today ?? null, slots: rows.map(mapSchedule) };
}

/** Horários: só a grade (sem o hoje da academia). */
export async function listPortalSchedule(target: PortalTarget): Promise<PortalScheduleSlot[]> {
  return (await getPortalSchedule(target)).slots;
}

// ------------------------------------------------------------------ Campeonatos (Sprint 08b)

/**
 * Um campeonato do aluno no portal (D-S8-10): só eventos com resultado ou inscrição confirmada.
 * Lista fechada de campos: nada de nota interna, de quem lançou nem de outros alunos, e nenhum
 * peso medido (a divisão de peso é só o nome da categoria).
 */
export type PortalCompetition = {
  name: string;
  startsOn: string;
  endsOn: string;
  city: string | null;
  state: string | null;
  /** Só um link que passou em isSafeOfficialUrl; senão null. */
  officialUrl: string | null;
  belt: BeltColor;
  ageDivision: AgeDivision;
  weightDivision: string;
  isOpenClass: boolean;
  /** null: inscrição confirmada, ainda sem resultado. */
  placement: Placement | null;
};

// A RPC ainda não está nos tipos gerados: cliente sem tipo (src/lib/actions/db.ts) e Zod no retorno.
const portalCompetitionRowSchema = z
  .object({
    name: z.string().min(1),
    starts_on: dbDate,
    ends_on: dbDate.nullish(),
    city: z.string().nullish(),
    state: z.string().nullish(),
    official_url: z.string().nullish(),
    belt: z.custom<BeltColor>((v) => typeof v === "string" && Object.hasOwn(BELT_LABELS, v)),
    age_division: z.enum(AGE_DIVISIONS),
    weight_division: z.string().nullish(),
    is_open_class: z.boolean().nullish(),
    placement: z.enum(PLACEMENTS).nullish(),
  })
  .transform((r): PortalCompetition => ({
    name: r.name,
    startsOn: r.starts_on,
    endsOn: r.ends_on ?? r.starts_on,
    city: r.city || null,
    state: r.state || null,
    officialUrl: isSafeOfficialUrl(r.official_url) ? r.official_url : null,
    belt: r.belt,
    ageDivision: r.age_division,
    weightDivision: r.weight_division ?? "",
    isOpenClass: r.is_open_class === true,
    placement: r.placement ?? null,
  }));

/** Campeonatos: os resultados e as inscrições confirmadas do aluno (portal_competitions). */
export async function portalCompetitions(target: PortalTarget): Promise<PortalCompetition[]> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("portal_competitions", {
    p_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "os campeonatos");
  return parseRows(portalCompetitionRowSchema, data, "Falha ao carregar os campeonatos.");
}

// ------------------------------------------------------------------ Recados (Sprint 14)

type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  class_names: string[] | null;
  published_at: string;
  edited_at: string | null;
  expires_on: string;
};

export function mapAnnouncement(r: AnnouncementRow): PortalAnnouncement {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    classNames: r.class_names,
    publishedAt: r.published_at,
    editedAt: r.edited_at,
    expiresOn: r.expires_on,
  };
}

/**
 * Recados do Mural que valem hoje para o aluno, do mais novo ao mais antigo: os da academia toda e os
 * das turmas dele. Quem escolhe é o banco; o autor e as outras turmas do recado nunca vêm.
 */
export async function listPortalAnnouncements(target: PortalTarget): Promise<PortalAnnouncement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_announcements", {
    p_academy_slug: target.academy.slug,
    p_student_id: target.student.studentId,
  });
  if (error) failPortal(error, "os recados");
  return (data ?? []).map(mapAnnouncement);
}
