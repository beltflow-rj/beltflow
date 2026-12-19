import type { Database } from "@/types/database";

export type BeltColor = Database["public"]["Enums"]["belt_color"];
export type BeltTrack = Database["public"]["Enums"]["belt_track"];
export type GraduationKind = Database["public"]["Enums"]["graduation_kind"];

/** Versão do template oficial (belt_systems.template_version). */
export const TEMPLATE_VERSION = "ibjjf-3.3-2026-06";

export type OfficialBeltRule = {
  track: BeltTrack;
  belt: BeltColor;
  position: number;
  /** Idade do ano mínima para RECEBER a faixa (F2.2, F3.1). */
  minAge: number;
  /** Idade do ano máxima (só infantil: 15). */
  maxAge: number | null;
  /** Graus oficiais (F5.1, F5.4); nulo = a academia decide (infantil). */
  officialMaxDegrees: number | null;
  /** Tempo mínimo base NESTA faixa antes da próxima, no adulto a partir dos 18 (F4.2 a F4.4). */
  baseMinMonths: number | null;
};

/**
 * Espelho de private.official_belt_rules('ibjjf-3.3-2026-06') (SQL). Regra oficial, sem edição.
 * Fonte: Sistema Geral de Graduação da IBJJF/CBJJ v3.3 (junho/2026), códigos F* em
 * docs/sprints/sprint-04/research-graduation.md. O teste db-mirror compara as duas tabelas.
 */
export const OFFICIAL_BELT_RULES: readonly OfficialBeltRule[] = [
  {
    track: "kids",
    belt: "white",
    position: 1,
    minAge: 0,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "grey_white",
    position: 2,
    minAge: 4,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "grey",
    position: 3,
    minAge: 4,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "grey_black",
    position: 4,
    minAge: 4,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "yellow_white",
    position: 5,
    minAge: 7,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "yellow",
    position: 6,
    minAge: 7,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "yellow_black",
    position: 7,
    minAge: 7,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "orange_white",
    position: 8,
    minAge: 10,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "orange",
    position: 9,
    minAge: 10,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "orange_black",
    position: 10,
    minAge: 10,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "green_white",
    position: 11,
    minAge: 13,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "green",
    position: 12,
    minAge: 13,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "kids",
    belt: "green_black",
    position: 13,
    minAge: 13,
    maxAge: 15,
    officialMaxDegrees: null,
    baseMinMonths: null,
  },
  {
    track: "adults",
    belt: "white",
    position: 1,
    minAge: 16,
    maxAge: null,
    officialMaxDegrees: 4,
    baseMinMonths: null,
  },
  {
    track: "adults",
    belt: "blue",
    position: 2,
    minAge: 16,
    maxAge: null,
    officialMaxDegrees: 4,
    baseMinMonths: 24,
  },
  {
    track: "adults",
    belt: "purple",
    position: 3,
    minAge: 16,
    maxAge: null,
    officialMaxDegrees: 4,
    baseMinMonths: 18,
  },
  {
    track: "adults",
    belt: "brown",
    position: 4,
    minAge: 18,
    maxAge: null,
    officialMaxDegrees: 4,
    baseMinMonths: 12,
  },
  {
    track: "adults",
    belt: "black",
    position: 5,
    minAge: 19,
    maxAge: null,
    officialMaxDegrees: 6,
    baseMinMonths: null,
  },
  {
    track: "adults",
    belt: "red_black",
    position: 6,
    minAge: 49,
    maxAge: null,
    officialMaxDegrees: 0,
    baseMinMonths: null,
  },
  {
    track: "adults",
    belt: "red_white",
    position: 7,
    minAge: 56,
    maxAge: null,
    officialMaxDegrees: 0,
    baseMinMonths: null,
  },
  {
    track: "adults",
    belt: "red",
    position: 8,
    minAge: 66,
    maxAge: null,
    officialMaxDegrees: 0,
    baseMinMonths: null,
  },
];

/** Exceções oficiais declaradas (CHECK graduations_official_exceptions_values), lista fechada. */
export const OFFICIAL_EXCEPTIONS = [
  "world_champion",
  "prior_kids_grey_yellow_orange",
  "prior_kids_green",
  "juvenile_blue",
  "juvenile_purple",
] as const;
export type OfficialException = (typeof OFFICIAL_EXCEPTIONS)[number];

export const BELT_TRACKS: readonly BeltTrack[] = ["kids", "adults"];
export const GRADUATION_KINDS: readonly GraduationKind[] = [
  "starting_point",
  "promotion",
  "track_change",
];
