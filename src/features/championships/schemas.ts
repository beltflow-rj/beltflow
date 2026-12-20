import { z } from "zod";

import {
  AGE_DIVISIONS,
  BRAZIL_UFS,
  CHAMPIONSHIP_CITY_MAX,
  CHAMPIONSHIP_CITY_MIN,
  CHAMPIONSHIP_NAME_MAX,
  CHAMPIONSHIP_NAME_MIN,
  CHAMPIONSHIP_NOTES_MAX,
  CHAMPIONSHIP_STATUSES,
  ENTRY_STATUSES,
  hasMeasuredWeight,
  hasUnsafeChampionshipChars,
  MEASURED_WEIGHT_MESSAGE,
  OFFICIAL_URL_MAX,
  ORGANIZERS,
  PLACEMENTS,
  RESULT_NOTES_MAX,
  isSafeOfficialUrl,
  WEIGHT_DIVISION_MAX,
} from "@/lib/championships/domain";
import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { BELT_LABELS, type BeltColor } from "@/lib/students/domain";

// Validação das ações dos campeonatos (Sprint 08b), fora do arquivo "use server" para os testes e
// para as telas. Os nomes dos campos são os dos formulários de src/components/championships/**.
// NENHUM esquema tem academy_id: a academia vem sempre de requireAcademy(slug), e o evento e a
// inscrição vêm do bind da página. Nada aqui decide acesso: quem decide são as RPCs.

export const CHAMPIONSHIPS_FORBIDDEN = translateDbError({ message: "forbidden" });
export const CHAMPIONSHIPS_INVALID = "Dados inválidos. Atualize a página e tente de novo.";
export const OFFICIAL_URL_MESSAGE = `Cole o link do site oficial, começando com https:// (até ${OFFICIAL_URL_MAX} caracteres, sem espaços).`;

// ---------------------------------------------------------------------------- campos
export const CHAMPIONSHIP_FIELDS = [
  "name",
  "organizer",
  "organizerState",
  "city",
  "state",
  "startsOn",
  "endsOn",
  "registrationDeadline",
  "officialUrl",
  "status",
  "notes",
] as const;
export const ENTRY_FIELDS = [
  "studentId",
  "belt",
  "ageDivision",
  "weightDivision",
  "isOpenClass",
  "status",
] as const;
export const RESULT_FIELDS = ["placement", "notes"] as const;

// ---------------------------------------------------------------------------- peças
const raw = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim());

/** Texto de uma linha: sem quebra de linha nem caractere de controle, de formatação (Cf) ou dígito de largura total. */
function singleLine(min: number, max: number, requiredMessage: string) {
  return raw
    .refine((v) => v.length >= min, { error: requiredMessage })
    .refine((v) => v.length <= max, { error: `Até ${max} caracteres.` })
    .refine((v) => !hasUnsafeChampionshipChars(v) && !v.includes("\n"), {
      error: "O texto tem um caractere que não pode ser usado.",
    });
}

/** Nota curta opcional (a quebra de linha passa; \r\n vira \n). Vazia vira null. */
function optionalNote(max: number) {
  return z
    .string()
    .optional()
    .transform((v) => (v ?? "").replace(/\r\n/g, "\n").trim())
    .refine((v) => v.length <= max, { error: `Até ${max} caracteres.` })
    .refine((v) => !hasUnsafeChampionshipChars(v), {
      error: "A nota tem um caractere que não pode ser usado.",
    })
    .transform((v) => (v === "" ? null : v));
}

const requiredDate = (message: string) => raw.refine((v) => isCalendarDate(v), { error: message });
const optionalDate = raw
  .refine((v) => v === "" || isCalendarDate(v), { error: "Data inválida." })
  .transform((v) => (v === "" ? null : v));

const uf = z.enum(BRAZIL_UFS, { error: "Escolha a UF." });

/** Caixa de marcar: "on" (ou "true") é sim; nada é não. */
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

// ---------------------------------------------------------------------------- evento
/**
 * Evento da academia (save_academy_championship) e do catálogo BeltFlow
 * (platform_save_championship): os mesmos campos e as mesmas regras do banco.
 */
