import "server-only";

import { ELIGIBLE_STUDENT_STATUSES } from "@/lib/data/classes";
import { getStudentBelts } from "@/lib/data/graduation";
import { fetchAllRows } from "@/lib/paging";
import type { AcademyRole } from "@/lib/permissions/roles";
import type { BeltColor } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";

// Sprint 08b — quem aparece no "Inscrever aluno" da ficha do evento. É só a lista do seletor: quem
// decide é save_competition_entry (aluno da academia, não arquivado; o professor só com os alunos
// das turmas dele, pela mesma regra da 08a: classes.default_instructor_id ↔
// instructors.membership_id). Aqui a mesma regra só poupa o professor de escolher alguém que o
// banco recusaria.

const CANDIDATES_ERROR = "Falha ao carregar os alunos.";

export type CompetitionCandidate = { id: string; fullName: string; belt: BeltColor | null };

/** Alunos que podem treinar (experimental ou ativo), não arquivados, por nome. */
export async function listCompetitionCandidates(
  academyId: string,
  membership: { id: string; role: AcademyRole },
): Promise<CompetitionCandidate[]> {
  const supabase = await createClient();

  let onlyIds: Set<string> | null = null;
  if (membership.role === "instructor") {
    const { data: instructors, error: instructorsError } = await supabase
      .from("instructors")
      .select("id")
      .eq("academy_id", academyId)
      .eq("membership_id", membership.id);
    if (instructorsError) throw new Error(CANDIDATES_ERROR);
    const instructorIds = (instructors ?? []).map((i) => i.id);
    if (instructorIds.length === 0) return [];
    const { data: classes, error: classesError } = await supabase
      .from("classes")
      .select("id")
      .eq("academy_id", academyId)
      .in("default_instructor_id", instructorIds);
    if (classesError) throw new Error(CANDIDATES_ERROR);
    const classIds = (classes ?? []).map((c) => c.id);
    if (classIds.length === 0) return [];
    const enrollments = await fetchAllRows(
      (from, to) =>
        supabase
          .from("class_enrollments")
          .select("id, student_id", { count: "exact" })
          .eq("academy_id", academyId)
          .in("class_id", classIds)
          .is("ends_on", null)
          .order("id")
          .range(from, to),
      CANDIDATES_ERROR,
    );
    onlyIds = new Set(enrollments.map((e) => e.student_id));
    if (onlyIds.size === 0) return [];
  }

  const [students, belts] = await Promise.all([
    fetchAllRows(
      (from, to) =>
        supabase
          .from("students")
          .select("id, full_name, declared_belt", { count: "exact" })
          .eq("academy_id", academyId)
          .is("archived_at", null)
          .in("status", [...ELIGIBLE_STUDENT_STATUSES])
          .order("full_name")
          .order("id")
          .range(from, to),
      CANDIDATES_ERROR,
    ),
    getStudentBelts(academyId).catch(() => new Map()),
  ]);
  return students
    .filter((s) => !onlyIds || onlyIds.has(s.id))
    .map((s) => ({
      id: s.id,
      fullName: s.full_name,
      belt: belts.get(s.id)?.belt ?? s.declared_belt ?? null,
    }));
}
