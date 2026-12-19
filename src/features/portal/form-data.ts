import { z } from "zod";

import { PORTAL_TERMS_VERSION } from "@/components/portal/terms";
import { translateDbError } from "@/lib/errors";
import { invitationTokenSchema, uuidSchema } from "@/lib/validations/schemas";

// Validação e textos das ações do portal (Sprint 07a), fora do arquivo "use server" para os testes
// e para as telas. Nada aqui decide acesso: quem decide são as RPCs.

export const PORTAL_FORBIDDEN = translateDbError({ message: "forbidden" });
export const PORTAL_INVALID = "Dados inválidos. Atualize a página e tente de novo.";

/** De quem é o acesso: o aluno adulto ou o responsável (o `p_kind` das RPCs). */
export const portalKindSchema = z.enum(["student", "guardian"]);
export type PortalKind = z.infer<typeof portalKindSchema>;

/** O vínculo a conferir: o responsável (da URL) e o aluno (do formulário). */
export const guardianLinkSchema = z.object({
  guardianId: uuidSchema,
  studentId: uuidSchema,
});

/**
 * O aceite dos termos: a caixa marcada e a versão que a tela mostrou. Só a versão em vigor é aceita
 * (uma tela antiga, ou um formulário montado à mão, não registra outra versão no aceite).
 */
export const acceptTermsSchema = z.object({
  accept: z.literal("on", {
    error: "Marque que leu e aceita os termos de uso e a política de privacidade.",
  }),
  version: z.literal(PORTAL_TERMS_VERSION, {
    error: "Os termos mudaram. Atualize a página para ler a versão nova.",
  }),
});

/** O token do convite, se tem o formato (32 bytes em base64url); senão null. */
export function readInvitationToken(token: unknown): string | null {
  const parsed = invitationTokenSchema.safeParse(token);
  return parsed.success ? parsed.data : null;
}

/**
 * A mensagem pronta (plano, 3.1): o nome da academia, o link e, quando a tela sabe, qual e-mail
 * usar (mascarado: a mensagem pode ser encaminhada) e até quando o link vale. Nada do aluno.
 */
export function portalInviteMessage(
  academyName: string,
  kind: "student" | "guardian",
  link: string,
  details: { emailHint?: string | null; validUntil?: string | null } = {},
): string {
  const what = kind === "student" ? "acompanhar seus treinos" : "acompanhar os treinos do aluno";
  const email = details.emailHint?.trim();
  const until = details.validUntil?.trim();
  const steps = email ? ` Para aceitar, crie a conta (ou entre) com o e-mail ${email}.` : "";
  const valid = until ? ` O link vale até ${until}, uma vez só` : " Link";
  return `Oi! A ${academyName.trim()} te convidou para ${what} na BeltFlow.${steps}${valid}: ${link}`;
}
