import "server-only";

import { notFound } from "next/navigation";
import { z } from "zod";

import type { MessageTemplate, TemplateKind } from "@/lib/actions/domain";
import { getPortalAccount } from "@/lib/auth/portal";
import { todayIn } from "@/lib/classes/domain";
import { getMyAcademies } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { dbErrorKey } from "@/lib/errors";
import { groupOverdue, type OverdueStudent } from "@/lib/finance/overdue";
import { NOTICE_KINDS, type NoticeKind } from "@/lib/notices/domain";
import { type ReachRow, summarizeReach } from "@/lib/notices/reach";
import { fetchAllRows } from "@/lib/paging";
import { pushEndpoint } from "@/lib/push/endpoint";
import { createClient } from "@/lib/supabase/server";

// DAL dos avisos (Sprint 20b; contrato docs/sprints/sprint-20/CONTRACT_20B.md, seção 2). Tudo por função do banco, que
// confere quem chamou. Os aparelhos ninguém lista: o app só pergunta por este.

const isKind = (value: string): value is NoticeKind =>
  (NOTICE_KINDS as readonly string[]).includes(value);

export type MyNotice = { kind: NoticeKind | "email"; academyOn: boolean; wanted: boolean };

/** Os avisos que servem para a pessoa nesta academia. Vazio: o acesso dela não recebe nenhum. */
export async function myNoticePreferences(slug: string): Promise<MyNotice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_notice_preferences", { p_academy_slug: slug });
  if (error) {
    if (dbErrorKey(error)) notFound();
    throw new Error("Falha ao carregar os avisos.");
  }
  return (data ?? []).flatMap((row) =>
    row.kind === "email" || isKind(row.kind)
      ? [{ kind: row.kind, academyOn: row.academy_on, wanted: row.wanted }]
      : [],
  );
}

/** As academias da pessoa, na equipe ou no portal. É a porta das ações do aparelho e das escolhas dela. */
export async function myNoticeAcademies(): Promise<string[]> {
  const [academies, portal] = await Promise.all([getMyAcademies(), getPortalAccount()]);
  return [
    ...new Set(
      [...academies, ...portal.contexts.map((c) => ({ slug: c.academySlug }))].map((a) => a.slug),
    ),
  ];
}

// ---------------------------------------------------------------- o que a academia liga

/** Dono e administrador. */
export async function noticeSettings(
  academyId: string,
): Promise<{ kind: NoticeKind; enabled: boolean }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("notice_settings", { p_academy_id: academyId });
  if (error) throw new Error("Falha ao carregar os avisos da academia.");
  return (data ?? []).flatMap((row) =>
    isKind(row.kind) ? [{ kind: row.kind, enabled: row.enabled }] : [],
  );
}

/** Quem recebe no celular e quem ainda não. Dono e administrador. */
export async function noticeReach(academyId: string) {
  const supabase = await createClient();
  const rows = await fetchAllRows(
    (from, to) =>
      supabase.rpc("notice_reach", { p_academy_id: academyId }, { count: "exact" }).range(from, to),
    "Falha ao carregar quem recebe os avisos.",
  );
  return summarizeReach(rows as ReachRow[]);
}

// ---------------------------------------------------------------- quem atrasou

/** null: a marca foi desligada enquanto a página estava aberta. */
export async function listOverdue(
  academy: { id: string; name: string },
  templates: Record<TemplateKind, MessageTemplate>,
): Promise<{ students: OverdueStudent[]; hasMore: boolean } | null> {
  const supabase = await createClient();
  const [{ data, error }, { timezone }] = await Promise.all([
    supabase.rpc("overdue_students", { p_academy_id: academy.id }),
    getAcademySettings(academy.id),
  ]);
  if (error?.message === "forbidden") return null;
  if (error) throw new Error("Falha ao carregar quem atrasou.");
  const students = groupOverdue(data ?? [], {
    today: todayIn(timezone),
    academyName: academy.name,
    template: templates.invoice_overdue,
  });
  return { students, hasMore: data?.[0]?.has_more ?? false };
}

// ---------------------------------------------------------------- este aparelho

/** O que o navegador entrega ao ligar os avisos. */
export const pushDeviceSchema = z.object({
  endpoint: z.string().refine((value) => pushEndpoint(value) !== null),
  p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

export async function registerPushDevice(slug: string, device: PushDevice) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_push_device", {
    p_academy_slug: slug,
    p_endpoint: device.endpoint,
    p_p256dh: device.p256dh,
    p_auth: device.auth,
  });
  return error;
}

/** O aparelho é da conta conectada: os avisos de quem entrou nele antes, sem "Sair", param. Não liga nada. */
export async function settlePushDevice(endpoint: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("settle_push_device", { p_endpoint: endpoint });
  return error;
}

/** Este aparelho está ligado para esta pessoa? null: não deu para saber. */
export async function pushDeviceStatus(slug: string, endpoint: string): Promise<boolean | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("push_device_status", {
    p_academy_slug: slug,
    p_endpoint: endpoint,
  });
  return error ? null : data === true;
}

/** Sem `slug`, em todas as academias. */
export async function removePushDevice(endpoint: string, slug?: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_push_device", {
    p_endpoint: endpoint,
    ...(slug ? { p_academy_slug: slug } : {}),
  });
  return error;
}

/**
 * O navegador trocou o endereço do aparelho. O novo entra só onde o velho estava ligado para esta mesma pessoa: aparelho
 * que ela não ligou, ou que já desligou, continua desligado. Devolve em quantas academias trocou.
 */
export async function renewPushDevice(oldEndpoint: string, device: PushDevice): Promise<number> {
  let renewed = 0;
  for (const slug of await myNoticeAcademies()) {
    if ((await pushDeviceStatus(slug, oldEndpoint)) !== true) continue;
    if ((await registerPushDevice(slug, device)) === null) renewed += 1;
  }
  if (renewed > 0 && oldEndpoint !== device.endpoint) await removePushDevice(oldEndpoint);
  return renewed;
}
