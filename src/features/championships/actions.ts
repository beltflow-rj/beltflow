"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  CHAMPIONSHIP_FIELDS,
  type ChampionshipInput,
  championshipPayload,
  championshipSchema,
  CHAMPIONSHIPS_FORBIDDEN,
  CHAMPIONSHIPS_INVALID,
  ENTRY_FIELDS,
  entryPayload,
  entrySchema,
  OFFICIAL_URL_MESSAGE,
  RESULT_FIELDS,
  resultSchema,
} from "@/features/championships/schemas";
import { untyped } from "@/lib/actions/db";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  championshipMedalsPath,
  championshipPath,
  championshipsPath,
  PLATFORM_CHAMPIONSHIPS_PATH,
  platformChampionshipPath,
} from "@/lib/championships/domain";
import { requireAcademy } from "@/lib/data/academies";
import { listChampionships } from "@/lib/data/championships";
import { findTwice, isRecent } from "@/lib/data/repeated-send";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Ações dos campeonatos (Sprint 08b; contrato, seção 2). Regra de todas: o slug vem da URL e a
// academia é resolvida no servidor (requireAcademy); o academy_id NUNCA vem do formulário (um
// campo academy_id enviado é ignorado). Os ids do evento e da inscrição vêm do bind da página e
// são validados aqui. A checagem do papel (can.*) só evita a ida ao banco e dá a mensagem certa:
// quem autoriza são as RPCs (papel, alunos das turmas do professor, evento visível para a
// academia, catálogo só pela plataforma). As do catálogo BeltFlow conferem checkPlatformAdmin aqui e
// platform_admins no banco. Os erros do banco saem só traduzidos. Nada aqui busca o site oficial
// do evento (C2): o link só é conferido no formato.

/** O que muda quando um evento, um atleta ou um resultado da academia muda. */
function revalidateAcademyChampionships(slug: string, championshipId?: string) {
  revalidatePath(championshipsPath(slug));
  revalidatePath(championshipMedalsPath(slug));
  if (championshipId) revalidatePath(championshipPath(slug, championshipId));
  // A seção "Campeonatos" da ficha do aluno e do portal.
  revalidatePath(`/app/${slug}/students/[studentId]`, "page");
  revalidatePath("/portal/[academySlug]", "layout");
}

/** O catálogo aparece em todas as academias: lista e ficha delas, o portal e o editor. */
function revalidateCatalog(championshipId?: string) {
  revalidatePath(PLATFORM_CHAMPIONSHIPS_PATH);
  if (championshipId) revalidatePath(platformChampionshipPath(championshipId));
  revalidatePath("/app/[academySlug]", "layout");
  revalidatePath("/portal/[academySlug]", "layout");
}

/** O id do bind da página, ou null. */
function readId(value: unknown): string | null {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

/** null (criar) ou um uuid válido (editar); undefined = id inválido. */
function readOptionalId(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return readId(value) ?? undefined;
}

async function rpc(name: string, args: Record<string, unknown>) {
  const supabase = untyped(await createClient());
  return supabase.rpc(name, args);
}

function fieldError(field: string, message: string, values: Record<string, string>): ActionState {
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: { [field]: [message] },
    values,
  };
}

/** Erro do banco de um evento: o link vai para o campo; o resto, traduzido. */
function championshipDbError(
  error: { message?: string; code?: string },
  values: Record<string, string>,
): ActionState {
  if (error.message === "championship_invalid_url")
    return fieldError("officialUrl", OFFICIAL_URL_MESSAGE, values);
  return { status: "error", message: translateDbError(error), values };
}

// ---------------------------------------------------------------------------- evento da academia
/** O evento que este mesmo envio já criou, ou null (repeatedSend): igual em tudo e feito há pouco. */
async function findSentChampionship(
  academyId: string,
  sent: ChampionshipInput,
): Promise<string | null> {
  const month = sent.startsOn.slice(0, 7);
  const same = (await listChampionships(academyId, { month })).find(
    (c) =>
      c.isAcademyEvent &&
      c.checkedAt !== null &&
      isRecent(c.checkedAt) &&
      (Object.keys(sent) as (keyof typeof sent)[]).every(
        (key) => (c[key] ?? "") === (sent[key] ?? ""),
      ),
  );
  return same?.id ?? null;
}

/**
 * "Novo evento da academia" (championshipId null) ou edição de um evento DELA
 * (save_academy_championship; dono e admin). O banco recusa editar o do catálogo
 * (championship_not_editable) e marca a conferência como agora. Sucesso: abre a ficha do evento.
 */
export async function saveAcademyChampionshipAction(
  slug: string,
  championshipId: string | null,
  prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readOptionalId(championshipId);
  if (id === undefined) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageAcademyChampionships(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };
  const values = formValues(formData, [...CHAMPIONSHIP_FIELDS]);
  const parsed = championshipSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const done = (savedId: string) => {
    revalidateAcademyChampionships(academy.slug, savedId);
    redirect(championshipPath(academy.slug, savedId));
  };
  if (id === null) {
    let sentBefore: string | null;
    try {
      sentBefore = await findTwice(prev, () => findSentChampionship(academy.id, parsed.data));
    } catch {
      return { status: "error", message: GENERIC_ERROR, values };
    }
    if (sentBefore) done(sentBefore);
  }

  const { data, error } = await rpc("save_academy_championship", {
    p_academy_id: academy.id,
    p_championship_id: id,
    p_payload: championshipPayload(parsed.data),
  });
  if (error) return championshipDbError(error, values);
  const savedId = readId(data);
  if (!savedId) return { status: "error", message: translateDbError(null), values };

  return done(savedId);
}

