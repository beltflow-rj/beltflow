import "server-only";

import {
  type AuditEntry,
  type AuditFilters,
  type AuditKind,
  isAuditCursor,
  isAuditKind,
  parseAuditChanges,
} from "@/lib/audit/domain";
import type { AcademyContext } from "@/lib/data/academies";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

// DAL do histórico de alterações (Sprint 06b; contrato em docs/sprints/sprint-06/CONTRACT_06B.md).
// A academia vem de requireAcademy(slug) (a URL), nunca do cliente; o papel é conferido AQUI
// (can.seeAudit, só o dono) e de novo na RPC audit_feed, que é o único caminho até o audit_logs
// (sem SELECT direto desde a migration 20261225000100). O texto vem pronto do banco, montado pelo
// mapa de campos com negação por padrão: aqui não se lê nenhum dado bruto do log.

const FEED_ERROR = "Falha ao carregar o histórico de alterações.";
const ACTORS_ERROR = "Falha ao carregar as pessoas do histórico.";

export type AuditPage = {
  entries: AuditEntry[];
  /** Cursor da próxima página ("Carregar mais"); null = acabou. */
  nextCursor: string | null;
};

export type AuditActor = { id: string; name: string };

const EMPTY: AuditPage = { entries: [], nextCursor: null };

/**
 * Uma página (50 linhas) do histórico da academia, do mais novo ao mais antigo, com os filtros.
 * Quem não é dono recebe a página vazia (a tela já devolve 404). Cursor fora do formato também
 * dá a página vazia, sem ir ao banco.
 */
export async function listAuditFeed(
  ctx: AcademyContext,
  filters: AuditFilters,
  cursor: string | null = null,
): Promise<AuditPage> {
  if (!can.seeAudit(ctx.membership.role)) return EMPTY;
  if (cursor !== null && !isAuditCursor(cursor)) return EMPTY;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("audit_feed", {
    p_academy_id: ctx.academy.id,
    p_from: filters.from,
    p_to: filters.to,
    ...(filters.actorId ? { p_actor_id: filters.actorId } : {}),
    ...(filters.kind ? { p_kind: filters.kind } : {}),
    ...(cursor ? { p_cursor: cursor } : {}),
  });
  if (error) throw new Error(FEED_ERROR);
  const rows = data ?? [];
  const entries: AuditEntry[] = rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    day: r.day,
    time: r.time_label,
    actorId: r.actor_id ?? null,
    actorName: r.actor_name,
    kind: isAuditKind(r.kind) ? (r.kind as AuditKind) : null,
    action: r.action,
    title: r.title,
    subject: r.subject ?? null,
    changes: parseAuditChanges(r.changes),
  }));
  const last = rows.at(-1);
  return { entries, nextCursor: last && last.has_more ? last.cursor : null };
}

/** As pessoas que aparecem no histórico da academia (filtro "Pessoa"), em ordem de nome. */
export async function listAuditActors(ctx: AcademyContext): Promise<AuditActor[]> {
  if (!can.seeAudit(ctx.membership.role)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("audit_actors", { p_academy_id: ctx.academy.id });
  if (error) throw new Error(ACTORS_ERROR);
  return (data ?? []).map((r) => ({ id: r.actor_id, name: r.actor_name }));
}
