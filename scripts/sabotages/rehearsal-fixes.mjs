// O ensaio do primeiro dia: avisos e graduação (20270101001800, S1123 a S1138).
import { replaceInFunction } from "../lib/sabotage.mjs";

const MARK = "private.invoices_mark_alerts()";
const REFRESH = "public.refresh_academy_alerts(uuid, boolean)";
const CORE = "private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)";
const ROWS = "private.graduation_eligibility_rows(uuid, uuid, date)";
const NO_STEP_DATES = `v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
          null::text, null::uuid, null::public.belt_color, null::smallint, 'no_step'::text`;
const NO_STEP_WARNING = `null::boolean, null::boolean, null::jsonb, null::jsonb,
          case when v_s.status = 'on_leave' then '["on_leave"]'::jsonb else '[]'::jsonb end`;

export const sprint = "ensaio";
export const files = ["67_rehearsal_fixes"];
export const sabotages = [
  [
    "S1123 a mensalidade gerada vencida não chega aos avisos",
    "drop trigger invoices_mark_alerts_insert on public.invoices;",
  ],
  [
    "S1124 a mensalidade paga continua em Ações",
    "drop trigger invoices_mark_alerts_update on public.invoices;",
  ],
  [
    "S1125 a segunda parte paga não muda o valor da cobrança",
    replaceInFunction(
      "S1125",
      MARK,
      "(n.status, n.paid_cents) is distinct from (o.status, o.paid_cents)",
      "n.status is distinct from o.status",
    ),
  ],
  [
    "S1126 qualquer mudança na mensalidade pede conferência",
    replaceInFunction(
      "S1126",
      MARK,
      "(n.status, n.paid_cents) is distinct from (o.status, o.paid_cents)",
      "true",
    ),
  ],
  [
    "S1127 a mensalidade de uma academia mexe nos avisos de todas",
    replaceInFunction("S1127", MARK, "where l.academy_id = any (v_academies)", "where true"),
  ],
  [
    "S1128 o pagamento espera quem segura a linha dos avisos",
    replaceInFunction("S1128", MARK, " skip locked", ""),
  ],
  [
    "S1129 a função do gatilho roda com os poderes de quem grava",
    `alter function ${MARK} security invoker;`,
  ],
  [
    "S1130 qualquer conta executa a função do gatilho",
    `grant execute on function ${MARK} to authenticated;`,
  ],
  [
    "S1131 o gatilho roda por linha",
    `drop trigger invoices_mark_alerts_insert on public.invoices;
     create trigger invoices_mark_alerts_insert after insert on public.invoices
     referencing new table as new_rows for each row execute function ${MARK};`,
  ],
  [
    "S1132 a rodada marca por cima do pagamento que entrou no meio",
    replaceInFunction(
      "S1132",
      REFRESH,
      "s.xmin = v_version",
      "s.updated_at is not distinct from v_set.updated_at",
    ),
  ],
  [
    "S1133 o cadastro volta a contar como volta à ativa",
    replaceInFunction(
      "S1133",
      CORE,
      "e.from_status <> 'active'\n              and",
      "e.from_status is distinct from 'active'\n              and",
    ),
  ],
  [
    "S1134 o cadastro fecha o aviso de ausência",
    replaceInFunction(
      "S1134",
      CORE,
      "e.from_status <> 'active'\n            and",
      "e.from_status is distinct from 'active'\n            and",
    ),
  ],
  [
    "S1135 nenhuma volta à ativa conta",
    replaceInFunction(
      "S1135",
      CORE,
      "e.from_status <> 'active'\n              and",
      "false\n              and",
    ),
  ],
  [
    "S1136 quem está sem passo some de novo",
    replaceInFunction("S1136", ROWS, "if not found then", "if false then"),
  ],
  [
    "S1137 quem está sem passo vem sem as datas",
    replaceInFunction(
      "S1137",
      ROWS,
      NO_STEP_DATES,
      NO_STEP_DATES.replace(
        "v_rank.belt_since, v_rank.last_graduated_on",
        "null::date, null::date",
      ),
    ),
  ],
  [
    "S1138 quem está sem passo perde o aviso de afastado",
    replaceInFunction(
      "S1138",
      ROWS,
      NO_STEP_WARNING,
      "null::boolean, null::boolean, null::jsonb, null::jsonb, '[]'::jsonb",
    ),
  ],
];
