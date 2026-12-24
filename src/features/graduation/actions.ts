"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { homePath, ROUTE_FILES, studentPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { studentExists } from "@/lib/data/classes";
import {
  graduationInAcademy,
  levelInAcademy,
  membershipInAcademy,
  systemInAcademy,
} from "@/lib/data/graduation";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import {
  graduationDonePath,
  graduationPath,
  graduationRulesPath,
  startingBeltsPath,
} from "@/lib/graduation/paths";
import {
  beltsConfirmedText,
  pageParam,
  refusedBelts,
  type StartingBeltsResult,
} from "@/lib/graduation/starting-belts";
import { can, canApproveGraduation } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import {
  approveGraduationSchema,
  beltSystemRulesSchema,
  confirmStartingBeltSchema,
  startingBeltRowsSchema,
  voidGraduationSchema,
} from "@/lib/validations/graduation";
import { uuidSchema } from "@/lib/validations/schemas";

// Graduação (Sprint 04). Regra de todas as ações, como nas de turmas: o slug vem da URL e a
// academia é resolvida no servidor (requireAcademy); o can.* e o canApproveGraduation só evitam
// trabalho e dão a mensagem certa, a autorização final é das RPCs. Todo id que vem do cliente
// (aluno, faixa, trilha, graduação, vínculo) passa pelo Zod e é conferido contra a academia da
// URL antes da RPC; um id de outra academia dá "Registro não encontrado." (em "Conferir faixas", são
// até 50 alunos, e quem confere cada um contra a academia é a própria RPC). academy_id nunca vem do
// formulário. Nenhuma ação promove ninguém sozinha: cada uma é a decisão de um aprovador.

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });

async function inScope(...checks: Promise<boolean>[]): Promise<string | null> {
  try {
    return (await Promise.all(checks)).every(Boolean) ? null : NOT_FOUND;
  } catch {
    return GENERIC_ERROR;
  }
}

