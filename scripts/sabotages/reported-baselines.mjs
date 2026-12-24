// Sprint 12: os números de antes, informados pela academia (20270101001700, S1102 a S1122).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "12-antes";
export const files = ["66_reported_baselines"];

const SAVE =
  "public.save_reported_baseline(uuid, text, text, numeric, numeric, integer, integer, integer, integer, integer, numeric, numeric, timestamptz)";
const CLEAR = "public.clear_reported_baseline(uuid)";
const TABLE = "public.reported_baselines";
const ROLES = "array['owner', 'admin']";
const inSave = (id, text, from, to) => [`${id} ${text}`, replaceInFunction(id, SAVE, from, to)];
const without = (id, text, constraint) => [
  `${id} ${text}`,
  `alter table ${TABLE} drop constraint reported_baselines_${constraint};`,
];

export const sabotages = [
  inSave("S1102", "o professor grava", ROLES, "array['owner', 'admin', 'instructor']"),
  inSave("S1103", "o financeiro grava", ROLES, "array['owner', 'admin', 'financial']"),
  inSave("S1104", "só o dono grava", ROLES, "array['owner']"),
  inSave(
    "S1105",
    "grava sem conferir quem é",
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "",
  ),
  [
    "S1106 qualquer papel apaga",
    replaceInFunction("S1106", CLEAR, ROLES, "array['owner', 'admin', 'instructor', 'financial']"),
  ],
  [
    "S1107 apagar leva a de todas as academias",
    replaceInFunction("S1107", CLEAR, " where rb.academy_id = p_academy_id", ""),
  ],
  [
    "S1108 a equipe toda lê",
    `alter policy reported_baselines_select on ${TABLE} using (private.is_academy_member(academy_id));`,
  ],
  ["S1109 qualquer conta lê", `alter policy reported_baselines_select on ${TABLE} using (true);`],
  ["S1110 gravar direto na tabela", `grant insert on ${TABLE} to authenticated;`],
  inSave(
    "S1111",
    "a data das horas se renova a cada correção",
    "when excluded.admin_hours_now = rb.admin_hours_now then",
    "when false then",
  ),
  inSave(
    "S1112",
    "a data das horas nunca se renova",
    "when excluded.admin_hours_now = rb.admin_hours_now then",
    "when excluded.admin_hours_now is not null then",
  ),
  inSave(
    "S1113",
    "o campo esvaziado guarda o número velho",
    "period = excluded.period",
    "period = coalesce(excluded.period, rb.period)",
  ),
  inSave(
    "S1122",
    "a última pessoa a salvar apaga a folha da outra",
    "if v_updated_at is distinct from p_seen_at then",
    "if false then",
  ),
  without("S1114", "porcentagem e contagem juntas", "one_way"),
  without("S1115", "quantas, sem dizer de quantas", "counts_pair"),
  without("S1116", "quem saiu, sem os ativos", "left_needs_active"),
  without("S1117", "frequência fora de 0 a 100", "attendance"),
  without("S1118", "horas a mais do que a semana", "hours"),
  without("S1119", "quebra de linha na origem", "source"),
  [
    "S1120 o texto livre aparece no Histórico",
    "update private.audit_field_map set show_value = true where entity = 'reported_baselines' and column_name = 'source';",
  ],
  [
    "S1121 a exportação leva a de todas as academias",
    replaceInFunction(
      "S1121",
      "public.export_academy_data(uuid)",
      "from public.reported_baselines rb where rb.academy_id = p_academy_id",
      "from public.reported_baselines rb",
    ),
  ],
];
