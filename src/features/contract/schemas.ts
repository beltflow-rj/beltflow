import { z } from "zod";

import {
  CONTRACT_BODY_MAX,
  CONTRACT_BODY_MIN,
  CONTRACT_CHANGE_MAX,
  CONTRACT_TITLE_MAX,
  CONTRACT_TITLE_MIN,
  findDraftMarks,
  hasInvisibleChars,
  hasUnsafeContractChars,
  normalizeContractText,
} from "@/lib/contract/domain";

// Sprint 21b — os dois formulários do contrato. Fora do "use server" para a tela conferir antes da prévia e para os testes.

export const PUBLISH_FIELDS = [
  "version",
  "title",
  "body",
  "changeSummary",
  "confirm",
  "confirmMarks",
] as const;
export const ACCEPT_FIELDS = ["version", "sha256", "termsSha256", "agree"] as const;

const UNSAFE = "O texto tem um caractere invisível. Copie de novo, sem formatação.";
const hidden = (v: string) => hasUnsafeContractChars(v) || hasInvisibleChars(v);
const version = z.coerce.number().int().min(1);

/** O texto da versão, o que a prévia mostra. A versão 1 não tem o que mudou. */
export const contractTextSchema = z
  .object({
    version,
    title: z
      .string()
      .trim()
      .min(CONTRACT_TITLE_MIN, "Escreva o título.")
      .max(CONTRACT_TITLE_MAX, `O título tem no máximo ${CONTRACT_TITLE_MAX} letras.`)
      .refine((v) => !/[\n\t]/.test(v) && !hidden(v), UNSAFE),
    body: z
      .string()
      .transform(normalizeContractText)
      .pipe(
        z
          .string()
          .min(CONTRACT_BODY_MIN, "Cole o texto inteiro do contrato.")
          .max(CONTRACT_BODY_MAX, "O texto passa do limite de 100.000 letras.")
          .refine((v) => !hidden(v), UNSAFE),
      ),
    changeSummary: z
      .string()
      .transform(normalizeContractText)
      .pipe(
        z
          .string()
          .max(CONTRACT_CHANGE_MAX, `No máximo ${CONTRACT_CHANGE_MAX} letras.`)
          .refine((v) => !hidden(v), UNSAFE),
      ),
  })
  .refine((v) => v.version === 1 || v.changeSummary !== "", {
    path: ["changeSummary"],
    message: "Diga o que mudou: é o que os donos leem primeiro.",
  });

export const acceptContractSchema = z.object({
  version,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  termsSha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** As marcas dos três campos. As que nunca são legítimas impedem de publicar; as outras pedem confirmação. */
export const marksOf = (text: { title: string; body: string; changeSummary: string }) =>
  [text.title, text.body, text.changeSummary].flatMap(findDraftMarks);

export const MARKS_REQUIRED = "Marque que as marcas de formatação são de propósito.";
export const AGREE_REQUIRED = "Marque que você leu e aceita o contrato.";
export const CONFIRM_REQUIRED = "Marque que você conferiu o texto.";
