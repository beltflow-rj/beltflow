import { z } from "zod";

import type { ExtraSignature, TemplateKey } from "@/lib/certificates/types";
import { translateDbError } from "@/lib/errors";

// Modelo do certificado da academia (save_certificate_settings), para o cliente e para a Server
// Action. Cada regra é a mesma dos CHECKs de certificate_settings e da RPC
// (supabase/migrations/20261224000100_certificates.sql; contrato da Sprint 06a, seção 3), e o
// db-mirror confere os números. O logo não passa por aqui: o servidor envia o arquivo e decide o
// caminho (saveCertificateSettingsAction).

/** Limites dos CHECKs. A tela usa os mesmos números em minLength e maxLength. */
export const CERTIFICATE_SETTINGS_LIMITS = {
  titleMin: 3,
  titleMax: 60,
  bodyMin: 10,
  bodyMax: 400,
  lineageMax: 120,
  signaturesMax: 2,
  signatureNameMin: 2,
  signatureNameMax: 60,
  signatureRoleMin: 2,
  signatureRoleMax: 40,
} as const;

/** Os três modelos (CHECK template_key). Mesmos valores de TemplateKey (src/lib/certificates/types.ts). */
export const CERTIFICATE_TEMPLATE_KEYS = [
  "classic",
  "modern",
  "minimal",
] as const satisfies readonly TemplateKey[];

/** Campos aceitos no texto do certificado. Qualquer outro "{x}" é recusado (como no banco). */
export const CERTIFICATE_BODY_FIELDS = ["nome", "faixa", "data", "cidade", "academia"] as const;

/** Cor de destaque: "#" e 6 dígitos hexadecimais, em maiúsculas (CHECK accent_color). */
export const ACCENT_COLOR_PATTERN = /^#[0-9A-F]{6}$/;

/** Os campos "{x}" do texto que não estão em CERTIFICATE_BODY_FIELDS, na ordem em que aparecem. */
export function unknownBodyFields(body: string): string[] {
  const known: readonly string[] = CERTIFICATE_BODY_FIELDS;
  const unknown = [...body.matchAll(/\{([^{}]*)\}/g)]
    .map((found) => found[1] ?? "")
    .filter((field) => !known.includes(field));
  return [...new Set(unknown)];
}

/**
 * Mensagem dos campos desconhecidos no texto (a mesma no cliente e no servidor):
 * "O campo {aluno} não existe. Use {nome}, {faixa}, {data}, {cidade} ou {academia}."
 */
export function unknownBodyFieldsMessage(unknown: readonly string[]): string {
  const known = CERTIFICATE_BODY_FIELDS.map((f) => `{${f}}`);
  const use = `Use ${known.slice(0, -1).join(", ")} ou ${known[known.length - 1]}.`;
  const names = unknown.map((f) => `{${f}}`);
  if (names.length === 1) return `O campo ${names[0]} não existe. ${use}`;
  return `Os campos ${names.slice(0, -1).join(", ")} e ${names[names.length - 1]} não existem. ${use}`;
}

// ------------------------------------------------------------------ contraste da cor

/**
 * Contraste mínimo da cor com o papel branco (WCAG 2.x). Abaixo de 4,5:1 a tela avisa; abaixo de
 * 3:1 a cor é recusada (no cliente e aqui, no servidor). O banco só confere o formato
 * (CHECK accent_color): o contraste é regra de apresentação, não de integridade.
 */
export const ACCENT_CONTRAST_WARN = 4.5;
export const ACCENT_CONTRAST_MIN = 3;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Razão de contraste de "#RRGGBB" com o branco (1 a 21). NaN se o formato não vale. */
export function contrastWithWhite(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return Number.NaN;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => channel(parseInt(h ?? "0", 16)));
  const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  return 1.05 / (luminance + 0.05);
}

export const ACCENT_TOO_LIGHT_WARNING =
  "Essa cor fica clara demais no papel branco e o texto não vai aparecer bem. Escolha uma mais escura.";

/** Logo: PNG ou JPEG até 1 MB (o tipo é conferido pelos bytes, não pelo que o navegador diz). */
export const CERTIFICATE_LOGO_MAX_BYTES = 1024 * 1024;
export const CERTIFICATE_LOGO_TYPES = ["image/png", "image/jpeg"] as const;

