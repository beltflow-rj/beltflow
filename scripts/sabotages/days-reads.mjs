// Sprint 19b: portal, experimental do dia, Resultados e quem faltou a todas (20270101002300 e 002400, S1236 a S1238 e S1256 a S1284).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "19b-leituras";
export const files = ["73_days_reads"];

const TEAM = "array['owner', 'admin', 'instructor']";
const EVERYONE = "array['owner', 'admin', 'instructor', 'financial']";
const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inPortal = inside("public.portal_overview(text, uuid)");
const inTrials = inside("public.class_day_trials(uuid, date)");
const inAll = inside("public.absent_all_sessions(uuid, date, date)");
const inRows = inside("private.results_rows(uuid, date, date, timestamptz)");
const inUse = inside("private.archived_without_use(public.students)");

const inClass = inside("private.class_off_on(uuid, uuid, date)");

export const sabotages = [
  // A turma sem aula no dia.
  inClass(
    "S1236",
    "a chamada que existe não vale mais que o registro",
    "and cs.status <> 'cancelled'",
    "and false",
  ),
  inClass("S1237", "a aula cancelada vale como aula", "and cs.status <> 'cancelled'", ""),
  inClass(
    "S1238",
    "o registro de uma turma para todas",
    "p.audience = 'all' or exists",
    "true or exists",
  ),
  inPortal(
    "S1256",
    "o portal anuncia treino em dia sem aula",
    "and not private.class_off_on(v_academy, c.id, d.on_date)",
    "",
  ),
  inPortal(
    "S1257",
    "recesso de mais de duas semanas: nenhum treino",
    "for v_block in 0..8 loop",
    "for v_block in 0..0 loop",
  ),
  inPortal(
    "S1351",
    "a procura não tem teto",
    "for v_block in 0..8 loop",
    "for v_block in 0..80 loop",
  ),
  inPortal(
    "S1352",
    "a parada com folga no meio só diz a primeira semana",
    "elsif v_off_from is not null and v_class.on_date is not null then",
    "elsif false then",
  ),
  inPortal(
    "S1353",
    "a procura para com a grade ainda parada",
    "exit when found or not exists (",
    "exit when found or true or not exists (",
  ),
  inPortal(
    "S1258",
    "a parada só vai até o primeiro dia",
    "v_off_until := v_off_until + 1;",
    "exit;",
  ),
  inPortal("S1259", "a parada não diz desde quando", "v_off_from := v_off_from - 1;", "exit;"),
  inPortal(
    "S1260",
    "avisa a parada que ainda está longe",
    "v_off_from := null;\n    v_off_until := null;",
    "null;",
  ),
  [
    "S1261 o visitante abre o portal",
    "grant execute on function public.portal_overview(text, uuid) to anon;",
  ],
  inPortal(
    "S1290",
    "o portal traz o telefone de outra academia",
    "where st.academy_id = v_academy)",
    "where st.phone is not null order by st.academy_id desc limit 1)",
  ),
  inPortal(
    "S1291",
    "o portal traz também a cidade",
    "select st.phone from",
    "select concat_ws(' ', st.phone, st.city) from",
  ),
  // Experimental do dia.
  inTrials("S1262", "o financeiro vê quem vem", TEAM, EVERYONE),
  inTrials(
    "S1263",
    "qualquer conta vê quem vem",
    "perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);",
    "",
  ),
  inTrials(
    "S1264",
    "sai o nome do responsável",
    "case when l.for_minor then l.participant_first_name else l.full_name end",
    "l.full_name",
  ),
  inTrials(
    "S1265",
    "o professor olha qualquer dia",
    "and p_on between v_today - 3 and v_today",
    "",
  ),
  inTrials("S1266", "a de três dias atrás já não aparece", "v_today - 3", "v_today - 2"),
  inTrials("S1267", "quem vem para outra turma aparece", "and l.trial_class_id = p_class_id", ""),
  inTrials(
    "S1268",
    "quem não tem mais aula marcada aparece",
    "l.stage = 'trial_scheduled' and",
    "",
  ),
  inTrials(
    "S1269",
    "o hoje é o do servidor",
    "v_today := private.today_in(v_academy);",
    "v_today := current_date;",
  ),
  // Resultados.
  inRows(
    "S1270",
    "a ficha repetida arquivada é matrícula nova",
    "and not private.archived_without_use(s)\n  ) d",
    "\n  ) d",
  ),
  inRows(
    "S1271",
    "a volta no mesmo dia é matrícula nova",
    "and x.to_status in ('inactive', 'cancelled')",
    "and false",
  ),
  inRows(
    "S1272",
    "quem termina o dia fora é matrícula nova",
    "not in ('active', 'on_leave')",
    "is null",
  ),
  inRows(
    "S1273",
    "o dia da saída em UTC",
    "(x.changed_at at time zone v_tz)::date = day.on_date",
    "(x.changed_at at time zone 'UTC')::date = day.on_date",
  ),
  inRows(
    "S1274",
    "a ficha repetida é saída",
    "y.active_start and not private.archived_without_use(s)",
    "y.active_start",
  ),
  inUse("S1275", "arquivado a qualquer tempo some dos números", "::date <= 7", "::date <= 70000"),
  inUse("S1349", "o sétimo dia já conta como matrícula", "::date <= 7", "::date <= 6"),
  inUse(
    "S1350",
    "os 7 dias são contados em UTC",
    "private.academy_timezone(p_student.academy_id)",
    "'UTC'",
  ),
  inUse("S1276", "falta é uso", "and a.status = 'present'", ""),
  inUse("S1277", "presença em aula cancelada é uso", "and cs.status <> 'cancelled'", ""),
  inUse("S1278", "pagamento estornado é uso", "and p.reversed_at is null", ""),
  // Quem faltou a todas.
  inAll("S1279", "o financeiro lê", TEAM, EVERYONE),
  inAll(
    "S1280",
    "quem veio na aula ainda aberta aparece",
    "bool_or(a.status = 'present')",
    "bool_or(a.status = 'present' and cs.status = 'closed')",
  ),
  inAll("S1281", "presença em aula cancelada tira da lista", "and cs.status <> 'cancelled'", ""),
  inAll(
    "S1282",
    "falta em aula aberta conta",
    "a.status = 'absent' and cs.status = 'closed')::integer",
    "a.status = 'absent')::integer",
  ),
  inAll("S1283", "aceita 32 dias", "p_to - p_from > 30", "p_to - p_from > 31"),
  inAll(
    "S1284",
    "a ausência que acabou antes da semana aparece",
    "and pa.away_until >= p_from",
    "",
  ),
  inAll(
    "S1348",
    "quem já tinha voltado aparece como avisado",
    "and private.planned_absence_back(pa, p_to) is null",
    "",
  ),
];
