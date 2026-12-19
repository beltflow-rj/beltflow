"use server";

import {
  type AuditFilters,
  isAuditCursor,
  isAuditKind,
  validAuditFilters,
} from "@/lib/audit/domain";
import { requireAcademy } from "@/lib/data/academies";
import { type AuditPage, listAuditFeed } from "@/lib/data/audit";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

// "Carregar mais" do histórico de alterações (Sprint 06b). O slug vem da URL (bind na página) e a
// academia é resolvida no servidor; os filtros e o cursor vêm do cliente e são conferidos de novo
// aqui, antes da RPC audit_feed (que confere tudo mais uma vez: só o dono, só a academia dele).

export type LoadMoreAuditResult = { ok: true; page: AuditPage } | { ok: false; message: string };

const FORBIDDEN = translateDbError({ message: "forbidden" });
const INVALID = translateDbError({ message: "invalid_cursor" });

/** Os filtros que chegaram do cliente, no formato certo (sem confiar no tipo do TypeScript). */
function readFilters(value: unknown): AuditFilters | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.from !== "string" || typeof raw.to !== "string") return null;
  if (raw.actorId !== null && typeof raw.actorId !== "string") return null;
  if (raw.kind !== null && !isAuditKind(raw.kind)) return null;
  return { from: raw.from, to: raw.to, actorId: raw.actorId, kind: raw.kind };
}

export async function loadMoreAuditAction(
  slug: string,
  filters: unknown,
  cursor: unknown,
): Promise<LoadMoreAuditResult> {
  const ctx = await requireAcademy(slug);
  if (!can.seeAudit(ctx.membership.role)) return { ok: false, message: FORBIDDEN };
  const settings = await getAcademySettings(ctx.academy.id);
  const parsed = readFilters(filters);
  if (!parsed || !validAuditFilters(parsed, todayIn(settings.timezone)) || !isAuditCursor(cursor))
    return { ok: false, message: INVALID };
  try {
    return { ok: true, page: await listAuditFeed(ctx, parsed, cursor) };
  } catch {
    return { ok: false, message: GENERIC_ERROR };
  }
}
