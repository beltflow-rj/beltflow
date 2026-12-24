import { Award, Ban } from "lucide-react";

import { formatDateTimeBR } from "@/lib/students/domain";

import { DownloadCertificate } from "./certificate-links";
import { IssueCertificate } from "./issue-certificate";
import { RevokeCertificate } from "./revoke-certificate";
import type { CertificateRecord } from "./view";

/**
 * "Por Ana Souza, em 19/12/2026, 12:57. Motivo: …", ou, sem o nome de quem cancelou,
 * "Em 19/12/2026, 12:57. Motivo: …" (o "Cancelado" já está na linha de cima).
 */
export function revokedDetail(
  record: Pick<CertificateRecord, "revokerName" | "revokedAt" | "revocationReason">,
  timeZone: string,
): string {
  const when = record.revokedAt ? formatDateTimeBR(record.revokedAt, timeZone) : null;
  const who = record.revokerName
    ? `Por ${record.revokerName}${when ? `, em ${when}` : ""}.`
    : when
      ? `Em ${when}.`
      : "";
  const reason = record.revocationReason ? `Motivo: ${record.revocationReason}` : "";
  return [who, reason].filter(Boolean).join(" ");
}

/** Um certificado cancelado: número riscado, quem cancelou, quando e o motivo. */
export function RevokedCertificateLine({
  record,
  timeZone,
}: {
  record: CertificateRecord;
  timeZone: string;
}) {
  return (
    <li className="grid gap-0.5 text-sm">
      <p className="flex flex-wrap items-center gap-x-2">
        <Ban className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <span className="font-semibold">Cancelado</span>
        <span className="text-muted-foreground tabular-nums line-through">
          Certificado nº {record.number}
        </span>
      </p>
      <p className="wrap-anywhere">{revokedDetail(record, timeZone)}</p>
    </li>
  );
}

/**
 * O certificado de um passo certificável da graduação (ficha do aluno e lista por data): o ativo,
 * com "Baixar certificado" e, para quem pode, "Cancelar certificado"; sem ativo, "Emitir
 * certificado" para quem pode; e os cancelados, riscados. Quem só vê (admin, professor sem a marca)
 * baixa e lê. O financeiro nem recebe esta peça.
 */
export function CertificateStep({
  slug,
  graduationId,
  studentLabel,
  active,
  revoked,
  timeZone,
  canIssue,
  canRevoke,
}: {
  slug: string;
  graduationId: string;
  /** "Ana Souza, faixa azul em 10/12/2026". */
  studentLabel: string;
  active: CertificateRecord | null;
  revoked: readonly CertificateRecord[];
  timeZone: string;
  /** canIssueCertificate. */
  canIssue: boolean;
  /** canRevokeCertificate do ativo (o professor só cancela o que ele emitiu). */
  canRevoke: boolean;
}) {
  return (
    <div className="grid gap-2">
      {active ? (
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <Award className="text-primary size-4 shrink-0" aria-hidden />
          <span className="font-semibold tabular-nums">Certificado nº {active.number}</span>
          <span className="text-muted-foreground">
            emitido em {formatDateTimeBR(active.issuedAt, timeZone)}
            {active.issuerName ? ` por ${active.issuerName}` : ""}
          </span>
        </p>
      ) : !canIssue ? (
        <p className="text-muted-foreground text-sm">Sem certificado emitido.</p>
      ) : null}
      {/* "Baixar certificado" e "Cancelar certificado" lado a lado. O cancelamento fica sempre na
          mesma posição, com o certificado como chave: depois de cancelar (a página recarrega sem o
          ativo), a confirmação "Certificado cancelado." continua na tela; emitido outro, ela sai. */}
      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {active ? (
          <DownloadCertificate
            slug={slug}
            certificateId={active.id}
            label={`nº ${active.number}`}
          />
        ) : null}
        {active && canRevoke ? (
          <RevokeCertificate
            key={active.id}
            slug={slug}
            certificateId={active.id}
            label={`nº ${active.number} de ${studentLabel}`}
            revoked={false}
          />
        ) : !active && revoked[0] ? (
          <RevokeCertificate
            key={revoked[0].id}
            slug={slug}
            certificateId={revoked[0].id}
            label={`nº ${revoked[0].number} de ${studentLabel}`}
            revoked
          />
        ) : null}
      </div>
      {/* A chave é o último cancelado: ao cancelar o que acabou de sair, o "emitido" dele sai. */}
      {canIssue ? (
        <IssueCertificate
          key={revoked[0]?.id ?? "none"}
          slug={slug}
          graduationId={graduationId}
          label={studentLabel}
          issuable={active === null}
        />
      ) : null}
      {revoked.length > 0 ? (
        <ul className="grid gap-2" aria-label="Certificados cancelados">
          {revoked.map((r) => (
            <RevokedCertificateLine key={r.id} record={r} timeZone={timeZone} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
