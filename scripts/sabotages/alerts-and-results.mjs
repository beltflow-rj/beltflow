// Revisão geral antes do piloto: avisos e resultados (20270101000600, S820 a S839).
import { replaceInFunction } from "../lib/sabotage.mjs";

const CORE = "private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)";
const ROWS = "private.results_rows(uuid, date, date, timestamptz)";
const ARCHIVE = "public.set_student_archived(uuid, boolean)";
const MISSED_FROM = `where cs.academy_id = p_academy_id and cs.status <> 'cancelled'
          and cs.session_date > r.ref_on`;
const ENROLLED =
  "where e.class_id = cs.class_id and e.student_id = s.id and e.starts_on <= cs.session_date";

export const sprint = "revisao-avisos";
export const files = ["53_alerts_and_results"];
export const sabotages = [
  [
    "S820 o aviso abre sem ninguém ter perdido aula",
    replaceInFunction("S820", CORE, "(v_s.enabled_kinds) and m.missed)", "(v_s.enabled_kinds))"),
  ],
  [
    "S821 a aula cancelada conta como aula perdida",
    replaceInFunction(
      "S821",
      CORE,
      MISSED_FROM,
      MISSED_FROM.replace(" and cs.status <> 'cancelled'", ""),
    ),
  ],
  [
    "S822 a aula de hoje conta como perdida",
    replaceInFunction("S822", CORE, "cs.session_date < p_today", "cs.session_date <= p_today"),
  ],
  [
    "S823 a aula do dia da última presença conta como perdida",
    replaceInFunction("S823", CORE, "cs.session_date > r.ref_on", "cs.session_date >= r.ref_on"),
  ],
  [
    "S824 a aula de qualquer turma conta para quem tem turma",
    replaceInFunction(
      "S824",
      CORE,
      ENROLLED,
      ENROLLED.replace("e.class_id = cs.class_id and ", ""),
    ),
  ],
  [
    "S825a quem não tem turma nunca abre",
    replaceInFunction("S825a", CORE, "cs.session_date > coalesce(t.last_day, r.ref_on)", "false"),
  ],
  [
    "S825b quem ficou sem turma no caminho nunca mais abre",
    replaceInFunction(
      "S825b",
      CORE,
      "cs.session_date > coalesce(t.last_day, r.ref_on)",
      "t.last_day is null",
    ),
  ],
  [
    "S825c quem ficou sem turma conta as aulas dos outros desde a última presença",
    replaceInFunction(
      "S825c",
      CORE,
      "cs.session_date > coalesce(t.last_day, r.ref_on)",
      "coalesce(t.last_day, r.ref_on) < p_today",
    ),
  ],
  [
    "S826a a turma arquivada ainda vale como turma",
    replaceInFunction(
      "S826a",
      CORE,
      "least(e.ends_on, (c.archived_at at time zone v_tz)::date)",
      "e.ends_on",
    ),
  ],
  [
    "S826b o dia do arquivamento da turma sai em UTC",
    replaceInFunction(
      "S826b",
      CORE,
      "(c.archived_at at time zone v_tz)::date",
      "c.archived_at::date",
    ),
  ],
  [
    "S827a a aula de antes da matrícula conta como perdida",
    replaceInFunction("S827a", CORE, " and e.starts_on <= cs.session_date", ""),
  ],
  [
    "S827b a matrícula que começa hoje já vale para ontem",
    replaceInFunction("S827b", CORE, "e.starts_on < p_today", "e.starts_on <= p_today"),
  ],
  [
    "S828a a aula de depois da saída da turma conta como perdida",
    replaceInFunction("S828a", CORE, "and (e.ends_on is null or e.ends_on >= cs.session_date)", ""),
  ],
  [
    "S828b o último dia de matrícula não vale",
    replaceInFunction("S828b", CORE, "e.ends_on >= cs.session_date", "e.ends_on > cs.session_date"),
  ],
  [
    "S829 a aula de outra academia conta",
    replaceInFunction(
      "S829",
      CORE,
      MISSED_FROM,
      MISSED_FROM.replace("cs.academy_id = p_academy_id and ", ""),
    ),
  ],
  [
    "S830 a regra tira da lista quem não perdeu aula (o aviso aberto para de subir de nível)",
    replaceInFunction(
      "S830",
      CORE,
      "and p_today - r.ref_on >= v_s.absence_short_days);",
      "and p_today - r.ref_on >= v_s.absence_short_days and m.missed);",
    ),
  ],
  [
    "S831a desarquivar não conta como volta (possível abandono no dia em que ele volta)",
    replaceInFunction(
      "S831a",
      CORE,
      `,
        case when (s.unarchived_at at time zone v_tz)::date <= p_today
             then (s.unarchived_at at time zone v_tz)::date end) as ref_on`,
      ") as ref_on",
    ),
  ],
  [
    "S831b o dia da volta sai em UTC",
    replaceInFunction(
      "S831b",
      CORE,
      "(s.unarchived_at at time zone v_tz)::date",
      "s.unarchived_at::date",
    ),
  ],
  [
    "S831c a volta de depois do dia da rodada já conta",
    replaceInFunction(
      "S831c",
      CORE,
      "case when (s.unarchived_at at time zone v_tz)::date <= p_today",
      "case when true",
    ),
  ],
  [
    "S832 o aviso de antes da volta fica aberto depois de desarquivar",
    replaceInFunction(
      "S832",
      CORE,
      "elsif (v_student.unarchived_at at time zone v_tz)::date\n",
      "elsif false and (v_student.unarchived_at at time zone v_tz)::date\n",
    ),
  ],
  [
    "S833a desarquivar não guarda a data",
    replaceInFunction(
      "S833a",
      ARCHIVE,
      "when v_s.archived_at is not null and p_archived is not true then now()",
      "when false then now()",
    ),
  ],
  [
    "S833b repetir o pedido de desarquivar vira uma volta nova",
    replaceInFunction(
      "S833b",
      ARCHIVE,
      "when v_s.archived_at is not null and p_archived",
      "when p_archived",
    ),
  ],
  [
    "S833c arquivar de novo apaga a última volta",
    replaceInFunction("S833c", ARCHIVE, "else v_s.unarchived_at end", "else null end"),
  ],
  [
    "S834a o professor desarquiva",
    replaceInFunction(
      "S834a",
      ARCHIVE,
      "array['owner', 'admin']",
      "array['owner', 'admin', 'instructor']",
    ),
  ],
  [
    "S834b desarquivar sem conferir o papel nem a academia",
    replaceInFunction(
      "S834b",
      ARCHIVE,
      "perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);",
      "",
    ),
  ],
  [
    "S835 o aviso da turma abre contando chamada aberta",
    replaceInFunction(
      "S835",
      CORE,
      "public.attendance a on a.session_id = cs.id\n      where cs.class_id = c.id and cs.status = 'closed'",
      "public.attendance a on a.session_id = cs.id\n      where cs.class_id = c.id and cs.status <> 'cancelled'",
    ),
  ],
  [
    "S836 a chamada aberta acaba com o episódio dispensado da turma",
    replaceInFunction(
      "S836",
      CORE,
      "public.attendance x on x.session_id = cs.id\n      where cs.class_id = c.id and cs.status = 'closed'",
      "public.attendance x on x.session_id = cs.id\n      where cs.class_id = c.id and cs.status <> 'cancelled'",
    ),
  ],
  [
    "S837 a chamada aberta fecha o aviso como turma recuperada",
    replaceInFunction(
      "S837",
      CORE,
      "where cs.class_id = v_class.id and cs.status = 'closed'",
      "where cs.class_id = v_class.id and cs.status <> 'cancelled'",
    ),
  ],
  [
    "S838 a frequência de Resultados conta chamada aberta",
    replaceInFunction("S838", ROWS, "and cs.status = 'closed'", "and cs.status <> 'cancelled'"),
  ],
  [
    "S839a quem veio da planilha sem a data conta como matrícula nova",
    replaceInFunction(
      "S839a",
      ROWS,
      "then null else s.enrolled_on end",
      "then s.enrolled_on else s.enrolled_on end",
    ),
  ],
  [
    "S839b ninguém que veio da planilha conta, nem com a data",
    replaceInFunction(
      "S839b",
      ROWS,
      "and (i.changed_at at time zone v_tz)::date = s.enrolled_on)",
      ")",
    ),
  ],
  [
    "S839c o dia da importação sai em UTC",
    replaceInFunction(
      "S839c",
      ROWS,
      "(i.changed_at at time zone v_tz)::date = s.enrolled_on",
      "i.changed_at::date = s.enrolled_on",
    ),
  ],
  [
    "S839d quem foi cadastrado à mão no dia da matrícula também não conta",
    replaceInFunction("S839d", ROWS, " and i.reason = 'Importação de planilha'", ""),
  ],
  [
    "S839e a API executa as contas de Resultados direto",
    "grant execute on function private.results_rows(uuid, date, date, timestamptz) to authenticated;",
  ],
];
