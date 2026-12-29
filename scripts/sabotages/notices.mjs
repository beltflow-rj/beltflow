// Sprint 20b e 20c: avisos no celular e recado para o aluno (20270101002800 e 20270101002900, S1500 a S1577).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "20b-avisos";
export const files = [
  "48_service_key_least_privilege",
  "57_privacy",
  "76_student_messages",
  "77_notices",
];

const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inReaders = inside("private.portal_readers(uuid, uuid)");
const inSend = inside("public.send_student_message(uuid, text)");
const inWithdraw = inside("public.withdraw_student_message(uuid)");
const inPortal = inside("public.portal_student_messages(text, uuid)");
const inRegister = inside("public.register_push_device(text, text, text, text, text)");
const inRemove = inside("public.remove_push_device(text, text)");
const inDoor = inside("private.notice_academy(text)");
const inLive = inside("private.live_devices(uuid)");
const inStaff = inside("private.notice_staff(uuid)");
const inEnabled = inside("private.notice_enabled(uuid, text)");
const inSetting = inside("public.set_notice_setting(uuid, text, boolean)");
const inReadersOf = inside("public.student_message_readers(uuid)");
const inSettle = inside("public.settle_push_device(text)");
const inDevices = inside("public.my_push_devices(text, text)");
const inRemoveListed = inside("public.remove_my_push_device(uuid)");
const inReach = inside("public.notice_reach(uuid)");
const inOverdue = inside("public.overdue_students(uuid)");
const inWho = inside("private.notice_candidates(uuid, timestamp with time zone, boolean, boolean)");
const inHour = inside("private.notice_hour(timestamp with time zone, text)");
const inClaim = inside(
  "private.claim_academy_notices(uuid, timestamp with time zone, boolean, integer, integer)",
);
const inRound = inside("public.claim_notices(timestamp with time zone, boolean, integer, integer)");
const inReport = inside("public.report_notice(uuid, text, uuid[], integer)");
const inPurge = inside("private.purge_notices(timestamp with time zone)");
const inEraseStudent = inside("private.erase_student(uuid, boolean)");
const inEraseAccounts = inside("private.erase_accounts(uuid, uuid[])");
const TEAM = "array['owner', 'admin', 'instructor']";
const EVERYONE = "array['owner', 'admin', 'instructor', 'financial']";
const NOBODY_READS = "not exists (select 1 from private.portal_readers(v_s.academy_id, v_s.id))";

