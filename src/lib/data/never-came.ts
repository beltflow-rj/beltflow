import "server-only";

import { addDaysIso } from "@/lib/classes/domain";
import { byPtName, isUuid } from "@/lib/data/classes";
import { fetchAllRows } from "@/lib/paging";
import { createClient } from "@/lib/supabase/server";

// Sprint 15 — "Ainda não vieram" (Ações): o aluno que levou falta e nunca treinou. O aviso "Sem treinar" só
// olha quem já treinou no BeltFlow, então esses alunos não apareciam em lista nenhuma. Só dono e administrador
// (can.seeNeverCame): quem chama confere o papel antes.

/** Quantos dias desde a primeira falta para o aluno entrar na lista. */
export const NEVER_CAME_DAYS = 7;

export type NeverCameStudent = {
  id: string;
  fullName: string;
  /** As turmas em que ele está matriculado hoje, por nome. */
  classes: string[];
  /** O dia (AAAA-MM-DD) da primeira falta. */
  firstAbsenceOn: string;
};

const NEVER_CAME_ERROR = "Falha ao carregar os alunos que ainda não vieram.";

/**
 * Os alunos ativos, com matrícula valendo hoje em turma não arquivada, que levaram a primeira falta há
 * NEVER_CAME_DAYS dias ou mais e não têm nenhuma presença, da falta mais antiga para a mais nova. Falta
 * justificada não é falta, e aula cancelada não conta. `today` é o dia da academia (todayIn).
 */
export async function listNeverCame(academyId: string, today: string): Promise<NeverCameStudent[]> {
  if (!isUuid(academyId)) return [];
  const supabase = await createClient();
  // Sem { count: "exact" }, ao contrário das outras leituras em páginas. A contagem é outra consulta: na academia que
  // acabou de entrar, e que a estatística do Postgres ainda não conhece, ela cruzava cada aluno com todas as faltas e
  // aulas, passava dos 8 s do banco, e a lista não carregava. Sem o total, a leitura acaba na primeira página com
  // menos de PAGE_ROWS linhas.
  const rows = await fetchAllRows(
    (from, to) =>
      supabase
        .from("students")
        .select(
          "id, full_name, class_enrollments!inner(classes!inner(id, name)), presence:attendance(session_id, class_sessions!inner(id)), absence:attendance!inner(class_sessions!inner(session_date))",
        )
        .eq("academy_id", academyId)
        .eq("status", "active")
        .is("archived_at", null)
        .lte("class_enrollments.starts_on", today)
        .or(`ends_on.is.null,ends_on.gte.${today}`, { referencedTable: "class_enrollments" })
        .is("class_enrollments.classes.archived_at", null)
        // Nenhuma presença: o banco procura a primeira de cada aluno e só devolve quem não tem. Sem o limite,
        // ele leria o ano inteiro de todo mundo para jogar fora.
        .eq("presence.status", "present")
        .neq("presence.class_sessions.status", "cancelled")
        .limit(1, { referencedTable: "presence" })
        .is("presence", null)
        // A primeira falta, com pelo menos NEVER_CAME_DAYS dias: só a mais antiga vem.
        .eq("absence.status", "absent")
        .neq("absence.class_sessions.status", "cancelled")
        .lte("absence.class_sessions.session_date", addDaysIso(today, -NEVER_CAME_DAYS))
        .order("class_sessions(session_date)", { referencedTable: "absence" })
        .limit(1, { referencedTable: "absence" })
        .order("id")
        .range(from, to),
    NEVER_CAME_ERROR,
  );
  return rows
    .flatMap((s) => {
      const first = s.absence[0];
      if (!first) return [];
      return [
        {
          id: s.id,
          fullName: s.full_name,
          // Rematricular no mesmo dia pode deixar duas matrículas valendo na mesma turma.
          classes: [
            ...new Map(s.class_enrollments.map((e) => [e.classes.id, e.classes.name])).values(),
          ].sort(byPtName),
          firstAbsenceOn: first.class_sessions.session_date,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.firstAbsenceOn.localeCompare(b.firstAbsenceOn) ||
        byPtName(a.fullName, b.fullName) ||
        a.id.localeCompare(b.id),
    );
}
