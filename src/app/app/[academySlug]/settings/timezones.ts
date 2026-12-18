import type { timezones } from "@/lib/validations/students";

export type Timezone = (typeof timezones)[number];

/**
 * Rótulos dos 16 fusos aceitos (mesma lista do banco e do Zod). O Brasil não tem
 * horário de verão desde 2019, então o deslocamento em relação ao UTC é fixo.
 */
export const TIMEZONE_LABELS: Record<Timezone, string> = {
  "America/Sao_Paulo": "Brasília (UTC−3): SP, RJ, MG, ES, PR, SC, RS, GO, DF",
  "America/Bahia": "Bahia (UTC−3)",
  "America/Fortaleza": "Fortaleza (UTC−3): CE, MA, PI, RN, PB",
  "America/Recife": "Recife (UTC−3): PE",
  "America/Maceio": "Maceió (UTC−3): AL, SE",
  "America/Belem": "Belém (UTC−3): PA (leste), AP",
  "America/Araguaina": "Araguaína (UTC−3): TO",
  "America/Santarem": "Santarém (UTC−3): PA (oeste)",
  "America/Manaus": "Manaus (UTC−4): AM (leste)",
  "America/Cuiaba": "Cuiabá (UTC−4): MT",
  "America/Campo_Grande": "Campo Grande (UTC−4): MS",
  "America/Porto_Velho": "Porto Velho (UTC−4): RO",
  "America/Boa_Vista": "Boa Vista (UTC−4): RR",
  "America/Rio_Branco": "Rio Branco (UTC−5): AC",
  "America/Eirunepe": "Eirunepé (UTC−5): AM (oeste)",
  "America/Noronha": "Fernando de Noronha (UTC−2)",
};
