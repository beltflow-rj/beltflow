"use server";

import { revalidatePath } from "next/cache";

import { untyped } from "@/lib/actions/db";
import { requireAcademy } from "@/lib/data/academies";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — "Não mostrar mais" dos primeiros passos (plano, seção 5; contrato 10a, seção 1.4).
// A academia vem de requireAcademy(slug) (o slug da URL, pelo bind); nada do formulário escolhe a
// academia nem a pessoa: o banco grava a dispensa de auth.uid(). Funciona na academia suspensa
// (é preferência pessoal). Só dono e admin (can.seeOnboarding; o banco confere de novo).
//
// API para a frente TELAS: dismissOnboardingAction(slug) no formato de useActionState (depois do
// bind); o formulário não precisa de campo nenhum. Sucesso: o início é revalidado e o cartão some.

export async function dismissOnboardingAction(
  slug: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.seeOnboarding(membership.role))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  const supabase = untyped(await createClient());
  const { error } = await supabase.rpc("dismiss_onboarding", { p_academy_id: academy.id });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(`/app/${slug}`);
  return { status: "success" };
}
