import { z } from "zod";

import { representedDegrees } from "@/lib/graduation/domain";
import { type KidsSuggestion, kidsSuggestionFor } from "@/lib/graduation/ibjjf-suggestions";
import {
  type BeltColor,
  type BeltTrack,
  OFFICIAL_BELT_RULES,
  type OfficialBeltRule,
} from "@/lib/graduation/official-rules";
import { SEAL_TEXT } from "@/lib/graduation/student-view";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";

// Tela "Critérios de graduação" (Sprint 04): linhas do formulário de uma trilha, validação no
// navegador, o JSON que vai para saveBeltSystemAction (as 8 chaves de save_belt_system) e os
// textos da regra oficial, só para leitura. O banco confere tudo de novo (invalid_belt_rules).
// Sem dependência de servidor: o formulário (cliente) e a página (servidor) usam este arquivo.

/** Faixa como chega da camada de dados (BeltLevel de src/lib/data/graduation.ts). */
export type BeltLevelInput = {
  id: string;
  belt: BeltColor;
  position: number;
  active: boolean;
  maxDegrees: number;
  minMonthsInBelt: number | null;
  degreeMinMonths: number | null;
  beltMinClasses: number | null;
  degreeMinClasses: number | null;
  requireAllDegrees: boolean;
};

/** Uma faixa no formulário: números como texto, vazio = sem critério. */
export type LevelRow = {
  levelId: string;
  belt: BeltColor;
  position: number;
  active: boolean;
  maxDegrees: string;
  minMonthsInBelt: string;
  degreeMinMonths: string;
  beltMinClasses: string;
  degreeMinClasses: string;
  requireAllDegrees: boolean;
};

export type RulesFormValues = { levels: LevelRow[] };

const text = (n: number | null) => (n === null ? "" : String(n));

export function levelsToRows(levels: readonly BeltLevelInput[]): LevelRow[] {
  return [...levels]
    .sort((a, b) => a.position - b.position)
    .map((l) => ({
      levelId: l.id,
      belt: l.belt,
      position: l.position,
      active: l.active,
      maxDegrees: String(l.maxDegrees),
      minMonthsInBelt: text(l.minMonthsInBelt),
      degreeMinMonths: text(l.degreeMinMonths),
      beltMinClasses: text(l.beltMinClasses),
      degreeMinClasses: text(l.degreeMinClasses),
      requireAllDegrees: l.requireAllDegrees,
    }));
}

export function officialRule(track: BeltTrack, belt: BeltColor): OfficialBeltRule | undefined {
  return OFFICIAL_BELT_RULES.find((r) => r.track === track && r.belt === belt);
}

/** Maior número de graus que a academia pode definir: o oficial quando existe; no infantil, 10. */
export function degreeLimit(track: BeltTrack, belt: BeltColor): number {
  return officialRule(track, belt)?.officialMaxDegrees ?? GRADUATION_LIMITS.degreeMax;
}

/** Da preta em diante o banco só registra (registration_only): tempo e aulas não valem. */
export function isRegistrationOnly(track: BeltTrack, belt: BeltColor): boolean {
  if (track !== "adults") return false;
  return (officialRule(track, belt)?.position ?? 0) >= 5;
}

const INTEGER = /^\d+$/;

function parseCount(value: string): number | null {
  const v = value.trim();
  if (v === "") return null;
  return INTEGER.test(v) ? Number(v) : Number.NaN;
}

const countMessage = (max: number) => `Use um número inteiro de 0 a ${max}.`;

/** Validação do formulário de uma trilha, com os mesmos limites do banco. */
export function rulesFormSchema(track: BeltTrack) {
  const L = GRADUATION_LIMITS;
  const optional = (max: number) =>
    z.string().refine(
      (v) => {
        const n = parseCount(v);
        return n === null || (Number.isInteger(n) && n <= max);
      },
      { error: countMessage(max) },
    );
  const row = z.object({
    levelId: z.string(),
    belt: z.string(),
    position: z.number(),
    active: z.boolean(),
    maxDegrees: z.string(),
    minMonthsInBelt: optional(L.monthsMax),
    degreeMinMonths: optional(L.monthsMax),
    beltMinClasses: optional(L.classesMax),
    degreeMinClasses: optional(L.classesMax),
    requireAllDegrees: z.boolean(),
  });
  return z.object({ levels: z.array(row) }).superRefine((value, ctx) => {
    value.levels.forEach((level, index) => {
      const limit = degreeLimit(track, level.belt as BeltColor);
      const n = parseCount(level.maxDegrees);
      if (n === null || !Number.isInteger(n) || n > limit) {
        ctx.addIssue({
          code: "custom",
          path: ["levels", index, "maxDegrees"],
          message:
            limit === 0
              ? `${blackEquivalenceText(level.belt as BeltColor)}: não há graus a definir.`
              : countMessage(limit),
        });
      }
      if (level.position === 1 && !level.active) {
        ctx.addIssue({
          code: "custom",
          path: ["levels", index, "active"],
          message: "A primeira faixa fica sempre em uso.",
        });
      }
    });
  });
}

/** As 8 chaves que save_belt_system aceita, nesta ordem. */
export type LevelPayload = {
  level_id: string;
  active: boolean;
  max_degrees: number;
  min_months_in_belt: number | null;
  degree_min_months: number | null;
  belt_min_classes: number | null;
  degree_min_classes: number | null;
  require_all_degrees: boolean;
};

