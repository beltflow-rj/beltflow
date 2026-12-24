import { formValues } from "@/lib/forms";

// Sprint 14 — o que o formulário do recado manda, em texto. Fora de schemas.ts para a tela não carregar o Zod.

export type AnnouncementValues = {
  title: string;
  body: string;
  audience: string;
  /** As turmas marcadas (uma caixa por turma, com o mesmo nome), separadas por vírgula. */
  classIds: string;
  expiresOn: string;
};

export function announcementValues(formData: FormData): AnnouncementValues {
  const {
    title = "",
    body = "",
    audience = "",
    expiresOn = "",
  } = formValues(formData, ["title", "body", "audience", "expiresOn"]);
  const classIds = formData.getAll("classIds").filter((v) => typeof v === "string");
  return { title, body, audience, classIds: classIds.join(","), expiresOn };
}
