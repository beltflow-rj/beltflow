import { z } from "zod";

import {
  CERTIFICATE_REVOKE_REASON_MAX,
  CERTIFICATE_REVOKE_REASON_MIN,
} from "@/lib/certificates/settings-schema";
import { isCalendarDate } from "@/lib/classes/domain";

// Campos e schemas das ações de certificado que não são do modelo (o modelo fica em
// src/lib/certificates/settings-schema.ts). Sem dependência de servidor.

/** Limites do cancelamento: os de CERTIFICATE_LIMITS (src/lib/certificates/settings-schema.ts). */
export const REVOKE_REASON_MIN = CERTIFICATE_REVOKE_REASON_MIN;
export const REVOKE_REASON_MAX = CERTIFICATE_REVOKE_REASON_MAX;

export const revokeCertificateSchema = z.object({
  reason: z
    .string({ error: "Escreva o motivo do cancelamento." })
    .trim()
    .min(REVOKE_REASON_MIN, {
      error: `Escreva o motivo do cancelamento (de ${REVOKE_REASON_MIN} a ${REVOKE_REASON_MAX} caracteres).`,
    })
    .max(REVOKE_REASON_MAX, {
      error: `O motivo tem até ${REVOKE_REASON_MAX} caracteres.`,
    }),
});

/** Data de graduação (AAAA-MM-DD) do "Emitir todos desta data". */
export const certificateDateSchema = z
  .string()
  .trim()
  .refine((v) => isCalendarDate(v));

/** Mensagem do "Emitir todos desta data". */
export function issuedForDateMessage(issued: number): string {
  if (issued === 0) return "Nenhum certificado novo: os desta data já estavam emitidos.";
  return issued === 1 ? "1 certificado emitido." : `${issued} certificados emitidos.`;
}
