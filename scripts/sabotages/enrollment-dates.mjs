// Revisão geral antes do piloto: a data de matrícula em Resultados e na importação (20270101000400,
// S690 a S719).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "revisao-matricula";
export const files = ["51_enrollment_dates"];
const ROWS = "private.results_rows(uuid, date, date, timestamptz)";
const IMPORT = "public.import_students(uuid, jsonb, text, boolean, date)";
const EVENT_DAY = "else day.on_date end as became_on";
const FUTURE = "or v_enrolled > v_today)";
export const sabotages = [
  // Novas matrículas: que data vale
  [
    "S690 criado ativo conta no dia do lançamento",
    replaceInFunction("S690", ROWS, "case when e.from_status is null", "case when false"),
  ],
  [
    "S691 nascido inativo conta no dia da ativação",
    replaceInFunction("S691", ROWS, "b.from_status is null and b.to_status = 'inactive'", "false"),
  ],
  [
    "S692 a volta de quem nasceu inativo conta na matrícula",
    replaceInFunction(
      "S692",
      ROWS,
      "b.to_status in ('active', 'experimental')",
      "b.to_status in ('experimental')",
    ),
  ],
  [
    "S693 inativo que passou por experimental conta na matrícula",
    replaceInFunction(
      "S693",
      ROWS,
      "b.to_status in ('active', 'experimental')",
      "b.to_status in ('active')",
    ),
  ],
  [
    "S694 experimental conta na data de matrícula",
    replaceInFunction(
      "S694",
      ROWS,
      EVENT_DAY,
      `when e.from_status = 'experimental' then s.enrolled_on ${EVENT_DAY}`,
    ),
  ],
  [
    "S695 rematrícula conta na data de matrícula",
    replaceInFunction(
      "S695",
      ROWS,
      EVENT_DAY,
      `when e.from_status in ('inactive', 'cancelled') then s.enrolled_on ${EVENT_DAY}`,
    ),
  ],
  [
    "S696 a volta de afastado conta",
    replaceInFunction("S696", ROWS, "and e.from_status is distinct from 'on_leave'", ""),
  ],
  [
    "S697 matrícula futura conta antes do dia",
    replaceInFunction(
      "S697",
      ROWS,
      "where d.became_on between p_month and v_end",
      "where d.became_on between p_month and (p_month + interval '1 month' - interval '1 day')::date",
    ),
  ],
  [
    "S698 empate no mesmo instante sem a ordem de gravação",
    replaceInFunction(
      "S698",
      ROWS,
      "(b.changed_at, b.id) < (e.changed_at, e.id)",
      "b.changed_at < e.changed_at",
    ),
  ],
  [
    "S699 uma linha por data, não por aluno",
    replaceInFunction(
      "S699",
      ROWS,
      "group by d.student_id, d.full_name;",
      "group by d.student_id, d.full_name, d.became_on;",
    ),
  ],
  [
    "S700 vale a última data do mês",
    replaceInFunction("S700", ROWS, "min(d.became_on)", "max(d.became_on)"),
  ],
  [
    "S701 o dia da mudança em UTC",
    replaceInFunction(
      "S701",
      ROWS,
      EVENT_DAY,
      "else (e.changed_at at time zone 'UTC')::date end as became_on",
    ),
  ],
  [
    "S702 novas matrículas sem o filtro da academia",
    replaceInFunction(
      "S702",
      ROWS,
      "where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct",
      "where e.to_status = 'active' and e.from_status is distinct",
    ),
  ],
  [
    "S703 conta antes de ter sido lançado",
    replaceInFunction(
      "S703",
      ROWS,
      "and (e.changed_at at time zone v_tz)::date <= p_today\n      and not private",
      "and not private",
    ),
  ],
  [
    "S704 o arquivado some da conta do mês",
    replaceInFunction(
      "S704",
      ROWS,
      "where d.became_on between p_month and v_end",
      "join public.students z on z.id = d.student_id and z.archived_at is null where d.became_on between p_month and v_end",
    ),
  ],
  // A criança convertida de um interessado: experimental e ativa no mesmo instante
  [
    "S717 a criança convertida conta no dia da conversão",
    replaceInFunction("S717", ROWS, "(e.from_status = 'experimental'", "(false"),
  ],
  [
    "S718 todo experimental conta na data de matrícula",
    replaceInFunction("S718", ROWS, "and b.changed_at = e.changed_at))", "))"),
  ],
  [
    "S719 a regra passa a depender do texto do motivo",
    replaceInFunction(
      "S719",
      ROWS,
      "and b.changed_at = e.changed_at))",
      "and b.changed_at = e.changed_at and e.reason = 'Cadastro'))",
    ),
  ],
  // Importação: data de matrícula
  ["S705 a importação aceita matrícula no futuro", replaceInFunction("S705", IMPORT, FUTURE, ")")],
  [
    "S706 a importação recusa a matrícula de hoje",
    replaceInFunction("S706", IMPORT, FUTURE, "or v_enrolled >= v_today)"),
  ],
  [
    "S707 o futuro é medido pelo dia do servidor",
    replaceInFunction("S707", IMPORT, FUTURE, "or v_enrolled > current_date)"),
  ],
  [
    "S708 só a gravação recusa o futuro",
    replaceInFunction("S708", IMPORT, FUTURE, "or (v_commit and v_enrolled > v_today))"),
  ],
  [
    "S709 só a prévia recusa o futuro",
    replaceInFunction("S709", IMPORT, FUTURE, "or (not v_commit and v_enrolled > v_today))"),
  ],
  [
    "S710 matrícula antes do nascimento passa",
    replaceInFunction("S710", IMPORT, "v_enrolled < v_birth or ", ""),
  ],
  [
    "S711 sem data, a matrícula não é hoje",
    replaceInFunction(
      "S711",
      IMPORT,
      "coalesce(v_enrolled, v_today)",
      "coalesce(v_enrolled, v_today - 40)",
    ),
  ],
  // Quem pode
  [
    "S712 a função interna aberta a quem está logado",
    `grant usage on schema private to authenticated; grant execute on function ${ROWS} to authenticated;`,
  ],
  ["S713 o anônimo executa a importação", `grant execute on function ${IMPORT} to anon;`],
  [
    "S714 o professor importa",
    replaceInFunction(
      "S714",
      IMPORT,
      "array['owner', 'admin']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S715 o financeiro vê a lista de Resultados",
    replaceInFunction(
      "S715",
      "public.academy_results_rows(uuid, date, text)",
      "array['owner', 'admin']",
      "array['owner', 'admin', 'financial']",
    ),
  ],
  ["S716 a importação perde o search_path vazio", `alter function ${IMPORT} reset search_path;`],
];
