import "server-only";

import { findGuardianByEmail, findSameStudents } from "@/lib/data/students";
import { GENERIC_ERROR } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import { loadSection } from "@/lib/sections";
import { formatRegistration, STUDENT_STATUS_LABELS } from "@/lib/students/domain";
import { lostFields, notSavedText } from "@/lib/students/guardian-messages";

/** O que a academia já tem parecido com o que foi digitado, pronto para a tela. */
export type RepeatedRecords = {
  /** O que a pessoa confirma: volta no campo `confirmedSame`, e só vale para estas fichas. */
  key: string;
  students: {
    href: string;
    name: string;
    details: string;
    /** Outro nome, com o mesmo nascimento e o mesmo responsável. */
    sameGuardian?: true;
    /** Outro nome, com o mesmo nascimento e o mesmo telefone ou e-mail do próprio aluno. */
    sameContact?: true;
  }[];
  /** De quem já é o e-mail do responsável, quando algo digitado nele vai se perder. */
  guardian: string | null;
  /** O reenvio: o aluno já está na academia, e falta só o responsável. Os dados dele não mudam mais nesta tela. */
  studentSaved?: true;
};

/** As fichas que a pessoa já viu e confirmou em "Já conferi, pode cadastrar". */
export function confirmedRecords(formData: FormData): string[] {
  const key = formData.get("confirmedSame");
  return typeof key === "string" && key !== "" ? key.split(",") : [];
}

/**
 * O aviso de cadastro repetido, das duas telas que cadastram aluno à mão ("Novo aluno" e "Virou
 * aluno"): mesmo nascimento com o mesmo nome, o mesmo responsável ou o mesmo contato do aluno, inclusive arquivado. Avisa e não
 * bloqueia: null quando não há nada parecido ou a pessoa já confirmou estas fichas. Confirmar por ficha, e
 * não com um "sim": a que apareceu depois ainda não foi vista, e o aviso volta.
 *
 * `student`: null no reenvio, em que a ficha igual é a que a própria pessoa acabou de criar.
 * `guardian`: o responsável que vem junto. Escolhido na lista, basta o `id`. O novo, com um e-mail que a
 * academia já tem, deixa o aluno ligado à ficha que existe: o nome e o telefone digitados sumiriam sem ninguém saber. O caso provável é o pai com o
 * e-mail da mãe, e o único responsável legal de menor ativo não sai depois.
 */
export async function repeatedRecordWarning(
  academy: { id: string; slug: string },
  formData: FormData,
  values: Record<string, string>,
  student: { fullName: string; birthDate: string; email: string; phone: string } | null,
  guardian:
    { id: string } | { id?: null; fullName: string; email: string; phone: string } | null = null,
): Promise<ActionState<RepeatedRecords> | null> {
  const typed = guardian?.id == null ? guardian : null;
  const found = await loadSection(
    Promise.all([
      student
        ? findSameStudents(academy.id, student.fullName, student.birthDate, guardian, student)
        : [],
      typed?.email ? findGuardianByEmail(academy.id, typed.email) : null,
    ]),
  );
  // Sem conseguir conferir, nada é gravado: o aviso calado viraria a ficha repetida.
  if (!found.ok) return { status: "error", message: GENERIC_ERROR, values };

  const [students, owner] = found.value;
  const lost = typed && owner ? lostFields(typed, owner) : [];
  const ids = [...students.map((s) => s.id), ...(owner && lost.length > 0 ? [owner.id] : [])];
  const seen = confirmedRecords(formData);
  if (ids.every((id) => seen.includes(id))) return null;

  return {
    status: "error",
    message:
      student === null
        ? "O aluno já está cadastrado. Falta o responsável: confira abaixo."
        : students.length > 0
          ? "Este aluno parece já ter cadastro. Nada foi salvo ainda: confira abaixo."
          : "O responsável já tem ficha na academia. Nada foi salvo ainda: confira abaixo.",
    values,
    data: {
      ...(student === null ? { studentSaved: true as const } : {}),
      key: ids.join(","),
      students: students.map((s) => ({
        href: `/app/${academy.slug}/students/${s.id}`,
        name: s.fullName,
        details: `matrícula ${formatRegistration(s.registrationNumber)}, ${s.archived ? "arquivado" : STUDENT_STATUS_LABELS[s.status].toLowerCase()}`,
        ...(s.sameGuardian ? { sameGuardian: true as const } : {}),
        ...(s.sameContact ? { sameContact: true as const } : {}),
      })),
      guardian:
        owner && lost.length > 0
          ? `O e-mail do responsável já é de ${owner.fullName}. O aluno vai ficar ligado a essa ficha, como ela está. ${notSavedText(lost, "willBe")} Se for outra pessoa, use outro e-mail ou deixe só o telefone.`
          : null,
    },
  };
}
