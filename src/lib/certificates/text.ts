import type { CertificateSnapshot } from "@/lib/certificates/types";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import type { BeltColor } from "@/lib/students/domain";

// Textos do certificado (Sprint 06a). Sem Intl nem fuso: as datas chegam prontas (AAAA-MM-DD, já
// no fuso da academia) e os nomes dos meses são fixos, para o PDF sair igual em qualquer servidor.

/** Campos aceitos no texto do modelo (o banco recusa qualquer outro "{x}"). */
export const BODY_FIELDS = ["nome", "faixa", "data", "cidade", "academia"] as const;
export type BodyField = (typeof BODY_FIELDS)[number];

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** "2026-12-19" -> "19 de dezembro de 2026"; o dia 1 sai "1º de janeiro de 2027". */
export function dateLong(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  const day = match ? Number(match[3]) : 0;
  if (!match || !month || day < 1 || day > 31) throw new RangeError(`invalid date: ${isoDate}`);
  return `${day === 1 ? "1º" : day} de ${month} de ${match[1]}`;
}

/**
 * Faixa e grau no texto corrido, com o mesmo nome do app (beltAndDegreeLabel):
 * "faixa azul", "faixa preta, 3º grau", "faixa cinza e branca", "faixa coral (vermelha e preta)".
 */
export function beltPhrase(belt: BeltColor, degree: number | null | undefined): string {
  const label = beltAndDegreeLabel(belt, degree);
  return `faixa ${label.charAt(0).toLocaleLowerCase("pt-BR")}${label.slice(1)}`;
}

/** Assinatura do aprovador: "Faixa preta, 2º grau". */
export function beltTitle(belt: BeltColor, degree: number | null | undefined): string {
  const phrase = beltPhrase(belt, degree);
  return `F${phrase.slice(1)}`;
}

/** Junta espaços repetidos e tira o espaço antes da pontuação (sobra de um campo vazio). */
function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

/**
 * Troca os campos do texto do modelo pelos dados do snapshot. {cidade} vazio some sem deixar
 * espaço duplo. Campos desconhecidos ficam como estão (o banco já os recusa na gravação).
 */
export function fillBody(
  body: string,
  snapshot: Pick<
    CertificateSnapshot,
    "student_name" | "belt_color" | "degree" | "graduated_on" | "academy_city" | "academy_name"
  >,
): string {
  const values: Record<BodyField, string> = {
    nome: snapshot.student_name,
    faixa: beltPhrase(snapshot.belt_color, snapshot.degree),
    data: dateLong(snapshot.graduated_on),
    cidade: snapshot.academy_city ?? "",
    academia: snapshot.academy_name,
  };
  const filled = body.replace(/\{([^{}]*)\}/g, (whole, field: string) =>
    (BODY_FIELDS as readonly string[]).includes(field) ? values[field as BodyField] : whole,
  );
  return tidy(filled);
}

/** Os campos "{x}" do texto que não são aceitos, sem repetir, na ordem em que aparecem. */
export function validateBodyFields(body: string): string[] {
  const known: readonly string[] = BODY_FIELDS;
  const unknown = [...body.matchAll(/\{([^{}]*)\}/g)]
    .map((found) => found[1] ?? "")
    .filter((field) => !known.includes(field));
  return [...new Set(unknown)];
}
