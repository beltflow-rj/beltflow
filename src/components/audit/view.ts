import { AUDIT_KIND_LABELS, type AuditFilters } from "@/lib/audit/domain";
import { formatDateBR } from "@/lib/students/domain";

// Textos e caminhos da tela do histórico de alterações (Sprint 06b). Puro: usado no servidor e nos
// testes.

export function auditHistoryPath(slug: string): string {
  return `/app/${slug}/settings/history`;
}

/** "De 20/11/2026 a 19/12/2026 · Ana · Pagamentos". */
export function auditSummary(
  filters: AuditFilters,
  actors: { id: string; name: string }[],
): string {
  const parts = [`De ${formatDateBR(filters.from)} a ${formatDateBR(filters.to)}`];
  if (filters.actorId)
    parts.push(actors.find((actor) => actor.id === filters.actorId)?.name ?? "Uma pessoa");
  if (filters.kind) parts.push(AUDIT_KIND_LABELS[filters.kind]);
  return parts.join(" · ");
}
