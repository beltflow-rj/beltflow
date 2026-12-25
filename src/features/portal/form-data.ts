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

// Alunos → Convidar para o portal (Sprint 16). Os formulários levam o que a tela mostrava: a ação compara com o cadastro
// de agora, porque outra pessoa pode ter mexido nele no meio.

/** A pergunta que a pessoa respondeu: quem, com quais alunos, com que parentesco e com qual e-mail. */
export const verifyPersonSchema = z.object({
  personId: uuidSchema,
  childIds: z
    .string()
    .transform((ids) => ids.split(","))
    .pipe(z.array(uuidSchema).max(50)),
  relationship: z.string(),
  email: z.string(),
});

export const createLinkSchema = z.object({
  kind: portalKindSchema,
  personId: uuidSchema,
  email: z.string(),
});

export const replaceLinkSchema = z.object({
  kind: portalKindSchema,
  personId: uuidSchema,
  invitationId: uuidSchema,
});

export const PORTAL_PERSON_CHANGED =
  "O cadastro desta pessoa mudou depois que você abriu a tela, e nada foi feito. Veja como está agora.";

export const PORTAL_VERIFY_FIRST = "Confira o vínculo antes de criar o convite.";

/** "Desfazer" é de quem ainda não entrou: tirar o acesso de quem já entrou tem o botão e a pergunta dele. */
export const PORTAL_UNDO_ENTERED =
  "Esta pessoa já entrou no portal, e nada foi feito. Para tirar o acesso, abra a ficha da criança, toque em Editar no responsável e use “Revogar acesso”.";

export const portalAlreadyOpenText = (name: string) =>
  `Já existe um convite aberto para ${name}, e nenhum outro foi criado. Se o link se perdeu, toque em “Criar outro link”.`;

export const PORTAL_LINK_DROPPED = "O link de antes já não funciona, e o novo não foi criado.";

export const PORTAL_LINK_KEPT = "O link de antes continua valendo.";

/** Outra pessoa trocou o convite; ou foi esta tela mesma, e a resposta se perdeu no caminho. */
export const portalLinkReplacedText = (name: string) =>
  `O convite de ${name} foi trocado, e o link de antes já não funciona. Se ninguém mandou o novo, toque em “Criar outro link”.`;

/** A conferência e o convite valem para o e-mail que estava na tela: trocado no meio, a pessoa confere o novo. */
export function emailChangedText(name: string, email: string | null): string {
  const next = email ? `Agora é ${email}. Confira de novo.` : "Agora está sem e-mail.";
  return `O e-mail de ${name} mudou depois que você abriu a tela, e nada foi feito. ${next}`;
}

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
 * A mensagem pronta (plano, 3.1): o que é o BeltFlow para quem nunca ouviu falar nele, o link e, quando a
 * tela sabe, qual e-mail usar (mascarado: a mensagem pode ser encaminhada) e até quando o link vale. Sem o
 * nome do aluno.
 */
export function portalInviteMessage(
  academyName: string,
  kind: "student" | "guardian",
  link: string,
  details: { emailHint?: string | null; validUntil?: string | null } = {},
): string {
  const what =
    kind === "student"
      ? "a sua frequência, a sua graduação e as suas mensalidades"
      : "a frequência, a graduação e as mensalidades do seu filho ou da sua filha";
  const email = details.emailHint?.trim();
  const until = details.validUntil?.trim();
  const steps = email
    ? ` Para aceitar o convite, crie a conta (ou entre) com o e-mail ${email}.`
    : "";
  const valid = until ? ` O link vale até ${until}, uma vez só` : " Link";
  return `Oi! A ${academyName.trim()} usa o BeltFlow. Por ele, você acompanha ${what}.${steps}${valid}: ${link}`;
}
