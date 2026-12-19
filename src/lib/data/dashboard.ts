import "server-only";

import { ATTENDANCE_RATE_DAYS, lastNDaysRange, todayIn } from "@/lib/classes/domain";
import { countStudents, getAcademySettings } from "@/lib/data/students";
import { competenceOf, lastDayOf } from "@/lib/finance/domain";
import { createClient } from "@/lib/supabase/server";

// Números do painel da academia (Sprint 05) que não têm leitura pronta em outro DAL. Tudo com a
// sessão do usuário: o RLS decide o que cada papel lê, e as consultas filtram academy_id além
// disso. "Hoje" e o mês são sempre no fuso da academia. Só contagens (head: true): nenhuma linha
// de aluno sai do banco. Os números do financeiro vêm de getFinanceSummary (data/finance.ts).

const STUDENTS_ERROR = "Falha ao contar os alunos do painel.";
const ATTENDANCE_ERROR = "Falha ao calcular a frequência da academia.";

/** Hoje no fuso da academia ("AAAA-MM-DD"). */
async function academyToday(academyId: string): Promise<string> {
  const { timezone } = await getAcademySettings(academyId);
  return todayIn(timezone);
}

export type StudentsOverview = {
  active: number;
  experimental: number;
  /** Alunos não arquivados com data de matrícula (enrolled_on) no mês de hoje, qualquer status. */
  newThisMonth: number;
  /** Mês de referência ("AAAA-MM-01"). */
  competence: string;
};

/** Alunos ativos, em período experimental e matriculados no mês de hoje (todos os papéis leem). */
export async function getStudentsOverview(academyId: string): Promise<StudentsOverview> {
  const today = await academyToday(academyId);
  const competence = competenceOf(today);
  const supabase = await createClient();
  const [active, experimental, fresh] = await Promise.all([
    countStudents(academyId, "active"),
    countStudents(academyId, "experimental"),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .is("archived_at", null)
      .gte("enrolled_on", competence)
      .lte("enrolled_on", lastDayOf(competence)),
  ]);
  if (fresh.error) throw new Error(STUDENTS_ERROR);
  return { active, experimental, newThisMonth: fresh.count ?? 0, competence };
}

export type AcademyAttendance = {
  /** Período: os últimos 30 dias com hoje incluído (como a ficha do aluno). */
  from: string;
  to: string;
  present: number;
  absent: number;
};

/**
 * Presenças e faltas de toda a academia nos últimos 30 dias, nas aulas não canceladas (D-S3-3: a
 * falta justificada fica de fora; o percentual é calculado em attendanceRate). Lê a tabela
 * attendance, que só dono, admin e professor leem (D-S3-10): NÃO chame para o financeiro (o RLS
 * devolveria zero, e o card mostraria "sem registro" como se fosse verdade).
 */
export async function getAcademyAttendance(academyId: string): Promise<AcademyAttendance> {
  const today = await academyToday(academyId);
  const { from, to } = lastNDaysRange(today, ATTENDANCE_RATE_DAYS);
  const supabase = await createClient();
  const count = (status: "present" | "absent") =>
    supabase
      .from("attendance")
      .select("session_id, class_sessions!inner(status, session_date)", {
        count: "exact",
        head: true,
      })
      .eq("academy_id", academyId)
      .eq("status", status)
      .neq("class_sessions.status", "cancelled")
      .gte("class_sessions.session_date", from)
      .lte("class_sessions.session_date", to);
  const [present, absent] = await Promise.all([count("present"), count("absent")]);
  if (present.error || absent.error) throw new Error(ATTENDANCE_ERROR);
  return { from, to, present: present.count ?? 0, absent: absent.count ?? 0 };
}