export function rowsToPayload(rows: readonly LevelRow[]): LevelPayload[] {
  return rows.map((r) => ({
    level_id: r.levelId,
    active: r.position === 1 ? true : r.active,
    max_degrees: parseCount(r.maxDegrees) ?? 0,
    min_months_in_belt: parseCount(r.minMonthsInBelt),
    degree_min_months: parseCount(r.degreeMinMonths),
    belt_min_classes: parseCount(r.beltMinClasses),
    degree_min_classes: parseCount(r.degreeMinClasses),
    require_all_degrees: r.requireAllDegrees,
  }));
}

/** JSON do campo `levels` de saveBeltSystemAction. */
export function serializeLevels(rows: readonly LevelRow[]): string {
  return JSON.stringify(rowsToPayload(rows));
}

/**
 * A sugestão da IBJJF aplicada às faixas (sem salvar): graus, meses entre graus, meses na faixa e
 * "exige todos os graus". Aulas e "em uso" ficam como a pessoa deixou.
 */
export function applyKidsSuggestion(rows: readonly LevelRow[], system: KidsSuggestion): LevelRow[] {
  return rows.map((r) => {
    const s = kidsSuggestionFor(r.belt, system);
    return {
      ...r,
      maxDegrees: String(s.maxDegrees),
      degreeMinMonths: String(s.degreeMinMonths),
      minMonthsInBelt: String(s.minMonthsInBelt),
      requireAllDegrees: s.requireAllDegrees,
    };
  });
}

// ---------------------------------------------------------------- regra oficial (só leitura)

/** "Idade mínima para receber esta faixa", pela regra oficial (F2.2, F3.1). */
export function officialMinAgeText(rule: OfficialBeltRule): string {
  if (rule.track === "kids") {
    return rule.minAge === 0
      ? `Sem idade mínima (até ${rule.maxAge} anos)`
      : `${rule.minAge} anos (até ${rule.maxAge})`;
  }
  if (rule.position === 1) return "Qualquer idade (a trilha adulta começa aos 16)";
  if (rule.belt === "black") return "19 anos (18 só para campeão mundial adulto na marrom)";
  return `${rule.minAge} anos`;
}

const ADULT_MIN_TIME: Partial<Record<BeltColor, string>> = {
  white: "Sem tempo mínimo.",
  blue: "Aos 16 e 17 anos, sem mínimo. Aos 18 ou mais, 24 meses; 12 para quem foi cinza, amarela ou laranja; nenhum para quem foi verde, azul juvenil ou campeão mundial adulto na azul.",
  purple:
    "Só vai à marrom aos 18 anos. Aos 18 ou mais, 18 meses; 12 para quem foi azul juvenil; nenhum para quem foi laranja ou verde e azul juvenil, roxa juvenil ou campeão mundial adulto na roxa.",
  brown: "12 meses; nenhum para campeão mundial adulto na marrom.",
  black: "31 anos até a coral, só como informação: a federação confere os anos de atividade.",
  red_black: "7 anos até a próxima, só como informação.",
  red_white: "10 anos até a próxima, só como informação.",
  red: "Última faixa.",
};

/** "Tempo mínimo nesta faixa antes da próxima", pela regra oficial (F3.5, F4.1 a F4.5). */
export function officialMinTimeText(rule: OfficialBeltRule): string {
  if (rule.track === "kids") return "Sem tempo mínimo oficial.";
  return ADULT_MIN_TIME[rule.belt] ?? "Sem tempo mínimo.";
}

/**
 * "Equivale ao 7º grau da preta" (F1.2, art. 4.1.2 III a V): as faixas depois da preta já são graus
 * dela. O zero gravado quer dizer que não há outro grau a dar dentro da faixa. Vazio nas outras.
 */
export function blackEquivalenceText(belt: BeltColor): string {
  const degrees = representedDegrees(belt);
  if (degrees.length === 0) return "";
  const which = degrees.map((d) => `ao ${d}º`).join(" e ");
  return `Equivale ${which} ${degrees.length === 1 ? "grau" : "graus"} da preta`;
}

/** Graus pela regra oficial (F5.1, F5.4). */
export function officialDegreesText(rule: OfficialBeltRule): string {
  const equivalence = blackEquivalenceText(rule.belt);
  if (equivalence) return `${equivalence}.`;
  const max = rule.officialMaxDegrees;
  if (max === null) return "A academia escolhe o sistema de graus.";
  if (rule.belt === "black") return `Até ${max}, só registro.`;
  return `Até ${max}.`;
}

/**
 * O que acontece com uma faixa fora de uso, depois de "Fora de uso". No adulto a ordem das faixas é
 * da IBJJF (art. 1.2): pular uma leva o selo, mesmo com ela desligada pela academia.
 */
export function inactiveBeltText(track: BeltTrack): string {
  return track === "adults"
    ? `o aluno pula esta faixa, e a graduação sai com o selo ${SEAL_TEXT.official}`
    : "o aluno pula esta faixa na próxima graduação";
}

// ---------------------------------------------------------------- valores (leitura)

/** Graus definidos pela academia: "3 graus", "1 grau", "Sem graus". */
export function degreesValueText(n: number): string {
  if (n === 0) return "Sem graus";
  return n === 1 ? "1 grau" : `${n} graus`;
}

/** Meses de um critério: "12 meses", "1 mês"; nulo ou zero = "Sem critério". */
export function monthsValueText(n: number | null): string {
  if (!n) return "Sem critério";
  return n === 1 ? "1 mês" : `${n} meses`;
}

/** Aulas de um critério: "40 aulas", "1 aula"; nulo ou zero = "Sem critério". */
export function classesValueText(n: number | null): string {
  if (!n) return "Sem critério";
  return n === 1 ? "1 aula" : `${n} aulas`;
}