export const sabotages = [
  // Quem lê.
  inReaders("S1500", "o responsável sem conferência recebe", "and sg.verified_at is not null", ""),
  inReaders("S1501", "quem não é responsável legal recebe", "and sg.is_legal_guardian", ""),
  inReaders("S1502", "a criança com conta própria recebe", "where not s.minor and", "where"),
  inReaders("S1503", "a mãe continua lendo depois dos 18", "where s.minor", "where true"),
  inReaders("S1504", "quem cancelou continua lendo", "and s.status <> 'cancelled'", ""),
  // O recado.
  inSend("S1505", "o financeiro escreve recado", TEAM, EVERYONE),
  inSend("S1506", "recado sem ninguém para ler", NOBODY_READS, "false"),
  inSend("S1507", "sem limite por dia", ">= 5 then", ">= 5000 then"),
  inSend(
    "S1508",
    "dois toques mandam dois recados",
    "interval '10 minutes'",
    "interval '0 minutes'",
  ),
  inWithdraw(
    "S1509",
    "o professor retira o recado de outro",
    "if v_role = 'instructor' and",
    "if false and",
  ),
  inPortal("S1510", "o retirado continua no portal", "and m.withdrawn_at is null", ""),
  [
    "S1511 o financeiro lê os recados",
    "alter policy student_messages_select on public.student_messages using (private.is_academy_member(academy_id));",
  ],
  // Aparelhos.
  [
    "S1512 qualquer endereço serve de aparelho",
    "alter table public.push_devices drop constraint push_devices_endpoint;",
  ],
  ["S1513 a API lê os aparelhos", "grant select on public.push_devices to authenticated;"],
  inRegister(
    "S1514",
    "o celular continua recebendo os avisos de quem o usava antes",
    "delete from public.push_devices d where d.endpoint = p_endpoint and d.user_id <> v_uid;",
    "",
  ),
  inRegister("S1515", "sem limite de aparelhos", "offset 5)", "offset 500)"),
  inRegister(
    "S1516",
    "aparelho sem sessão",
    "if v_session is null then raise exception 'not_authenticated'; end if;",
    "v_session := coalesce(v_session, gen_random_uuid());",
  ),
  inRemove(
    "S1517",
    "desliga o aparelho de outra pessoa",
    "and d.user_id = (select auth.uid())",
    "",
  ),
  inDoor(
    "S1518",
    "quem não é da academia registra",
    "or exists (select 1 from private.portal_readers(v_academy) r where r.user_id = v_uid)",
    "or true",
  ),
  inLive(
    "S1519",
    "saiu da conta e continua recebendo",
    "s.id = d.session_id and s.user_id = d.user_id",
    "true",
  ),
  // Preferências e configuração.
  inStaff(
    "S1520",
    "professor sem a marca recebe o aviso de atraso",
    "and 'payments.record' = any (m.permissions)",
    "",
  ),
  inStaff("S1521", "quem saiu da equipe recebe", "and m.status = 'active'", ""),
  inEnabled("S1522", "o atraso para o aluno nasce ligado", "p_kind <> 'invoice_overdue'", "true"),
  inSetting("S1523", "o professor muda os avisos da academia", "array['owner', 'admin']", TEAM),
  inReach("S1524", "o professor vê quem tem o aplicativo", "array['owner', 'admin']", TEAM),
  inOverdue(
    "S1525",
    "professor sem a marca vê quem atrasou",
    "private.require_payment_mark(p_academy_id,",
    "(select",
  ),
  inOverdue(
    "S1526",
    "o que vence hoje aparece como atrasado",
    "i.due_on < v_today",
    "i.due_on <= v_today",
  ),
  inOverdue(
    "S1527",
    "telefone de quem não quer mensagens",
    "case when c.blocked is null then c.phone end",
    "c.phone",
  ),
  // Quem recebe o quê.
  inWho(
    "S1528",
    "quem pagou recebe",
    "i.status in ('open', 'partial') and i.amount_cents > i.paid_cents",
    "true",
  ),
  inWho("S1529", "avisa no dia do vencimento", "where l.days < 0 or", "where l.days <= 0 or"),
  inWho("S1530", "cobra o aluno já no primeiro dia de atraso", "l.days >= 3", "l.days >= 1"),
  inWho(
    "S1531",
    "mais de um aviso de atraso por dia",
    "and (n.claimed_at at time zone t.tz)::date = t.today",
    "and false",
  ),
  inWho(
    "S1532",
    "o recado de uma turma vai para todos",
    "on an.audience = 'all' or exists",
    "on true or exists",
  ),
  inWho("S1533", "recado tirado do mural ainda avisa", "and an.withdrawn_at is null", ""),
  inWho(
    "S1534",
    "dia sem aula para quem não teria aula",
    "and h.weekday = extract(dow from x.day)::integer",
    "",
  ),
  inWho(
    "S1535",
    "dia sem aula para a turma que vai ter aula",
    "and private.class_off_on(p_academy_id, c.id, x.day)",
    "",
  ),
  inWho("S1536", "graduação anulada avisa", "and g.voided_at is null", ""),
  inWho("S1537", "graduação antiga avisa", "and g.graduated_on >= t.today - 30", ""),
  inWho("S1538", "recado retirado avisa", "and m.withdrawn_at is null", ""),
  inWho("S1539", "quem desligou recebe", "and not f.kind = any (coalesce(p.muted, '{}'))", ""),
  inWho(
    "S1540",
    "o que a academia desligou sai",
    "where private.notice_enabled(p_academy_id, f.kind)",
    "where true",
  ),
  inWho("S1541", "e-mail para quem não quer mensagens", "and not f.opted_out", ""),
  inWho("S1542", "e-mail de qualquer assunto", "and k.by_email", ""),
  inWho("S1543", "e-mail sem confirmar", "and u.email_confirmed_at is not null", ""),
  inWho(
    "S1544",
    "e-mail para quem parou de receber",
    "and not 'email' = any (coalesce(p.muted, '{}'))",
    "",
  ),
  inHour("S1545", "avisa antes das 9h", ">= '09:00'", ">= '08:00'"),
  inHour("S1546", "avisa depois das 19h30", "< '19:30'", "< '23:30'"),
  // O envio.
  inClaim(
    "S1547",
    "sem resposta, repete",
    "set status = 'unknown', finished_at = p_now",
    "set status = 'retry', next_try_at = p_now",
  ),
  inClaim(
    "S1548",
    "não espera a hora de tentar de novo",
    "(n.status = 'retry' and n.next_try_at <= p_now)",
    "n.status = 'retry'",
  ),
  inClaim("S1549", "passa do limite de e-mails", "or g.in_channel <= p_email_left", "or true"),
  inRound("S1550", "academia suspensa envia", "where a.status = 'active' and", "where"),
  inRound(
    "S1551",
    "a academia grande leva a rodada inteira",
    "v_per_academy constant integer := 10",
    "v_per_academy constant integer := 50",
  ),
  inRound(
    "S1552",
    "o limite de e-mails do dia não conta o que já saiu",
    "p_email_limit - private.service_emails_today(v_now)",
    "p_email_limit - 0 * private.service_emails_today(v_now)",
  ),
  inside("private.next_send_try(timestamptz, integer, integer)")(
    "S1553",
    "tenta para sempre",
    "p_since + interval '24 hours'",
    "p_since + interval '24000 hours'",
  ),
  inReport("S1554", "o enviado volta para a fila", "and n.status = 'sending'", ""),
  inReport(
    "S1555",
    "um envio apaga o aparelho de outra pessoa",
    "and n.user_id = d.user_id and n.academy_id = d.academy_id",
    "",
  ),
  [
    "S1556 quem entrou pede o envio",
    "grant execute on function public.claim_notices(timestamptz, boolean, integer, integer) to authenticated;",
  ],
  // Guarda e exclusão.
  inPurge("S1557", "o registro não sai", "interval '60 days'", "interval '600 days'"),
  inEraseStudent(
    "S1558",
    "a exclusão do aluno deixa os recados",
    "delete from public.student_messages m where m.student_id = v_s.id;",
    "",
  ),
  inEraseAccounts(
    "S1559",
    "a exclusão da mãe deixa o aparelho",
    "delete from public.push_devices d where d.academy_id = p_academy_id and d.user_id = v_id;",
    "",
  ),
  // Os achados da revisão.
  inWho(
    "S1560",
    "o aluno apagado conta como atrasado",
    "and not private.is_erased_student(l.student_id)",
    "",
  ),
  inRound(
    "S1561",
    "um lote leva mais e-mails do que cabem no tempo",
    "least(p_email_limit - private.service_emails_today(v_now), 5)",
    "least(p_email_limit - private.service_emails_today(v_now), 50)",
  ),
  inside("private.service_emails_today(timestamptz)")(
    "S1562",
    "a reserva não usada gasta o limite",
    "and n.status <> 'retry' and n.claimed_at",
    "and n.claimed_at",
  ),
  inClaim(
    "S1563",
    "a nova tentativa de e-mail leva outra chave",
    "case when c.channel = 'email' then n.delivery_id end",
    "null::uuid",
  ),
  inOverdue(
    "S1564",
    "a lista corta sem avisar",
    "sai daqui.\n           v_more\n",
    "sai daqui.\n           false\n",
  ),
  inSend(
    "S1565",
    "o erro conta que o aluno existe em outra academia",
    "or not private.is_academy_member(v_s.academy_id)",
    "",
  ),
  inWithdraw(
    "S1566",
    "o erro conta que o recado existe em outra academia",
    "or not private.is_academy_member(v_m.academy_id)",
    "",
  ),
  inReadersOf(
    "S1567",
    "ver quem lê conta que o aluno existe em outra academia",
    "or not private.is_academy_member(v_academy)",
    "",
  ),
  // Os achados da revisão das telas.
  inSettle(
    "S1568",
    "abrir com outra conta deixa o aparelho com a anterior",
    "and d.user_id <> v_uid",
    "and false",
  ),
  inSettle(
    "S1569",
    "entrar de novo perde o aparelho",
    "set session_id = v_session",
    "set session_id = d.session_id",
  ),
  inReadersOf(
    "S1570",
    "promete aviso que a academia desligou",
    "private.notice_enabled(v_academy, 'student_message')",
    "true",
  ),
  inReadersOf(
    "S1571",
    "promete aviso que a pessoa desligou",
    "'student_message' = any (p.muted)",
    "false",
  ),
  inPortal(
    "S1572",
    "quem ganhou acesso depois lê os recados antigos",
    "c.message_id = m.id and c.user_id = (select auth.uid())",
    "true",
  ),
  inWho("S1573", "quem ganhou acesso depois recebe o aviso", "and w.user_id = r.user_id", ""),
  inOverdue("S1574", "a lista corta um aluno pela metade", "<= 500", "<= 499"),
  inDevices(
    "S1575",
    "a pessoa vê o aparelho dos outros",
    "where d.user_id = (select auth.uid())",
    "where true",
  ),
  inRemoveListed(
    "S1576",
    "desliga o aparelho de outra pessoa, de longe",
    "and d.user_id = (select auth.uid())",
    "",
  ),
  inEraseAccounts(
    "S1577",
    "a exclusão da mãe deixa a lista do que ela podia ler",
    "delete from public.student_message_recipients c where c.academy_id = p_academy_id and c.user_id = v_id;",
    "",
  ),
];
