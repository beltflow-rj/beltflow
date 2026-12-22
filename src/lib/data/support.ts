import "server-only";

import { z } from "zod";

import {
  SUPPORT_KINDS,
  SUPPORT_STATUSES,
  type SupportKind,
  type SupportStatus,
} from "@/features/support/schemas";
import { dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import { translateDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

// Sprint 10a — o DAL do "Fale com a BeltFlow" (contrato 10a, seções 1.5 e 2). A academia vem de
// requireAcademy(slug) em quem chama; a página de origem vem do servidor (cabeçalho
// x-beltflow-pathname), nunca do formulário. O banco confere o vínculo (qualquer membro ativo, também
// na academia suspensa), o limite de tentativas e o tamanho do texto. As funções da plataforma
// (platform_support_messages, set_support_message_status) conferem platform_admins no banco.
//
// Tipos provisórios: enquanto src/types/database.ts não tiver as funções da 10a, o cliente vai sem
// tipo (`untyped`) e todo retorno passa por Zod.
//
// API para a frente TELAS:
//   mySupportMessages(academyId)          → SupportMessage[] (só as da própria pessoa, mais novas antes)
//   platformSupportMessages(status?)      → PlatformSupportMessage[] (só a equipe BeltFlow)
//   platformNewSupportCount()             → number (as "Nova", para o menu da plataforma)
// As gravações (sendSupportMessage, setSupportMessageStatus) são chamadas pelas ações de
// src/features/support/actions.ts.

const MY_ERROR = "Falha ao carregar as suas mensagens.";
const PLATFORM_ERROR = "Falha ao carregar as mensagens.";
/** O que a tela e o filtro "Página" usam quando a mensagem veio sem a página de origem. */
const NO_PAGE_PATH = "/";

export type SupportMessage = {
  id: string;
  kind: SupportKind;
  body: string;
  /** A página de origem. "/" quando a mensagem foi gravada sem ela. */
  pagePath: string;
  status: SupportStatus;
  createdAt: string;
};

export type PlatformSupportMessage = SupportMessage & {
  academyId: string;
  academyName: string;
  academySlug: string;
  authorName: string;
  /** O e-mail de acesso de quem mandou, para a equipe responder fora do app (UX-M7). */
  authorEmail: string | null;
  statusChangedAt: string | null;
};

const myRowSchema = z.object({
  id: dbUuid,
  kind: z.enum(SUPPORT_KINDS),
  body: z.string(),
  // O banco aceita nulo (send_support_message grava nulo sem o caminho). A linha vale mesmo assim:
  // recusar uma só derrubaria a lista inteira (parseRows confere todas).
  page_path: z.string().nullable(),
  status: z.enum(SUPPORT_STATUSES),
  created_at: dbTimestamp,
});

const platformRowSchema = myRowSchema.extend({
  academy_id: dbUuid,
  academy_name: z.string(),
  academy_slug: z.string(),
  author_name: z.string().nullable(),
  status_changed_at: dbTimestamp.nullable(),
  // Última coluna (20261231000200_pilot_review_fixes.sql, UX-M7).
  author_email: z.string().nullish(),
});

const byNewest = (a: { createdAt: string }, b: { createdAt: string }) =>
  b.createdAt.localeCompare(a.createdAt);

export async function mySupportMessages(academyId: string): Promise<SupportMessage[]> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("my_support_messages", { p_academy_id: academyId });
  if (error) throw new Error(MY_ERROR);
  return parseRows(myRowSchema, data, MY_ERROR)
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      body: row.body,
      pagePath: row.page_path ?? NO_PAGE_PATH,
      status: row.status,
      createdAt: row.created_at,
    }))
    .sort(byNewest);
}

export async function platformSupportMessages(
  status: SupportStatus | null = null,
): Promise<PlatformSupportMessage[]> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("platform_support_messages", { p_status: status });
  if (error) throw new Error(PLATFORM_ERROR);
  return parseRows(platformRowSchema, data, PLATFORM_ERROR)
    .map((row) => ({
      id: row.id,
      academyId: row.academy_id,
      academyName: row.academy_name,
      academySlug: row.academy_slug,
      authorName: row.author_name || "Sem nome",
      authorEmail: row.author_email || null,
      kind: row.kind,
      body: row.body,
      pagePath: row.page_path ?? NO_PAGE_PATH,
      status: row.status,
      createdAt: row.created_at,
      statusChangedAt: row.status_changed_at,
    }))
    .sort(byNewest);
}

/** Quantas mensagens "Nova" (0 quando não carregou: o menu não quebra por isso). */
export async function platformNewSupportCount(): Promise<number> {
  try {
    return (await platformSupportMessages("new")).length;
  } catch {
    return 0;
  }
}

export type SupportWriteResult = { ok: true; id?: string } | { ok: false; message: string };

/** Grava a mensagem. `pagePath` já saneado (sanitizePagePath) e vindo do servidor. */
export async function sendSupportMessage(
  academyId: string,
  kind: SupportKind,
  body: string,
  pagePath: string,
): Promise<SupportWriteResult> {
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("send_support_message", {
    p_academy_id: academyId,
    p_kind: kind,
    p_body: body,
    p_page_path: pagePath,
  });
  if (error) return { ok: false, message: translateDbError(error) };
  const id = dbUuid.safeParse(data);
  return { ok: true, ...(id.success ? { id: id.data } : {}) };
}

/** Muda a situação (só a equipe BeltFlow; o banco confere). */
export async function setSupportMessageStatus(
  id: string,
  status: SupportStatus,
): Promise<SupportWriteResult> {
  const supabase = untyped(await createClient());
  const { error } = await supabase.rpc("set_support_message_status", {
    p_id: id,
    p_status: status,
  });
  if (error) return { ok: false, message: translateDbError(error) };
  return { ok: true };
}
