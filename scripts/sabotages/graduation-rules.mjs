// Revisão geral antes do piloto: a regra oficial na graduação (20270101000920, S900 a S914).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "revisao-graduacao";
export const files = ["58_graduation_rules_review"];
const STEP =
  "private.step_criteria(public.students,public.student_ranks,public.belt_levels,smallint,date,text[],jsonb)";
export const sabotages = [
  [
    "S900 a faixa desligada volta a não contar como pulo",
    replaceInFunction(
      "S900",
      STEP,
      "v_official_skip := v_cur_track = 'adults' and p_target.position > v_cur.position + 1;",
      "v_official_skip := v_cur_track = 'adults' and not v_is_degree and p_target.id is distinct from v_next_level.id;",
    ),
  ],
  [
    "S901 o pulo no infantil também sai da regra da IBJJF",
    replaceInFunction(
      "S901",
      STEP,
      "v_official_skip := v_cur_track = 'adults' and p_target.position > v_cur.position + 1;",
      "v_official_skip := p_target.position > v_cur.position + 1;",
    ),
  ],
  [
    "S902 só pular duas faixas conta",
    replaceInFunction(
      "S902",
      STEP,
      "p_target.position > v_cur.position + 1;",
      "p_target.position > v_cur.position + 2;",
    ),
  ],
  [
    "S903 o pulo aparece no critério, mas não derruba o selo oficial",
    replaceInFunction("S903", STEP, "if v_official_skip then v_off_ok := false; end if;", ""),
  ],
  [
    "S904 a faixa desligada derruba também o selo da academia",
    replaceInFunction(
      "S904",
      STEP,
      "if not v_is_next then v_acad_ok := false; end if;",
      "if v_official_skip or not v_is_next then v_acad_ok := false; end if;",
    ),
  ],
  [
    "S905 o pulo da faixa desligada não entra nos critérios",
    replaceInFunction(
      "S905",
      STEP,
      "if v_official_skip or not v_is_next then",
      "if not v_is_next then",
    ),
  ],
  [
    "S906 o critério do pulo diz sempre academia",
    replaceInFunction(
      "S906",
      STEP,
      "case when v_official_skip then 'ibjjf' else 'academy' end",
      "'academy'::text",
    ),
  ],
  [
    "S907 pular grau volta a não pesar no critério da academia",
    replaceInFunction("S907", STEP, "if not v_is_next then v_acad_ok := false; end if;", ""),
  ],
  [
    "S908 a redução III c declarada volta a dizer histórico",
    replaceInFunction(
      "S908",
      STEP,
      "case when p_exceptions && array['juvenile_blue', 'prior_kids_green', 'prior_kids_grey_yellow_orange']\n               then 'declared' else 'history' end",
      "'history'::text",
    ),
  ],
  [
    "S909 a redução III c do histórico passa a dizer declarada",
    replaceInFunction(
      "S909",
      STEP,
      "case when p_exceptions && array['juvenile_blue', 'prior_kids_green', 'prior_kids_grey_yellow_orange']\n               then 'declared' else 'history' end",
      "'declared'::text",
    ),
  ],
  [
    "S910 a III c só vale como declarada pela laranja",
    replaceInFunction(
      "S910",
      STEP,
      "array['juvenile_blue', 'prior_kids_green', 'prior_kids_grey_yellow_orange']",
      "array['prior_kids_grey_yellow_orange']",
    ),
  ],
  [
    "S911 a dispensa do campeão mundial passa por cima do pulo",
    replaceInFunction(
      "S911",
      STEP,
      "if v_official_skip then v_off_ok := false; end if;",
      "if v_official_skip and not ('world_champion' = any (coalesce(p_exceptions, '{}'))) then v_off_ok := false; end if;",
    ),
  ],
  [
    "S912 da preta em diante o pulo não conta",
    replaceInFunction(
      "S912",
      STEP,
      "v_official_skip := v_cur_track = 'adults' and p_target.position > v_cur.position + 1;",
      "v_official_skip := v_cur_track = 'adults' and v_cur.position < 5 and p_target.position > v_cur.position + 1;",
    ),
  ],
  [
    "S913 o cálculo fica executável pela API",
    `grant execute on function ${STEP} to authenticated;`,
  ],
  [
    "S914 faixa seguinte já com grau conta como pulo oficial",
    replaceInFunction(
      "S914",
      STEP,
      "p_target.position > v_cur.position + 1;",
      "(p_target.position > v_cur.position + 1 or (p_target.position > v_cur.position and p_target_degree > 0));",
    ),
  ],
];