/** Campo do formulário que traz JSON; nulo quando não dá para ler. */
function jsonField(formData: FormData, name: string): unknown {
  const raw = formData.get(name);
  try {
    return typeof raw === "string" ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** O que mostra faixa, elegibilidade ou histórico: Graduação, ficha, lista de alunos e início. */
function revalidateGraduationViews(slug: string, studentId?: string) {
  revalidatePath(graduationPath(slug));
  revalidatePath(startingBeltsPath(slug));
  if (studentId) revalidatePath(studentPath(slug, studentId));
  revalidatePath(`/app/${slug}/students`);
  revalidatePath(homePath(slug));
}

const APPROVE_FIELDS = ["levelId", "degree", "graduatedOn", "notes", "justification"];
const CONFIRM_FIELDS = [
  "levelId",
  "degree",
  "beltSince",
  "degreeSince",
  "priorKidsBelt",
  "notes",
  "justification",
];

/** Erro do banco que vira erro de campo, para o formulário abrir o lugar certo. */
function graduationFieldError(
  error: { message?: string } | null,
  values: Record<string, string>,
): ActionState | null {
  const field: Record<string, string> = {
    justification_required: "justification",
    graduation_date_invalid: "graduatedOn",
    degree_out_of_range: "degree",
    invalid_official_exception: "exceptions",
  };
  const key = error?.message ? field[error.message] : undefined;
  if (!key) return null;
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: { [key]: [translateDbError(error)] },
    values,
  };
}

/**
 * Aprova a graduação de um aluno (approve_graduation). Bind: (slug, studentId). Campos:
 * APPROVE_FIELDS e `exceptions` (vários valores). Sucesso: volta para a ficha do aluno, na seção
 * Graduação, com o aviso.
 */
export async function approveGraduationAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canApproveGraduation(membership.role, membership.permissions)) {
    return { status: "error", message: FORBIDDEN };
  }
  const student = uuidSchema.safeParse(studentId);
  if (!student.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, APPROVE_FIELDS);
  const parsed = approveGraduationSchema.safeParse({
    ...values,
    exceptions: formData.getAll("exceptions").filter((v) => typeof v === "string"),
  });
  if (!parsed.success) return validationError(parsed.error, values);
  const outOfScope = await inScope(
    studentExists(academy.id, student.data),
    levelInAcademy(academy.id, parsed.data.levelId),
  );
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_graduation", {
    p_student_id: student.data,
    p_level_id: parsed.data.levelId,
    p_degree: parsed.data.degree,
    p_graduated_on: parsed.data.graduatedOn,
    p_official_exceptions: parsed.data.exceptions,
    p_notes: parsed.data.notes as string,
    p_justification: parsed.data.justification as string,
  });
  if (error) {
    return (
      graduationFieldError(error, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateGraduationViews(academy.slug, student.data);
  redirect(graduationDonePath(academy.slug, student.data, "aprovada"));
}

/**
 * Confirma a faixa atual, o ponto de partida (confirm_starting_belt). Bind: (slug, studentId).
 * Sucesso: volta para a ficha do aluno (seção Graduação, com o aviso) ou, com o campo
 * `lista` (o número da página, nunca um endereço), para "Conferir faixas".
 */
export async function confirmStartingBeltAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canApproveGraduation(membership.role, membership.permissions)) {
    return { status: "error", message: FORBIDDEN };
  }
  const student = uuidSchema.safeParse(studentId);
  if (!student.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, CONFIRM_FIELDS);
  const parsed = confirmStartingBeltSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const outOfScope = await inScope(
    studentExists(academy.id, student.data),
    levelInAcademy(academy.id, parsed.data.levelId),
  );
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_starting_belt", {
    p_student_id: student.data,
    p_level_id: parsed.data.levelId,
    p_degree: parsed.data.degree,
    p_belt_since: parsed.data.beltSince,
    p_degree_since: parsed.data.degreeSince as string,
    p_prior_kids_belt: parsed.data.priorKidsBelt as never,
    p_notes: parsed.data.notes as string,
    p_justification: parsed.data.justification as string,
  });
  if (error) {
    if (error.message === "graduation_date_invalid") {
      return {
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { beltSince: [translateDbError(error)] },
        values,
      };
    }
    return (
      graduationFieldError(error, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateGraduationViews(academy.slug, student.data);
  const listPage = pageParam(formData.get("lista"));
  redirect(
    listPage
      ? startingBeltsPath(academy.slug, listPage)
      : graduationDonePath(academy.slug, student.data, "confirmada"),
  );
}

/**
 * Confirma a faixa atual dos alunos marcados em "Conferir faixas" (confirm_starting_belts). Bind:
 * (slug). O formulário manda as linhas em `rows` como JSON (as mesmas 5 chaves da RPC). Tudo ou
 * nada: com uma recusa, nada é gravado. O motivo de quem continua na lista volta em `data.errors`;
 * quem já tinha saído dela (outra pessoa confirmou antes, ou a resposta anterior se perdeu), em
 * `data.left`.
 */
export async function confirmStartingBeltsAction(
  slug: string,
  _prev: ActionState<StartingBeltsResult>,
  formData: FormData,
): Promise<ActionState<StartingBeltsResult>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canApproveGraduation(membership.role, membership.permissions)) {
    return { status: "error", message: FORBIDDEN };
  }
  const parsed = startingBeltRowsSchema.safeParse(jsonField(formData, "rows"));
  if (!parsed.success)
    return { status: "error", message: translateDbError({ message: "invalid_graduation_input" }) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_starting_belts", {
    p_academy_id: academy.id,
    p_rows: parsed.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  // Também quando alguém é recusado: a tela oferecia uma linha que o banco não aceita mais (já
  // confirmada, ficha mudada, aluno arquivado). Sem isto, a lista e o total continuariam velhos.
  revalidateGraduationViews(academy.slug);
  revalidatePath(ROUTE_FILES.studentPage, "page");
  if (data.some((r) => r.error_key !== null)) return { status: "error", ...refusedBelts(data) };
  return {
    status: "success",
    message: beltsConfirmedText(data.length),
    data: { left: data.map((r) => r.student_id), finished: true },
  };
}

/** Anula a graduação mais recente do aluno (void_graduation). Bind: (slug, studentId, graduationId). */
export async function voidGraduationAction(
  slug: string,
  studentId: string,
  graduationId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canApproveGraduation(membership.role, membership.permissions)) {
    return { status: "error", message: FORBIDDEN };
  }
  const ids = z
    .object({ studentId: uuidSchema, graduationId: uuidSchema })
    .safeParse({ studentId, graduationId });
  if (!ids.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, ["reason"]);
  const parsed = voidGraduationSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const outOfScope = await inScope(
    studentExists(academy.id, ids.data.studentId),
    graduationInAcademy(academy.id, ids.data.graduationId),
  );
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_graduation", {
    p_graduation_id: ids.data.graduationId,
    p_reason: parsed.data.reason,
  });
  if (error?.message === "void_reason_required") {
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { reason: [translateDbError(error)] },
      values,
    };
  }
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidateGraduationViews(academy.slug, ids.data.studentId);
  // Vale para a graduação e para a confirmação da faixa, que não tem faixa anterior para voltar.
  return {
    status: "success",
    message: "Registro anulado. A linha fica no histórico, riscada, com o motivo.",
  };
}

/**
 * Salva os critérios da academia de uma trilha (save_belt_system). Bind: (slug, systemId).
 * O formulário manda as faixas em `levels` como JSON (mesmas 8 chaves da RPC).
 */
export async function saveBeltSystemAction(
  slug: string,
  systemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageGraduationRules(membership.role)) return { status: "error", message: FORBIDDEN };
  const system = uuidSchema.safeParse(systemId);
  if (!system.success) return { status: "error", message: NOT_FOUND };
  const parsed = beltSystemRulesSchema.safeParse(jsonField(formData, "levels"));
  if (!parsed.success)
    return { status: "error", message: translateDbError({ message: "invalid_belt_rules" }) };
  const outOfScope = await inScope(systemInAcademy(academy.id, system.data));
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_belt_system", {
    p_system_id: system.data,
    p_levels: parsed.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(graduationRulesPath(academy.slug));
  revalidateGraduationViews(academy.slug);
  revalidatePath(ROUTE_FILES.studentPage, "page");
  return { status: "success", message: "Critérios salvos." };
}

/** Liga ou desliga "Aprova graduações" de um professor (set_graduation_approver). Bind: (slug, membershipId, allowed). */
export async function setGraduationApproverAction(
  slug: string,
  membershipId: string,
  allowed: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.grantGraduationApproval(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(membershipId);
  const flag = z.boolean().safeParse(allowed);
  if (!id.success || !flag.success) return { status: "error", message: NOT_FOUND };
  const outOfScope = await inScope(membershipInAcademy(academy.id, id.data));
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_graduation_approver", {
    p_membership_id: id.data,
    p_allowed: flag.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(`/app/${academy.slug}/team`);
  revalidateGraduationViews(academy.slug);
  return {
    status: "success",
    message: flag.data
      ? "Agora este professor aprova graduações."
      : "Este professor não aprova mais graduações.",
  };
}