/** Cancelamento (revoke_certificate e o CHECK de revocation_reason): motivo de 3 a 300. */
export const CERTIFICATE_REVOKE_REASON_MIN = 3;
export const CERTIFICATE_REVOKE_REASON_MAX = 300;

/**
 * Todos os limites dos certificados num lugar só (os mesmos do banco; o db-mirror confere):
 * modelo, cancelamento e logo. Os tipos aceitos do logo estão em CERTIFICATE_LOGO_TYPES.
 */
export const CERTIFICATE_LIMITS = {
  ...CERTIFICATE_SETTINGS_LIMITS,
  revokeReasonMin: CERTIFICATE_REVOKE_REASON_MIN,
  revokeReasonMax: CERTIFICATE_REVOKE_REASON_MAX,
  logoMaxBytes: CERTIFICATE_LOGO_MAX_BYTES,
} as const;

/** Campos do formulário (FormData) do modelo do certificado. */
export const CERTIFICATE_SETTINGS_FIELDS = [
  "templateKey",
  "accentColor",
  "title",
  "body",
  "lineageLine",
  "signature1Name",
  "signature1Role",
  "signature2Name",
  "signature2Role",
] as const;

const L = CERTIFICATE_SETTINGS_LIMITS;

const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).trim().min(min, { error: message }).max(max, { error: message });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .optional()
    .transform((v) => (v ? v : null));

const signatureName = `O nome da assinatura tem de ${L.signatureNameMin} a ${L.signatureNameMax} caracteres.`;
const signatureRole = `O cargo da assinatura tem de ${L.signatureRoleMin} a ${L.signatureRoleMax} caracteres.`;

export const certificateSettingsSchema = z
  .object({
    templateKey: z.enum(CERTIFICATE_TEMPLATE_KEYS, { error: "Escolha um dos modelos." }),
    accentColor: z
      .string({ error: "Escolha a cor de destaque." })
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => ACCENT_COLOR_PATTERN.test(v), {
        error: "Use uma cor no formato #RRGGBB (por exemplo, #1B3A6B).",
        abort: true,
      })
      .refine((v) => contrastWithWhite(v) >= ACCENT_CONTRAST_MIN, {
        error: ACCENT_TOO_LIGHT_WARNING,
      }),
    title: text(
      L.titleMin,
      L.titleMax,
      `O título tem de ${L.titleMin} a ${L.titleMax} caracteres.`,
    ),
    body: text(
      L.bodyMin,
      L.bodyMax,
      `O texto tem de ${L.bodyMin} a ${L.bodyMax} caracteres.`,
    ).superRefine((body, ctx) => {
      const unknown = unknownBodyFields(body);
      if (unknown.length > 0) {
        ctx.addIssue({ code: "custom", message: unknownBodyFieldsMessage(unknown) });
      }
    }),
    lineageLine: optionalText(L.lineageMax, `A linhagem tem até ${L.lineageMax} caracteres.`),
    signature1Name: optionalText(L.signatureNameMax, signatureName),
    signature1Role: optionalText(L.signatureRoleMax, signatureRole),
    signature2Name: optionalText(L.signatureNameMax, signatureName),
    signature2Role: optionalText(L.signatureRoleMax, signatureRole),
  })
  .transform((v, ctx) => {
    const signatures: ExtraSignature[] = [];
    for (const n of [1, 2] as const) {
      const name = v[`signature${n}Name`];
      const role = v[`signature${n}Role`];
      if (name === null && role === null) continue;
      if (name === null || name.length < L.signatureNameMin) {
        ctx.addIssue({ code: "custom", path: [`signature${n}Name`], message: signatureName });
      }
      if (role === null || role.length < L.signatureRoleMin) {
        ctx.addIssue({ code: "custom", path: [`signature${n}Role`], message: signatureRole });
      }
      if (name !== null && role !== null) signatures.push({ name, role });
    }
    return {
      templateKey: v.templateKey,
      accentColor: v.accentColor,
      title: v.title,
      body: v.body,
      lineageLine: v.lineageLine,
      extraSignatures: signatures,
    };
  });

export type CertificateSettingsInput = z.output<typeof certificateSettingsSchema>;

/** Mensagem do banco para as configurações recusadas (invalid_certificate_settings). */
export const INVALID_CERTIFICATE_SETTINGS = translateDbError({
  message: "invalid_certificate_settings",
});
