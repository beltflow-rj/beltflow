// Frente chamada (lote 2): a frequência, o fechamento e a aula reaberta (20270101000500).
import { replaceInFunction } from "../lib/sabotage.mjs";

const CLOSE = "public.close_session(uuid)";
const REOPEN = "public.reopen_session(uuid)";
const PORTAL = "public.portal_overview(text, uuid)";
const CLASS_DAY =
  "and coalesce(private.student_status_at(s, v_session.starts_at), s.status) in ('experimental', 'active')";

export const sprint = "revisao-chamada";
export const files = ["14_attendance_rules", "23_academy_attendance_rate", "52_attendance_truth"];
export const sabotages = [
  [
    "S800 a frequência do aluno conta aula aberta",
    replaceInFunction(
      "S800",
      "public.student_attendance_summary(uuid, date, date)",
      "and cs.status = 'closed'",
      "and cs.status <> 'cancelled'",
    ),
  ],
  [
    "S801 a frequência da academia conta aula aberta",
    replaceInFunction(
      "S801",
      "public.academy_attendance_rate(uuid)",
      "and cs.status = 'closed'",
      "and cs.status <> 'cancelled'",
    ),
  ],
  [
    "S802 o percentual do portal conta aula aberta",
    replaceInFunction(
      "S802",
      PORTAL,
      "and cs.status = 'closed' and cs.session_date between v_today - 89 and v_today",
      "and cs.status <> 'cancelled' and cs.session_date between v_today - 89 and v_today",
    ),
  ],
  [
    "S803 as semanas seguidas do portal deixam de contar a presença da aula aberta",
    replaceInFunction("S803", PORTAL, "cs.status <> 'cancelled'", "cs.status = 'closed'"),
  ],
  [
    "S804 a presença de aula aberta deixa de valer para a graduação",
    replaceInFunction(
      "S804",
      "private.classes_attended(uuid, date, date)",
      "cs.status <> 'cancelled'",
      "cs.status = 'closed'",
    ),
  ],
  [
    "S805 fechar olha só a situação de hoje (quem estava afastado no dia leva falta)",
    replaceInFunction("S805", CLOSE, CLASS_DAY, ""),
  ],
  [
    "S806 fechar olha só a situação do dia (quem saiu depois da aula ganha falta)",
    replaceInFunction("S806", CLOSE, "and s.status in ('experimental', 'active')\n", "\n"),
  ],
  [
    "S807 quem foi cadastrado depois da aula deixa de levar falta",
    replaceInFunction(
      "S807",
      CLOSE,
      "coalesce(private.student_status_at(s, v_session.starts_at), s.status)",
      "private.student_status_at(s, v_session.starts_at)",
    ),
  ],
  [
    "S808 a situação do dia é lida agora, e não na hora da aula",
    replaceInFunction(
      "S808",
      CLOSE,
      "private.student_status_at(s, v_session.starts_at)",
      "private.student_status_at(s, now())",
    ),
  ],
  [
    "S809 o financeiro reabre aula",
    replaceInFunction(
      "S809",
      REOPEN,
      "array['owner', 'admin', 'instructor']",
      "array['owner', 'admin', 'instructor', 'financial']",
    ),
  ],
  [
    "S810 o professor não reabre aula",
    replaceInFunction(
      "S810",
      REOPEN,
      "array['owner', 'admin', 'instructor']",
      "array['owner', 'admin']",
    ),
  ],
  [
    "S811 reabrir sem conferir o papel nem a academia",
    replaceInFunction(
      "S811",
      REOPEN,
      "v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
      "v_role := 'owner';",
    ),
  ],
  [
    "S812 academia suspensa reabre aula",
    replaceInFunction("S812", REOPEN, "private.require_role(", "private.require_read_role("),
  ],
  [
    "S813 o professor reabre sem prazo",
    replaceInFunction("S813", REOPEN, "if v_role = 'instructor' and", "if false and"),
  ],
  [
    "S814 a janela de 48 horas vale também para o dono",
    replaceInFunction("S814", REOPEN, "if v_role = 'instructor' and", "if"),
  ],
  [
    "S815 reabrir vale para a chamada fechada",
    replaceInFunction(
      "S815",
      REOPEN,
      "if v_session.status <> 'cancelled' then raise exception 'session_not_cancelled'; end if;",
      "",
    ),
  ],
  [
    "S816 reabrir duas vezes dá erro",
    replaceInFunction("S816", REOPEN, "if v_session.status = 'open' then return; end if;", ""),
  ],
  [
    "S817 a aula reaberta continua com quem cancelou e quando",
    replaceInFunction("S817", REOPEN, ", cancelled_at = null, cancelled_by = null", ""),
  ],
  [
    "S818 visitante sem conta executa reopen_session",
    "grant execute on function public.reopen_session(uuid) to anon;",
  ],
  [
    "S819 a chave de serviço executa reopen_session",
    "grant execute on function public.reopen_session(uuid) to service_role;",
  ],
];
