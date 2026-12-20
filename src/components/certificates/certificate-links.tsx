import { Download, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

import { certificatePdfPath, certificatesPrintPath } from "./view";

// Links para as rotas de PDF (GET, geradas na hora a partir do snapshot). São <a> comuns, e não
// <Link> do Next: a resposta é um arquivo, não uma página. Abrem numa aba nova (o app continua
// aberto atrás), que mostra o PDF ou baixa, conforme o aparelho; o leitor de tela ouve
// "(abre em nova aba)", que também entra no nome acessível.

/** Fim do nome acessível dos links de PDF. */
const NEW_TAB = "(abre em nova aba)";

/** "Baixar certificado": o PDF de um certificado (ativo ou cancelado, com a marca CANCELADO). */
export function DownloadCertificate({
  slug,
  certificateId,
  label,
  variant = "outline",
}: {
  slug: string;
  certificateId: string;
  /** "nº 2026-0007 de Ana Souza": nome acessível do link. */
  label: string;
  variant?: "default" | "outline";
}) {
  return (
    <Button asChild variant={variant} className="h-11 w-fit px-4">
      <a
        href={certificatePdfPath(slug, certificateId)}
        aria-label={`Baixar certificado ${label} (PDF) ${NEW_TAB}`}
        target="_blank"
        rel="noopener nofollow"
      >
        <Download aria-hidden />
        Baixar certificado
        <span className="sr-only"> {NEW_TAB}</span>
      </a>
    </Button>
  );
}

/** "Baixar para imprimir": os certificados ativos de uma data num PDF só, uma página por aluno. */
export function PrintCertificatesForDate({
  slug,
  date,
  dateLabel,
}: {
  slug: string;
  date: string;
  /** "10/12/2026". */
  dateLabel: string;
}) {
  return (
    <Button asChild variant="outline" className="h-11 w-fit px-4">
      <a
        href={certificatesPrintPath(slug, date)}
        aria-label={`Baixar para imprimir os certificados de ${dateLabel} (PDF) ${NEW_TAB}`}
        target="_blank"
        rel="noopener nofollow"
      >
        <Printer aria-hidden />
        Baixar para imprimir
        <span className="sr-only"> {NEW_TAB}</span>
      </a>
    </Button>
  );
}
