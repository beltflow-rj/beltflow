import type { BeltColor } from "@/lib/students/domain";

// Certificado de graduação (Sprint 06a). Tipos compartilhados entre o banco (snapshot em jsonb),
// a DAL, as rotas e o renderizador do PDF. As chaves do snapshot ficam em snake_case porque são
// gravadas como estão em certificates.snapshot (docs/sprints/sprint-06/CONTRACT_06A.md, seção 3).

/** Os 3 modelos de certificado (certificate_settings.template_key). */
export type TemplateKey = "classic" | "modern" | "minimal";

export const TEMPLATE_KEYS: readonly TemplateKey[] = ["classic", "modern", "minimal"];

/**
 * Versão do desenho do PDF (certificates.render_version). Sobe sempre que o layout, as fontes ou a
 * biblioteca mudarem a ponto de mudar os bytes: o mesmo snapshot na mesma versão gera o mesmo PDF.
 */
export const RENDER_VERSION = 1;

/** Linha de assinatura extra do modelo (0 a 2 por academia). */
export type ExtraSignature = { name: string; role: string };

/** Dados congelados na emissão. Imutável: corrigir exige cancelar e emitir de novo. */
export type CertificateSnapshot = {
  // Aluno e graduação
  student_name: string;
  belt_color: BeltColor;
  /** Grau na faixa (0 quando não há; graduations.degree é not null). */
  degree: number;
  is_kids_belt: boolean;
  /** Data da graduação, AAAA-MM-DD. */
  graduated_on: string;

  // Academia
  academy_name: string;
  academy_city: string | null;

  // Quem aprovou (assinatura principal)
  approver_name: string | null;
  approver_belt: BeltColor | null;
  approver_degree: number | null;

  // Modelo (certificate_settings da versão usada)
  template_key: TemplateKey;
  /** Cor de destaque, "#RRGGBB" em maiúsculas. */
  accent_color: string;
  title: string;
  /** Texto com os campos {nome}, {faixa}, {data}, {cidade} e {academia}. */
  body: string;
  lineage_line: string | null;
  extra_signatures: ExtraSignature[];
  logo_path: string | null;

  // Emissão
  /** "AAAA-NNNN". */
  number: string;
  /** Data da emissão, AAAA-MM-DD, no fuso da academia. */
  issued_on: string;
};

/** Um certificado a desenhar: o snapshot, o logo já lido do Storage e se está cancelado. */
export type CertificateRenderItem = {
  snapshot: CertificateSnapshot;
  logo: Uint8Array | null;
  revoked: boolean;
};
