"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  ACCEPT_FIELDS,
  acceptContractSchema,
  AGREE_REQUIRED,
  CONFIRM_REQUIRED,
  contractTextSchema,
  MARKS_REQUIRED,
  marksOf,
  PUBLISH_FIELDS,
} from "@/features/contract/schemas";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { academySubscriptionPath } from "@/lib/billing/domain";
import {
  CONTRACT_DONE_PARAM,
  CONTRACT_PUBLISHED_PARAM,
  PLATFORM_CONTRACT_PATH,
} from "@/lib/contract/domain";
import { requireAcademy } from "@/lib/data/academies";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

// Sprint 21b — publicar uma versão do contrato (equipe BeltFlow) e aceitar a que está em vigor (dono). A conferência daqui
// só evita a ida ao banco: quem decide são publish_platform_contract e accept_platform_contract.

const FORBIDDEN = translateDbError({ message: "forbidden" });

/** Publica a versão que a prévia mostrou. Deu certo: a página volta com o aviso. */
export async function publishContractAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser(PLATFORM_CONTRACT_PATH);
  if (!(await checkPlatformAdmin())) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, [...PUBLISH_FIELDS]);
  const parsed = contractTextSchema.safeParse(values);
  // Os campos ficam na etapa de antes: a mensagem diz o que é.
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]!.message };
  if (values.confirm !== "on") return { status: "error", message: CONFIRM_REQUIRED };
  const { version, title, body, changeSummary } = parsed.data;
  const marks = marksOf(parsed.data);
  if (marks.some((m) => m.never))
    return { status: "error", message: translateDbError({ message: "contract_draft_marks" }) };
  if (marks.length > 0 && values.confirmMarks !== "on")
    return { status: "error", message: MARKS_REQUIRED };
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_platform_contract", {
    p_version: version,
    p_title: title,
    p_body: body,
    p_change_summary: sqlNullable<string>(changeSummary),
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(PLATFORM_CONTRACT_PATH);
  redirect(`${PLATFORM_CONTRACT_PATH}?${CONTRACT_PUBLISHED_PARAM}=1`);
}

/** O texto ou as condições mudaram no meio: a página é refeita com os novos, e a mensagem diz o que olhar. */
function changedMeanwhile(slug: string, message: string): ActionState {
  revalidatePath(`/app/${slug}`, "layout");
  return { status: "error", message: translateDbError({ message }) };
}

/** O dono aceita o texto que está na tela dele. No primeiro aceite, o painel abre; depois, volta para a Assinatura. */
export async function acceptContractAction(
  slug: string,
  next: "home" | "subscription",
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.seeAcademySubscription(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, [...ACCEPT_FIELDS]);
  const parsed = acceptContractSchema.safeParse(values);
  if (!parsed.success) return changedMeanwhile(academy.slug, "contract_changed");
  if (values.agree !== "on")
    return { status: "error", message: AGREE_REQUIRED, fieldErrors: { agree: [AGREE_REQUIRED] } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_platform_contract", {
    p_academy_id: academy.id,
    p_version: parsed.data.version,
    p_sha256: parsed.data.sha256,
    p_terms_sha256: parsed.data.termsSha256,
  });
  if (error?.message === "contract_changed" || error?.message === "contract_terms_changed")
    return changedMeanwhile(academy.slug, error.message);
  if (error) return { status: "error", message: translateDbError(error) };
  // A tela do contrato e a faixa moram no layout.
  revalidatePath(`/app/${academy.slug}`, "layout");
  const page = next === "home" ? `/app/${academy.slug}` : academySubscriptionPath(academy.slug);
  redirect(`${page}?${CONTRACT_DONE_PARAM}=aceito`);
}
