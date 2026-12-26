// Sprint 19c: o professor que dá baixa em pagamentos (20270101002600, S1300 a S1365).
import { replaceInFunction } from "../lib/sabotage.mjs";

export const sprint = "19c-receber";
export const files = ["75_payment_recorders"];

const inside = (signature) => (id, text, from, to) => [
  `${id} ${text}`,
  replaceInFunction(id, signature, from, to),
];
const inMark = inside("public.set_payment_recorder(uuid, boolean)");
const inApprover = inside("public.set_graduation_approver(uuid, boolean)");
const inGate = inside("private.require_payment_mark(uuid, public.academy_role)");
const inFind = inside("public.find_open_invoices(uuid, uuid, text, uuid)");
const inStart = inside("public.start_invoice_search(uuid, text, uuid)");
const inRecord = inside(
  "public.record_payment(uuid, integer, date, public.payment_method, text, uuid)",
);
const inDay = inside("public.my_received_payments(uuid, date)");
const inReceipt = inside("public.my_payment_receipt(uuid)");
const inWords = inside("private.name_has_words(text, text[])");
const inOwnEmail = inside("private.forbid_own_record_email_change()");
const inAccountEmail = inside("private.forbid_account_email_change()");
const inPeople = inside("public.payment_people(uuid)");
const inName = inside("private.audit_profile_name()");
const inBalance = inside("public.my_payment_balance(uuid)");
const inPhrase = inside("private.audit_action_text(text, text, jsonb, jsonb)");
const TEAM = "array['owner', 'financial', 'instructor']";
const WITH_ADMIN = "array['owner', 'admin', 'financial', 'instructor']";
const OTHER = "p.recorded_by = (select auth.uid())";

