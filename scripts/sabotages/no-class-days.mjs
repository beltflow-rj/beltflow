// Sprint 19b: dias sem aula, ausência combinada e os avisos (20270101002200 e 20270101002300, S1213 a S1235, S1239 a S1255 e S1285 a S1289 e S1340 a S1347).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "19b-dias";
export const files = ["72_no_class_days"];

const ROLES = "array['owner', 'admin']";
const TEAM = "array['owner', 'admin', 'instructor']";
const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inAdd = inside("public.add_no_class_days(uuid, date, date, uuid[], text)");
const inRemove = inside("public.remove_no_class_days(uuid, uuid)");
const inSet = inside("public.set_planned_absence(uuid, date)");
const inClear = inside("public.clear_planned_absence(uuid)");
const inNever = inside("public.never_came_students(uuid)");
const inClass = inside("private.class_off_on(uuid, uuid, date)");
const inDays = inside("private.students_off_dates(uuid, uuid[], date[], date)");
const inBack = inside("private.planned_absence_back(public.student_planned_absences, date)");
const inOn = inside("public.planned_absences_on(uuid, date, uuid)");
const inCore = inside("private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)");

export const sabotages = [
  // Quem pode.
  inAdd("S1213", "o professor registra dia sem aula", ROLES, TEAM),
  inRemove("S1214", "o professor desfaz dia sem aula", ROLES, TEAM),
  inAdd("S1215", "a suspensa registra", "private.require_role(", "private.require_read_role("),
  inRemove("S1216", "a suspensa desfaz", "private.require_role(", "private.require_read_role("),
  inSet(
    "S1217",
    "o financeiro combina ausência",
    TEAM,
    "array['owner', 'admin', 'instructor', 'financial']",
  ),
  inClear(
    "S1218",
    "tira a ausência sem conferir quem é",
    "perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
    "",
  ),
  inNever("S1219", "o professor lê quem ainda não veio", ROLES, TEAM),
  [
    "S1220 o financeiro lê a ausência combinada",
    "alter policy student_planned_absences_select on public.student_planned_absences using (private.is_academy_member(academy_id));",
  ],
  [
    "S1221 qualquer conta lê os dias sem aula",
    "alter policy no_class_periods_select on public.no_class_periods using (true);",
  ],
  ["S1222 gravar direto na tabela", "grant insert on public.no_class_periods to authenticated;"],
  // Outra academia.
  inRemove(
    "S1223",
    "desfaz o registro de outra academia",
    "where p.id = p_id and p.academy_id = p_academy_id",
    "where p.id = p_id",
  ),
  inAdd(
    "S1224",
    "turma de outra academia só esbarra na chave",
    "where c.academy_id = p_academy_id and c.id = any",
    "where c.id = any",
  ),
  // As regras de cada campo.
  inAdd(
    "S1225",
    "61 dias passam na conferência",
    "p_ends_on - p_starts_on >= 60",
    "p_ends_on - p_starts_on >= 61",
  ),
  inAdd(
    "S1226",
    "o limite é de 59 dias",
    "p_ends_on - p_starts_on >= 60",
    "p_ends_on - p_starts_on >= 59",
  ),
  inAdd("S1227", "o passado não tem limite", "p_starts_on < v_today - 60 or", ""),
  inAdd(
    "S1228",
    "o hoje é o do servidor",
    "v_today := private.today_in(p_academy_id);",
    "v_today := current_date;",
  ),
  inAdd("S1229", "a turma arquivada entra", "and c.archived_at is null", ""),
  inAdd("S1230", "dois toques gravam duas vezes", "if found then return v_id; end if;", ""),
  inAdd(
    "S1231",
    "o registro com uma turma a menos vale como repetido",
    "= cardinality(v_class_ids)\n",
    ">= 0\n",
  ),
  inSet("S1232", "aceita 181 dias", "v_today + 180", "v_today + 181"),
  inSet("S1233", "aceita ontem", "p_away_until < v_today", "p_away_until < v_today - 1"),
  inSet(
    "S1234",
    "o hoje da ausência é o do servidor",
    "v_today := private.today_in(v_s.academy_id);",
    "v_today := current_date;",
  ),
  inSet("S1235", "o arquivado combina ausência", "v_s.archived_at is not null or", ""),
  // Os avisos.
  inClass(
    "S1239",
    "os dias da outra academia valem aqui",
    "where p.academy_id = p_academy_id and",
    "where",
  ),
  inDays("S1240", "basta uma turma parada", "bool_and((d.whole", "bool_or((d.whole"),
  inDays(
    "S1241",
    "a turma de que ele já saiu segura o prazo",
    "(e.ends_on is null or e.ends_on >= d.day)",
    "true",
  ),
  inDays(
    "S1242",
    "quem não tem turma para com qualquer registro",
    "coalesce(e.off, d.whole and",
    "coalesce(e.off, true and",
  ),
  inDays(
    "S1243",
    "o dia coberto duas vezes conta duas vezes",
    "select c.day, bool_or(c.class_id is null) as whole from covered c group by c.day",
    "select c.day, c.class_id is null as whole from covered c",
  ),
  inDays(
    "S1244",
    "o dia de antes da volta entra na conta",
    "d.day > w.after_on",
    "d.day > w.after_on - 9",
  ),
  inDays(
    "S1285",
    "a chamada que existe não segura o dia para os avisos",
    "where cs.academy_id = p_academy_id and cs.status <> 'cancelled'",
    "where false",
  ),
  inDays(
    "S1286",
    "os dias da outra academia valem nos avisos daqui",
    "where p.academy_id = p_academy_id and",
    "where",
  ),
  inCore(
    "S1287",
    "os dias sem aula desfeitos continuam no aviso",
    "a2.details - 'no_class_days' || c.details",
    "a2.details || c.details",
  ),
  inCore(
    "S1245",
    "os dias sem aula contam no prazo",
    "p_today - s.ref_on - coalesce(o.days, 0) as days",
    "p_today - s.ref_on as days",
  ),
  inCore(
    "S1246",
    "a ausência combinada não segura o aviso",
    "select pa.away_until from public.student_planned_absences pa",
    "select null::date from public.student_planned_absences pa",
  ),
  inCore(
    "S1247",
    "o aviso não fecha com os dias registrados depois",
    "v_reason := 'no_class_days';",
    "v_reason := null;",
  ),
  inCore(
    "S1248",
    "possível abandono não volta a sem treinar",
    "when a2.kind = 'absence_long' and c.kind = 'absence_short'",
    "when false",
  ),
  inCore(
    "S1249",
    "aumentar o prazo fecha o aviso aberto",
    "if p_today - v_from_absence >= v_s.absence_short_days and",
    "if",
  ),
  inCore(
    "S1250",
    "o aviso não fecha com a ausência combinada",
    "v_reason := 'planned_absence';",
    "v_reason := null;",
  ),
  inSet(
    "S1251",
    "registrar a ausência não fecha o aviso na hora",
    "a.status in ('open', 'snoozed')",
    "false",
  ),
  [
    "S1252 os avisos só mudam depois de 10 minutos",
    "drop trigger no_class_periods_mark_alerts on public.no_class_periods;",
  ],
  inSet(
    "S1288",
    "a ausência e a conferência travam uma à outra",
    "order by a.id for update;",
    "order by a.id;",
  ),
  [
    "S1289 a rodada que está no meio não percebe a mudança",
    replaceInFunction(
      "S1289",
      "private.days_mark_alerts()",
      "else new.academy_id end;",
      "else new.academy_id end and s.last_refreshed_at is not null;",
    ),
  ],
  inClear(
    "S1354",
    "tirar a ausência vencida deixa dois avisos",
    "a.details ->> 'since' = v_pa.away_until::text",
    "false",
  ),
  // Quem voltou antes do combinado.
  inCore(
    "S1340",
    "a ausência segura o aviso de quem já voltou",
    "and (pa.updated_at at time zone v_tz)::date >= lp.last_on",
    "",
  ),
  inCore(
    "S1341",
    "a ausência que acabou fecha o aviso de quem sumiu de novo",
    "and (pa.updated_at at time zone v_tz)::date >= (v_alert.details ->> 'last_present_on')::date",
    "",
  ),
  inBack("S1342", "falta é volta", "and a.status = 'present'", ""),
  inBack(
    "S1343",
    "o treino do dia em que combinou já é volta",
    "cs.session_date > (p_absence",
    "cs.session_date >= (p_absence",
  ),
  inBack("S1344", "o treino de depois do dia pedido conta", "and cs.session_date <= p_until", ""),
  inBack("S1345", "presença em aula cancelada é volta", "and cs.status <> 'cancelled'", ""),
  inSet(
    "S1346",
    "voltou e combina a mesma data: não vale",
    "or private.planned_absence_back(pa, v_today) is not null",
    "",
  ),
  inOn(
    "S1347",
    "o financeiro lê quem está fora",
    TEAM,
    "array['owner', 'admin', 'instructor', 'financial']",
  ),
  // "Ainda não vieram".
  inNever("S1253", "os dias sem aula contam para quem nunca veio", "- coalesce(o.days, 0)", ""),
  inNever(
    "S1254",
    "a ausência combinada não conta para quem nunca veio",
    "greatest(m.first_on, pa.away_until)",
    "m.first_on",
  ),
  inNever(
    "S1255",
    "presença em aula cancelada tira da lista",
    "and cs.status <> 'cancelled'\n",
    "\n",
  ),
];
