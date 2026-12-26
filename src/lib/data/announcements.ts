import "server-only";

import { z } from "zod";

import { dbDate, dbTimestamp, dbUuid, parseRows } from "@/lib/actions/db";
import { type Announcement, ANNOUNCEMENT_AUDIENCES } from "@/lib/announcements/domain";
import { byPtName, isUuid } from "@/lib/data/classes";
import { recently } from "@/lib/data/repeated-send";
import { createClient } from "@/lib/supabase/server";

// Sprint 14 — o Mural do lado da equipe. A RLS mostra os recados a toda a equipe ativa da academia; quem escreve são
// as funções do banco (src/features/announcements/actions.ts). O portal lê por outra porta: portal_announcements.

const LOAD_ERROR = "Falha ao carregar os recados.";

/** Quantos a página mostra dos que terminaram, que ainda podem voltar, e dos tirados. A exportação leva todos. */
export const ENDED_ANNOUNCEMENTS_LIMIT = 30;
export const WITHDRAWN_ANNOUNCEMENTS_LIMIT = 10;

// Há duas chaves de announcements para profiles: o autor é a de quem publicou.
const COLUMNS =
  "id, title, body, audience, expires_on, published_at, edited_at, withdrawn_at, updated_at, author:profiles!announcements_created_by_fkey(full_name), announcement_classes(classes(id, name, archived_at))";

const rowSchema = z
  .object({
    id: dbUuid,
    title: z.string(),
    body: z.string(),
    audience: z.enum(ANNOUNCEMENT_AUDIENCES),
    expires_on: dbDate,
    published_at: dbTimestamp,
    edited_at: dbTimestamp.nullable(),
    withdrawn_at: dbTimestamp.nullable(),
    updated_at: dbTimestamp,
    // Quem saiu da equipe: a RLS esconde o nome, e o recado fica sem autor.
    author: z.object({ full_name: z.string() }).nullable(),
    announcement_classes: z.array(
      z.object({
        classes: z.object({ id: dbUuid, name: z.string(), archived_at: dbTimestamp.nullable() }),
      }),
    ),
  })
  .transform((r): Announcement => ({
    id: r.id,
    title: r.title,
    body: r.body,
    audience: r.audience,
    classes: r.announcement_classes
      .map(({ classes: c }) => ({ id: c.id, name: c.name, archived: c.archived_at !== null }))
      .sort((a, b) => byPtName(a.name, b.name)),
    expiresOn: r.expires_on,
    publishedAt: r.published_at,
    editedAt: r.edited_at,
    withdrawnAt: r.withdrawn_at,
    authorName: r.author?.full_name.trim() || null,
    updatedAt: r.updated_at,
  }));

/** Os que valem hoje (`today`: o dia da academia, AAAA-MM-DD), do mais novo ao mais antigo. */
export async function listLiveAnnouncements(
  academyId: string,
  today: string,
): Promise<Announcement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select(COLUMNS)
    .eq("academy_id", academyId)
    .is("withdrawn_at", null)
    .gte("expires_on", today)
    .order("published_at", { ascending: false })
    .order("id");
  if (error) throw new Error(LOAD_ERROR);
  return parseRows(rowSchema, data, LOAD_ERROR);
}

/** Os últimos que terminaram, depois os últimos tirados, e quantos há ao todo. */
export async function listPastAnnouncements(
  academyId: string,
  today: string,
): Promise<{ items: Announcement[]; total: number }> {
  const supabase = await createClient();
  const past = () =>
    supabase.from("announcements").select(COLUMNS, { count: "exact" }).eq("academy_id", academyId);
  const [ended, withdrawn] = await Promise.all([
    past()
      .is("withdrawn_at", null)
      .lt("expires_on", today)
      .order("expires_on", { ascending: false })
      .order("published_at", { ascending: false })
      .order("id")
      .limit(ENDED_ANNOUNCEMENTS_LIMIT),
    past()
      .not("withdrawn_at", "is", null)
      .order("withdrawn_at", { ascending: false })
      .order("id")
      .limit(WITHDRAWN_ANNOUNCEMENTS_LIMIT),
  ]);
  if (ended.error || withdrawn.error) throw new Error(LOAD_ERROR);
  const items = parseRows(rowSchema, [...ended.data, ...withdrawn.data], LOAD_ERROR);
  return {
    items,
    total: (ended.count ?? ended.data.length) + (withdrawn.count ?? withdrawn.data.length),
  };
}

/** Um recado desta academia, valendo ou não. null: id inválido, inexistente ou de outra academia. */
export async function getAnnouncement(academyId: string, id: string): Promise<Announcement | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select(COLUMNS)
    .eq("academy_id", academyId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(LOAD_ERROR);
  return data ? (parseRows(rowSchema, [data], LOAD_ERROR)[0] ?? null) : null;
}

/**
 * O recado que este mesmo envio já publicou, ou null (repeatedSend): o mesmo texto, até o mesmo dia e para as mesmas
 * turmas. Para outra turma é outro recado, e o que foi tirado não conta.
 */
export async function findSentAnnouncement(
  academyId: string,
  userId: string,
  sent: { title: string; body: string; classIds: readonly string[]; expiresOn: string },
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("id, title, body, expires_on, announcement_classes(class_id)")
    .eq("academy_id", academyId)
    .eq("created_by", userId)
    .is("withdrawn_at", null)
    .gt("created_at", recently());
  if (error) throw new Error(LOAD_ERROR);
  const classes = (ids: readonly string[]) => [...new Set(ids)].sort().join();
  const same = data.find(
    (a) =>
      a.title === sent.title &&
      a.body === sent.body &&
      a.expires_on === sent.expiresOn &&
      classes(a.announcement_classes.map((c) => c.class_id)) === classes(sent.classIds),
  );
  return same?.id ?? null;
}
