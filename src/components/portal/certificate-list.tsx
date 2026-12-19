import { Download, ScrollText } from "lucide-react";

import { StatIcon } from "@/components/app/stat-card";
import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { BeltColor } from "@/lib/students/domain";
import { formatDateBR } from "@/lib/students/domain";

import { PortalEmptyState } from "./portal-empty";

/** Certificado ativo (plano, 3.4); os cancelados não vêm. */
export type PortalCertificate = {
  id: string;
  /** Número do certificado ("2026-0007"). */
  number: string;
  /** AAAA-MM-DD. */
  issuedOn: string;
  belt: BeltColor | null;
  degree: number | null;
};

const NEW_TAB = "(abre em nova aba)";

/** Rota do PDF pelo portal (a mesma renderização da 06a, conferida no banco). */
export function portalCertificatePdfPath(slug: string, certificateId: string): string {
  return `/portal/${encodeURIComponent(slug)}/certificados/${encodeURIComponent(certificateId)}/pdf`;
}

/**
 * Certificados com o número, a data e "Baixar PDF". O link é um <a> comum (a resposta é um arquivo)
 * e abre numa aba nova, que mostra o PDF ou baixa, conforme o aparelho. Do Início, são 2 toques:
 * a aba Certificados e o "Baixar PDF".
 */
export function PortalCertificates({
  slug,
  certificates,
}: {
  slug: string;
  certificates: readonly PortalCertificate[];
}) {
  if (certificates.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhum certificado ainda"
        description="Quando a academia emitir um certificado de faixa ou de grau, ele aparece aqui para baixar."
      />
    );
  }
  const sorted = [...certificates].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {sorted.map((certificate) => (
        <li key={certificate.id} className="min-w-0">
          <Card className="h-full gap-4 px-5 sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <StatIcon tone="navy">
                <ScrollText />
              </StatIcon>
              <div className="grid min-w-0 gap-1 pt-0.5">
                <h2 className="text-lg leading-tight font-extrabold tracking-[-0.01em] tabular-nums">
                  Certificado nº {certificate.number}
                </h2>
                <p className="text-muted-foreground text-sm tabular-nums">
                  Emitido em{" "}
                  <time dateTime={certificate.issuedOn}>{formatDateBR(certificate.issuedOn)}</time>
                </p>
                {certificate.belt ? (
                  <BeltChip belt={certificate.belt} degree={certificate.degree} className="mt-1" />
                ) : null}
              </div>
            </div>
            <Button
              asChild
              variant="default"
              className="mt-auto h-11 w-full px-5 text-[0.9375rem] font-bold sm:w-fit"
            >
              <a
                href={portalCertificatePdfPath(slug, certificate.id)}
                aria-label={`Baixar PDF do certificado nº ${certificate.number} ${NEW_TAB}`}
                target="_blank"
                rel="noopener nofollow"
              >
                <Download className="size-[1.125rem]" aria-hidden />
                Baixar PDF
              </a>
            </Button>
          </Card>
        </li>
      ))}
    </ul>
  );
}
