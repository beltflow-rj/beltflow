import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { isUuid } from "@/lib/data/classes";
import { studentContacts } from "@/lib/data/student-contacts";
import { loadSection } from "@/lib/sections";
import { createClient } from "@/lib/supabase/server";

// "Ainda não vieram" (Ações, Sprint 15): o aluno que levou falta e nunca treinou. O aviso "Sem treinar" só olha quem já
// treinou no BeltFlow, então esses alunos não apareciam em lista nenhuma. Desde a Sprint 19b a conta é do banco
// (never_came_students), que não conta os dias sem aula nem a ausência combinada. Só dono e administrador
// (can.seeNeverCame): quem chama confere o papel antes, e o banco também.

/** Quantos dias desde a primeira falta, sem os que não tiveram aula, para o aluno entrar na lista. */
export const NEVER_CAME_DAYS = 7;

export type NeverCameStudent = {
  id: string;
  fullName: string;
  /** As turmas em que ele está matriculado hoje, por nome. */
  classes: string[];
  /** O dia (AAAA-MM-DD) da primeira falta. */
  firstAbsenceOn: string;
  /** Para quem vai a mensagem: ele ou, no menor, o responsável legal. */
  contact: AlertContact | null;
};

const NEVER_CAME_ERROR = "Falha ao carregar os alunos que ainda não vieram.";

/** Os alunos da lista, da primeira falta mais antiga para a mais nova. `today` é o dia da academia (todayIn). */
export async function listNeverCame(academyId: string, today: string): Promise<NeverCameStudent[]> {
  if (!isUuid(academyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("never_came_students", { p_academy_id: academyId });
  if (error) throw new Error(NEVER_CAME_ERROR);
  // Falha sozinha: sem os contatos, a lista continua, sem o botão.
  const contacts = await loadSection(
    studentContacts(
      academyId,
      data.map((s) => s.student_id),
      today,
    ),
  );
  return data.map((s) => ({
    id: s.student_id,
    fullName: s.full_name,
    classes: s.class_names,
    firstAbsenceOn: s.first_absence_on,
    contact: (contacts.ok && contacts.value.get(s.student_id)) || null,
  }));
}