export const championshipSchema = z
  .object({
    name: singleLine(
      CHAMPIONSHIP_NAME_MIN,
      CHAMPIONSHIP_NAME_MAX,
      `Escreva o nome do evento (de ${CHAMPIONSHIP_NAME_MIN} a ${CHAMPIONSHIP_NAME_MAX} caracteres).`,
    ),
    organizer: z.enum(ORGANIZERS, { error: "Escolha o organizador." }),
    organizerState: raw,
    city: singleLine(CHAMPIONSHIP_CITY_MIN, CHAMPIONSHIP_CITY_MAX, "Escreva a cidade."),
    state: uf,
    startsOn: requiredDate("Escolha a data de início."),
    endsOn: optionalDate,
    registrationDeadline: optionalDate,
    officialUrl: raw.refine((v) => isSafeOfficialUrl(v), { error: OFFICIAL_URL_MESSAGE }),
    status: z.enum(CHAMPIONSHIP_STATUSES, { error: "Escolha a situação." }),
    notes: optionalNote(CHAMPIONSHIP_NOTES_MAX),
  })
  .superRefine((v, ctx) => {
    if (v.organizer === "state_federation" && !uf.safeParse(v.organizerState).success)
      ctx.addIssue({
        code: "custom",
        path: ["organizerState"],
        message: "Escolha a UF da federação.",
      });
    if (v.endsOn !== null && v.endsOn < v.startsOn)
      ctx.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "O fim não pode ser antes do início.",
      });
    const end = v.endsOn ?? v.startsOn;
    if (v.registrationDeadline !== null && v.registrationDeadline > end)
      ctx.addIssue({
        code: "custom",
        path: ["registrationDeadline"],
        message: "O prazo de inscrição não pode ser depois do fim do evento.",
      });
  })
  .transform((v) => ({
    ...v,
    // A UF do organizador só existe na federação estadual.
    organizerState: v.organizer === "state_federation" ? v.organizerState : null,
    // Evento de um dia só: o fim é o início.
    endsOn: v.endsOn ?? v.startsOn,
  }));
export type ChampionshipInput = z.output<typeof championshipSchema>;

/** O jsonb das RPCs de evento: as colunas de championships (sem academy_id nem checked_at). */
export function championshipPayload(input: ChampionshipInput): Record<string, unknown> {
  return {
    name: input.name,
    organizer: input.organizer,
    organizer_state: input.organizerState,
    city: input.city,
    state: input.state,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    registration_deadline: input.registrationDeadline,
    official_url: input.officialUrl,
    status: input.status,
    notes: input.notes,
  };
}

// ---------------------------------------------------------------------------- inscrição
const belt = z.custom<BeltColor>((v) => typeof v === "string" && Object.hasOwn(BELT_LABELS, v), {
  error: "Escolha a faixa.",
});

/**
 * Atleta no evento (save_competition_entry). O evento vem do bind da página; o aluno, do campo
 * `studentId` (o banco confere que é da academia, não arquivado e, para o professor, das turmas
 * dele). A divisão de peso é só o NOME da categoria (C3), obrigatória também no absoluto (o banco
 * exige de 1 a 40 caracteres): peso medido é recusado. Na edição, o aluno e o evento têm de ser os
 * mesmos da inscrição (o banco recusa trocar).
 */
export const entrySchema = z.object({
  // Sem aluno escolhido, a mensagem diz o que fazer (e não "Identificador inválido.").
  studentId: z.uuid({ error: "Escolha o aluno." }).transform((v) => v.toLowerCase()),
  belt,
  ageDivision: z.enum(AGE_DIVISIONS, { error: "Escolha a divisão de idade." }),
  weightDivision: singleLine(
    1,
    WEIGHT_DIVISION_MAX,
    'Escreva a categoria de peso, como no regulamento (no absoluto, "Absoluto" ou a categoria).',
  ).refine((v) => !hasMeasuredWeight(v), { error: MEASURED_WEIGHT_MESSAGE }),
  isOpenClass: checkbox,
  status: z.enum(ENTRY_STATUSES, { error: "Escolha a situação." }),
});
export type EntryInput = z.output<typeof entrySchema>;

/** O jsonb de save_competition_entry (sem academy_id). */
export function entryPayload(championshipId: string, input: EntryInput): Record<string, unknown> {
  return {
    championship_id: championshipId,
    student_id: input.studentId,
    belt: input.belt,
    age_division: input.ageDivision,
    weight_division: input.weightDivision,
    is_open_class: input.isOpenClass,
    status: input.status,
  };
}

// ---------------------------------------------------------------------------- resultado
export const resultSchema = z.object({
  placement: z.enum(PLACEMENTS, { error: "Escolha o resultado." }),
  notes: optionalNote(RESULT_NOTES_MAX),
});
export type ResultInput = z.output<typeof resultSchema>;
