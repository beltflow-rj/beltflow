import type { CertificateSnapshot, ExtraSignature, TemplateKey } from "@/lib/certificates/types";
import { todayIn } from "@/lib/students/domain";

// Prévia do modelo do certificado (Sprint 06a): um snapshot fictício com o modelo salvo da academia,
// para o dono e o admin verem o PDF sem emitir nada. Nenhum dado de aluno entra aqui.

/** O que a prévia usa de uma versão do modelo (mesmos nomes de CertificateSettings, na DAL). */
export type PreviewSettings = {
  templateKey: TemplateKey;
  accentColor: string;
  title: string;
  body: string;
  lineageLine: string | null;
  extraSignatures: ExtraSignature[];
  logoPath: string | null;
};

export type PreviewAcademy = {
  name: string;
  city: string | null;
  /** Fuso da academia, para a "data de hoje". Padrão: America/Sao_Paulo. */
  timeZone?: string | null;
};

export const PREVIEW_STUDENT_NAME = "Aluno Exemplo";
export const PREVIEW_APPROVER_NAME = "Professor Exemplo";

/**
 * Snapshot fictício: "Aluno Exemplo", faixa azul, graduado e emitido hoje (no fuso da academia),
 * aprovado por "Professor Exemplo" (faixa preta, 2º grau). O número é "AAAA-0000", que nenhum
 * certificado de verdade recebe (a numeração começa em 1).
 */
export function previewSnapshot(
  settings: PreviewSettings,
  academy: PreviewAcademy,
  now: Date = new Date(),
): CertificateSnapshot {
  const today = todayIn(academy.timeZone || "America/Sao_Paulo", now);
  return {
    student_name: PREVIEW_STUDENT_NAME,
    belt_color: "blue",
    degree: 0,
    is_kids_belt: false,
    graduated_on: today,
    academy_name: academy.name,
    academy_city: academy.city || null,
    approver_name: PREVIEW_APPROVER_NAME,
    approver_belt: "black",
    approver_degree: 2,
    template_key: settings.templateKey,
    accent_color: settings.accentColor,
    title: settings.title,
    body: settings.body,
    lineage_line: settings.lineageLine,
    extra_signatures: settings.extraSignatures,
    logo_path: settings.logoPath,
    number: `${today.slice(0, 4)}-0000`,
    issued_on: today,
  };
}
