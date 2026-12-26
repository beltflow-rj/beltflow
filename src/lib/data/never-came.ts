import "server-only";

import type { AlertContact } from "@/lib/actions/domain";
import { isUuid } from "@/lib/data/classes";
import { addDaysIso } from "@/lib/classes/domain";
import { studentContacts } from "@/lib/data/student-contacts";
import { loadSection } from "@/lib/sections";
import { createClient } from "@/lib/supabase/server";

// "Ainda não vieram" (Ações, Sprint 15): o aluno que levou falta e nunca treinou. O aviso "Sem treinar" só olha quem já
// treinou no BeltFlow, então esses alunos não apareciam em lista nenhuma. Desde a Sprint 19b a conta é do banco
// (never_came_students), que não conta os dias sem aula nem a ausência combinada. Só dono e administrador
// (can.seeNeverCame): quem chama confere o papel antes, e o banco também.

/** Quantos dias desde a primeira falta, sem os que não tiveram aula, para o aluno entrar na lista. */
export const NEVER_CAME_DAYS = 7;

/** Até quantos dias de matrícula o aluno é novo, e a mensagem fala do primeiro treino. */
export const NEW_STUDENT_DAYS = 30;

/** Os ids vão no endereço da leitura: em blocos, ele não passa do tamanho aceito. */
const BLOCK = 100;

export type NeverCameStudent = {
  id: string;
  fullName: string;
  /** As turmas em que ele está matriculado hoje, por nome. */
  classes: string[];
  /** O dia (AAAA-MM-DD) da primeira falta. */
  firstAbsenceOn: string;
  /** Para quem vai a mensagem: ele ou, no menor, o responsável legal. */
  contact: AlertContact | null;
  /** Aluno novo de verdade. O que veio pela planilha, ou tem mais de NEW_STUDENT_DAYS dias de matrícula, já treinava. */
  isNew: boolean;
};

const NEVER_CAME_ERROR = "Falha ao carregar os alunos que ainda não vieram.";

/**
 * Quais são novos de verdade. A ficha criada pela importação nasce no mesmo instante que ela (as duas datas são o now()
 * da mesma transação), mesmo que a planilha não traga a data de matrícula.
 */
async function newStudents(
  academyId: string,
  ids: readonly string[],
  today: string,
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const supabase = await createClient();
  const blocks = Array.from({ length: Math.ceil(ids.length / BLOCK) }, (_, i) =>
    ids.slice(i * BLOCK, (i + 1) * BLOCK),
  );
  const [imports, ...pages] = await Promise.all([
    supabase.from("student_imports").select("created_at").eq("academy_id", academyId),
    ...blocks.map((block) =>
      supabase
        .from("students")
        .select("id, enrolled_on, created_at")
        .eq("academy_id", academyId)
        .in("id", block),
    ),
  ]);
  if (imports.error || pages.some((page) => page.error)) throw new Error(NEVER_CAME_ERROR);
  const imported = new Set(imports.data.map((i) => i.created_at));
  const since = addDaysIso(today, -NEW_STUDENT_DAYS);
  return new Set(
    pages
      .flatMap((page) => page.data ?? [])
      .filter((s) => s.enrolled_on >= since && !imported.has(s.created_at))
      .map((s) => s.id),
  );
}

/** Os alunos da lista, da primeira falta mais antiga para a mais nova. `today` é o dia da academia (todayIn). */
export async function listNeverCame(academyId: string, today: string): Promise<NeverCameStudent[]> {
  if (!isUuid(academyId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("never_came_students", { p_academy_id: academyId });
  if (error) throw new Error(NEVER_CAME_ERROR);
  const ids = data.map((s) => s.student_id);
  // Cada uma falha sozinha: sem os contatos, a lista continua, sem o botão; sem saber quem é novo, vai a mensagem que
  // serve para os dois.
  const [contacts, fresh] = await Promise.all([
    loadSection(studentContacts(academyId, ids, today)),
    loadSection(newStudents(academyId, ids, today)),
  ]);
  return data.map((s) => ({
    id: s.student_id,
    fullName: s.full_name,
    classes: s.class_names,
    firstAbsenceOn: s.first_absence_on,
    contact: (contacts.ok && contacts.value.get(s.student_id)) || null,
    isNew: fresh.ok && fresh.value.has(s.student_id),
  }));
}