/** Arquivar um evento da academia (nunca apaga: os resultados ficam). Dono e admin. */
export async function archiveAcademyChampionshipAction(
  slug: string,
  championshipId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readId(championshipId);
  if (!id) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageAcademyChampionships(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };

  const { error } = await rpc("archive_academy_championship", {
    p_academy_id: academy.id,
    p_championship_id: id,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateAcademyChampionships(academy.slug, id);
  redirect(championshipsPath(academy.slug));
}

// ---------------------------------------------------------------------------- catálogo BeltFlow
/**
 * Evento do catálogo BeltFlow (platform_save_championship): só a equipe da plataforma. Sucesso:
 * volta à lista do editor.
 */
export async function platformSaveChampionshipAction(
  championshipId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = readOptionalId(championshipId);
  await requireUser(id ? platformChampionshipPath(id) : PLATFORM_CHAMPIONSHIPS_PATH);
  if (!(await checkPlatformAdmin())) return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };
  if (id === undefined) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  const values = formValues(formData, [...CHAMPIONSHIP_FIELDS]);
  const parsed = championshipSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { data, error } = await rpc("platform_save_championship", {
    p_championship_id: id,
    p_payload: championshipPayload(parsed.data),
  });
  if (error) return championshipDbError(error, values);
  const savedId = readId(data);
  if (!savedId) return { status: "error", message: translateDbError(null), values };

  revalidateCatalog(savedId);
  redirect(PLATFORM_CHAMPIONSHIPS_PATH);
}

/** Arquivar um evento do catálogo BeltFlow (só a plataforma). */
export async function platformArchiveChampionshipAction(
  championshipId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  await requireUser(PLATFORM_CHAMPIONSHIPS_PATH);
  if (!(await checkPlatformAdmin())) return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };
  const id = readId(championshipId);
  if (!id) return { status: "error", message: CHAMPIONSHIPS_INVALID };

  const { error } = await rpc("platform_archive_championship", { p_championship_id: id });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateCatalog(id);
  return { status: "success", message: "Evento arquivado." };
}

// ---------------------------------------------------------------------------- atletas e resultados
/**
 * Marcar um aluno no evento (entryId null) ou editar a inscrição (save_competition_entry). Dono e
 * admin; o professor só alunos das turmas dele (o banco confere). O evento vem do bind.
 */
export async function saveCompetitionEntryAction(
  slug: string,
  championshipId: string,
  entryId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const eventId = readId(championshipId);
  const id = readOptionalId(entryId);
  if (!eventId || id === undefined) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageCompetitionEntries(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };
  const values = formValues(formData, [...ENTRY_FIELDS]);
  const parsed = entrySchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("save_competition_entry", {
    p_academy_id: academy.id,
    p_entry_id: id,
    p_payload: entryPayload(eventId, parsed.data),
  });
  if (error) {
    if (error.message === "competition_entry_duplicate")
      return fieldError("weightDivision", translateDbError(error), values);
    return { status: "error", message: translateDbError(error), values };
  }

  revalidateAcademyChampionships(academy.slug, eventId);
  return { status: "success", message: id ? "Inscrição atualizada." : "Atleta marcado no evento." };
}

/** Tirar o atleta do evento (delete_competition_entry): só sem resultado. */
export async function deleteCompetitionEntryAction(
  slug: string,
  championshipId: string,
  entryId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const eventId = readId(championshipId);
  const id = readId(entryId);
  if (!eventId || !id) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageCompetitionEntries(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };

  const { error } = await rpc("delete_competition_entry", {
    p_academy_id: academy.id,
    p_entry_id: id,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateAcademyChampionships(academy.slug, eventId);
  return { status: "success", message: "Atleta tirado do evento." };
}

/**
 * Lançar (ou trocar) o resultado da inscrição (record_competition_result): só a partir do início
 * do evento e nunca para quem desistiu (o banco confere os dois).
 */
export async function recordCompetitionResultAction(
  slug: string,
  championshipId: string,
  entryId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const eventId = readId(championshipId);
  const id = readId(entryId);
  if (!eventId || !id) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageCompetitionEntries(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };
  const values = formValues(formData, [...RESULT_FIELDS]);
  const parsed = resultSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("record_competition_result", {
    p_academy_id: academy.id,
    p_entry_id: id,
    p_placement: parsed.data.placement,
    p_notes: parsed.data.notes,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateAcademyChampionships(academy.slug, eventId);
  return { status: "success", message: "Resultado registrado." };
}

/** Apagar o resultado lançado (clear_competition_result). */
export async function clearCompetitionResultAction(
  slug: string,
  championshipId: string,
  entryId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const eventId = readId(championshipId);
  const id = readId(entryId);
  if (!eventId || !id) return { status: "error", message: CHAMPIONSHIPS_INVALID };
  if (!can.manageCompetitionEntries(membership.role))
    return { status: "error", message: CHAMPIONSHIPS_FORBIDDEN };

  const { error } = await rpc("clear_competition_result", {
    p_academy_id: academy.id,
    p_entry_id: id,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateAcademyChampionships(academy.slug, eventId);
  return { status: "success", message: "Resultado apagado." };
}
