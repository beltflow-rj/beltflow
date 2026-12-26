"use server";

import { revalidatePath } from "next/cache";

import { requireAcademy } from "@/lib/data/academies";
import { instructorUpdatedAt } from "@/lib/data/instructors";
import { repeatedSend } from "@/lib/data/repeated-send";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { loadSection } from "@/lib/sections";
import { keepBrazilCode } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";
import { instructorSchema, settingsSchema } from "@/lib/validations/students";

export async function updateSettingsAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const values = formValues(formData, ["name", "timezone", "phone", "city", "state"]);
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const d = parsed.data;
  const saved = await loadSection(getAcademySettings(academy.id));
  if (!saved.ok) return { status: "error", message: GENERIC_ERROR, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_academy_settings", {
    p_academy_id: academy.id,
    p_name: d.name,
    p_timezone: d.timezone,
    p_phone: keepBrazilCode(d.phone, saved.value.phone),
    p_city: d.city,
    p_state: d.state,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(`/app/${slug}`, "layout");
  return { status: "success", message: "Configurações salvas.", values };
}

export async function saveInstructorAction(
  slug: string,
  instructorId: string | null,
  prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const id = instructorId ? uuidSchema.safeParse(instructorId) : null;
  if (id && !id.success) return { status: "error", message: "Professor inválido." };
  const values = formValues(formData, [
    "fullName",
    "belt",
    "degree",
    "membershipId",
    "active",
    "updatedAt",
  ]);
  const parsed = instructorSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const d = parsed.data;
  if (id) {
    // A ficha mudou depois que a tela abriu: gravar agora desfaria a mudança da outra pessoa.
    let current: string | null;
    try {
      current = await instructorUpdatedAt(academy.id, id.data);
    } catch {
      return { status: "error", message: GENERIC_ERROR, values };
    }
    if (current !== null && current !== values.updatedAt)
      return { status: "error", message: translateDbError({ message: "stale_record" }), values };
  }
  const saved = (): ActionState => {
    revalidatePath(`/app/${slug}/instructors`);
    return {
      status: "success",
      message: instructorId ? "Professor atualizado." : "Professor cadastrado.",
    };
  };
  if (!id) {
    const row = {
      ...{ full_name: d.fullName, belt: d.belt || null, degree: d.degree },
      ...{ membership_id: d.membershipId || null, active: true },
    };
    try {
      if (await repeatedSend("instructors", academy.id, row, prev)) return saved();
    } catch {
      return { status: "error", message: GENERIC_ERROR, values };
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_instructor", {
    p_academy_id: academy.id,
    p_instructor_id: sqlNullable(id?.data),
    p_full_name: d.fullName,
    p_belt: sqlNullable(d.belt),
    p_degree: sqlNullable(d.degree),
    p_membership_id: sqlNullable(d.membershipId),
    p_active: instructorId ? d.active : true,
  });
  if (error?.code === "23505") {
    // Índice único instructors_membership_idx: dois gestores ligaram o mesmo acesso ao mesmo tempo.
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { membershipId: ["Este acesso ao painel já está ligado a outro professor."] },
      values,
    };
  }
  if (error?.message === "not_found" && d.membershipId) {
    // save_instructor só liga acessos ativos de dono, admin ou professor desta academia. A lista
    // da página já filtra isso; aqui o acesso mudou (suspenso, removido ou virou Financeiro)
    // depois que a página abriu. Professores não são apagados, então o motivo é o acesso.
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: {
        membershipId: [
          "Este acesso ao painel não pode mais ser ligado a um professor. Recarregue a página para ver os acessos disponíveis.",
        ],
      },
      values,
    };
  }
  if (error) return { status: "error", message: translateDbError(error), values };
  return saved();
}