export const sabotages = [
  // A marca.
  inMark("S1300", "o administrador liga a marca", "array['owner']", "array['owner', 'admin']"),
  inMark(
    "S1301",
    "a marca vai para quem não é professor ativo",
    "v_m.status <> 'active' or v_m.role <> 'instructor' or",
    "",
  ),
  inMark(
    "S1302",
    "ligar esta tira a outra marca",
    "array_append(m.permissions, 'payments.record')",
    "array['payments.record']",
  ),
  inMark(
    "S1303",
    "desligar esta tira a outra marca",
    "array_remove(m.permissions, 'payments.record')",
    "'{}'::text[]",
  ),
  inApprover(
    "S1304",
    "Aprova graduações apaga esta",
    "array_append(permissions, 'graduation.approve')",
    "array['graduation.approve']",
  ),
  inApprover(
    "S1305",
    "tirar Aprova graduações apaga esta",
    "array_remove(permissions, 'graduation.approve')",
    "'{}'",
  ),
  inMark("S1306", "a suspensa muda a marca", "private.require_role(", "private.require_read_role("),
  inGate("S1307", "todo professor pode", "p_role = 'instructor' and not", "false and not"),
  // Buscar.
  inStart("S1308", "o administrador busca para receber", TEAM, WITH_ADMIN),
  inFind(
    "S1309",
    "a busca não confere a marca",
    "perform private.require_payment_mark(p_academy_id,",
    "perform (",
  ),
  inFind("S1310", "duas letras bastam", "'[a-z].*[a-z].*[a-z]'", "'[a-z].*[a-z]'"),
  inFind(
    "S1311",
    "a busca larga devolve os dez primeiros",
    "if cardinality(v_ids) > 10 then",
    "if false then",
  ),
  inStart("S1312", "sem limite por hora", "if v_role = 'instructor' then", "if false then"),
  inStart(
    "S1313",
    "o limite vale para o financeiro",
    "if v_role = 'instructor' then",
    "if true then",
  ),
  inFind(
    "S1314",
    "acha aluno de outra academia",
    "where s.academy_id = p_academy_id and not private",
    "where not private",
  ),
  inFind(
    "S1315",
    "o aluno escolhido pode ser de outra academia",
    "s.id = p_student_id and s.academy_id = p_academy_id",
    "s.id = p_student_id",
  ),
  inFind(
    "S1316",
    "mostra o responsável mesmo quando achou pelo aluno",
    "and not private.name_has_words(s.full_name, v_words) then (",
    "then (",
  ),
  inFind("S1317", "mostra as pagas", "v.status in ('open', 'partial')", "v.status <> 'cancelled'"),
  inFind(
    "S1318",
    "mostra o valor cheio no lugar do que falta",
    "i.amount_cents - i.paid_cents",
    "i.base_amount_cents",
  ),
  inFind("S1319", "todas as mensalidades do aluno", "limit 12", "limit 100"),
  inFind("S1320", "a que vence hoje aparece vencida", "i.due_on < v_today", "i.due_on <= v_today"),
  inWords("S1321", "acha pelo meio da palavra", "' ' || w) = 0", "w) = 0"),
  // A senha da busca: sem ela, uma requisição que falha de propósito mostra sem contar.
  inFind("S1335", "a senha serve para outra pessoa", "and t.user_id = (select auth.uid())", ""),
  inFind(
    "S1336",
    "uma senha serve para qualquer busca",
    "and t.query_hash = private.invoice_search_hash(p_academy_id, p_search, p_student_id)",
    "",
  ),
  inFind("S1337", "vale a senha da mesma requisição", "and t.created_at < now()", ""),
  inFind("S1338", "a senha não vence", "interval '2 minutes'", "interval '2 days'"),
  inStart("S1339", "o limite não vai para o Histórico", "= 120 then", "= 121 then"),
  inStart("S1340", "o Histórico avisa antes do limite", "= 120 then", ">= 119 then"),
  inStart(
    "S1341",
    "a senha não confere a marca",
    "perform private.require_payment_mark(p_academy_id, v_role);",
    "",
  ),
  inStart(
    "S1342",
    "as senhas vencidas ficam guardadas",
    "delete from private.invoice_search_tickets t where t.user_id = v_uid",
    "delete from private.invoice_search_tickets t where false",
  ),
  // Registrar.
  inRecord(
    "S1322",
    "registrar não confere a marca",
    "perform private.require_payment_mark(v_inv.academy_id, v_role);",
    "",
  ),
  inRecord("S1323", "o administrador registra", TEAM, WITH_ADMIN),
  inRecord(
    "S1324",
    "o professor escolhe qualquer data",
    "raise exception 'payment_date_window';",
    "null;",
  ),
  inRecord(
    "S1325",
    "o limite de ontem vale para o financeiro",
    "if v_role = 'instructor' and p_paid_on <",
    "if p_paid_on <",
  ),
  inRecord(
    "S1326",
    "dá baixa na do próprio filho",
    "if v_role = 'instructor' and private.acts_on_own_student",
    "if false and private.acts_on_own_student",
  ),
  inRecord(
    "S1327",
    "o envio de outro devolve o pagamento dele",
    "or (v_role = 'instructor' and p.recorded_by <> (select auth.uid()))",
    "",
  ),
  inRecord(
    "S1351",
    "a marca tirada na fila ainda registra",
    `  v_role := private.require_role(v_inv.academy_id, ${TEAM}::public.academy_role[]);
  perform private.require_payment_mark(v_inv.academy_id, v_role);
  -- Reenvio`,
    "  -- Reenvio",
  ),
  // A própria ficha não troca de e-mail.
  [
    "S1343 o professor troca o e-mail da própria ficha de aluno",
    "drop trigger students_own_email on public.students;",
  ],
  [
    "S1344 o professor troca o e-mail da própria ficha de responsável",
    "drop trigger guardians_own_email on public.guardians;",
  ],
  inOwnEmail(
    "S1345",
    "ninguém troca o próprio, nem o dono",
    "is distinct from 'instructor'",
    "is null",
  ),
  inOwnEmail(
    "S1346",
    "o responsável com a conta ligada troca",
    "coalesce(old.profile_id = (select auth.uid()), false)",
    "false",
  ),
  inOwnEmail(
    "S1347",
    "o responsável só pelo e-mail troca",
    "coalesce(old.email = private.current_user_email(), false)",
    "false",
  ),
  inOwnEmail("S1348", "o professor não troca o e-mail de ninguém", "if v_own then", "if true then"),
  ["S1349 a conta troca de e-mail", "drop trigger on_auth_user_email_changed on auth.users;"],
  inAccountEmail(
    "S1350",
    "a conta ligada também fica presa",
    "and g.profile_id is distinct from old.id",
    "",
  ),
  // Quem registrou.
  inPeople(
    "S1352",
    "quem saiu fica sem nome",
    "where m.academy_id = p_academy_id",
    "where m.academy_id = p_academy_id and m.status <> 'removed'",
  ),
  inPeople(
    "S1353",
    "a equipe de todas as academias",
    "where m.academy_id = p_academy_id",
    "where true",
  ),
  inPeople(
    "S1354",
    "o professor vê a equipe de antes",
    "array['owner', 'admin', 'financial']",
    "array['owner', 'admin', 'financial', 'instructor']",
  ),
  inPeople("S1355", "dois nomes iguais sem nada que separe", "> 1", "> 100"),
  inPeople("S1356", "o e-mail de toda a equipe", "> 1", "> 0"),
  inPeople(
    "S1357",
    "o acento separa os nomes",
    "private.normalize_search(p.full_name)",
    "lower(p.full_name)",
  ),
  [
    "S1358 a troca de nome não vai para o Histórico",
    "drop trigger profiles_name_audit on public.profiles;",
  ],
  inName(
    "S1359",
    "apagar o nome apaga o rastro",
    "((select auth.uid()) is null and btrim(new.full_name) = '')",
    "btrim(new.full_name) = ''",
  ),
  inName(
    "S1360",
    "quem saiu troca de nome sem rastro",
    "where m.user_id = old.id",
    "where m.user_id = old.id and m.status = 'active'",
  ),
  inName(
    "S1361",
    "a exclusão dos dados deixa o nome no Histórico",
    "where l.entity = 'profiles' and l.entity_id = old.id::text",
    "where false",
  ),
  [
    "S1362 a exclusão da conta deixa o nome no Histórico",
    "drop trigger profiles_name_erased on public.profiles;",
  ],
  // O que recebeu e o recibo.
  inBalance(
    "S1363",
    "vê quanto falta do que outro registrou",
    "v_pay.recorded_by <> (select auth.uid()) or",
    "",
  ),
  inBalance("S1364", "vê quanto falta para sempre", "interval '1 hour'", "interval '10 years'"),
  inBalance(
    "S1365",
    "sem a marca, ainda vê quanto falta",
    "perform private.require_payment_mark(v_pay.academy_id,",
    "perform (",
  ),
  inDay("S1328", "vê o que os outros receberam", OTHER, "true"),
  inDay(
    "S1329",
    "o estornado entra no total",
    "filter (where p.reversed_at is null) over ()",
    "over ()",
  ),
  inDay("S1330", "vê qualquer dia", "p_on < v_today - 7", "p_on < v_today - 700"),
  inReceipt(
    "S1331",
    "dá o recibo de outro",
    "if v_pay.recorded_by <> (select auth.uid()) then",
    "if false then",
  ),
  inReceipt(
    "S1332",
    "o estornado tem recibo",
    "if v_pay.reversed_at is not null then",
    "if false then",
  ),
  inPhrase(
    "S1333",
    "o Histórico não diz qual marca",
    "return 'deu a marca Registra pagamentos';",
    "null;",
  ),
  [
    "S1334 com a marca, o professor lê os pagamentos direto",
    "alter policy payments_select on public.payments using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]) or private.has_permission(academy_id, 'payments.record'));",
  ],
];
