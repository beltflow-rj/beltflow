import "server-only";

import { todayIn } from "@/lib/classes/domain";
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
  /** Período: os últimos 30 dias com hoje incluído, no fuso da academia (definido pelo banco). */
  from: string;
  to: string;
  /** Presenças e faltas: nulas para o financeiro, que só recebe o percentual (D-S3-10). */
  present: number | null;
  absent: number | null;
  /** Presenças ÷ (presenças + faltas), arredondado; nulo sem nenhuma presença ou falta. */
  rate: number | null;
};

/**
 * Frequência média da academia nos últimos 30 dias (RPC academy_attendance_rate): só aulas com a
 * chamada fechada, falta justificada fora (D-S3-3). O banco confere o papel e devolve ao financeiro só
 * o percentual, sem as contagens (D-S3-10).
 */
export async function getAcademyAttendance(academyId: string): Promise<AcademyAttendance> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("academy_attendance_rate", {
    p_academy_id: academyId,
  });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) throw new Error(ATTENDANCE_ERROR);
  return {
    from: row.from_date,
    to: row.to_date,
    present: row.present ?? null,
    absent: row.absent ?? null,
    rate: row.rate ?? null,
  };
}
