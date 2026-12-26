// Confere supabase/production/06_subject_access.sql, a lista de quem pede para ver os próprios dados. Chamado por
// scripts/verify-production-sql.mjs, e só numa cópia descartável: o cenário fica gravado nela, e a exclusão a
// pedido roda até o fim, para comparar o que ela apaga com o que a lista mostra.
import { readFileSync } from "node:fs";
import path from "node:path";

import { psql } from "./local-db.mjs";

const read = (...parts) =>
  readFileSync(path.join(process.cwd(), "supabase", ...parts), "utf8").replaceAll("\r\n", "\n");
const file = read("production", "06_subject_access.sql");
const erasure = read("production", "03_erase_student.sql");

// O cenário é o do teste da exclusão: o menor com a marca "qzmarca" em todos os textos. Tabela ou coluna nova com
// dado do aluno já precisa ganhar a marca lá (57, partes L1 e L2), e então passa a ser cobrada desta lista também.
const privacyTest = read("tests", "database", "57_privacy.sql");
const SCENARIO_END = "-- Como estava antes.";
const MARK = /qzmarca/i;

export const ACADEMY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ACADEMY = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const OWNER = "11111111-1111-4111-8111-111111111111";
const MOTHER_ACCOUNT = "8a000000-0000-4000-8000-000000000001";
const FATHER_ACCOUNT = "55555555-5555-4555-8555-555555555555";
const CLASS = "c1000000-0000-4000-8000-000000000001";
const NOTES = [1, 2, 3, 4].map((n) => `6d000000-0000-4000-8000-00000000000${n}`);

/**
 * O nome do menor em todo texto da academia que a lista procura, o de hoje e o que a academia já corrigiu, e um
 * interessado com o telefone da mãe.
 */
const citing = (academy, where) => `
with class as (insert into public.classes (academy_id, name) values ('${academy}', 'Turma extra') returning id, academy_id)
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancelled_at, cancel_reason)
select c.academy_id, c.id, current_date - n, now() - n * interval '1 day', 60, 'cancelled', now(), 'Qzmarca Menor, aula ' || case n when 4 then 'antiga ' else '' end || '${where}'
from class c, generate_series(3, 4) n;
update public.class_sessions set status = 'open', cancelled_at = null, cancel_reason = null where cancel_reason = 'Qzmarca Menor, aula antiga ${where}';
insert into public.championships (academy_id, name, organizer, city, state, starts_on, ends_on, official_url, notes) values
  ('${academy}', 'Copa Interna', 'other', 'Cidade Teste', 'RJ', current_date, current_date, 'https://campeonatos.beltflow.test/x', 'Qzmarca Menor, copa antiga ${where}');
update public.championships set notes = 'Qzmarca Menor, copa ${where}' where notes = 'Qzmarca Menor, copa antiga ${where}';
insert into public.membership_plans (academy_id, name, amount_cents, description) values ('${academy}', 'Plano Extra', 100, 'Qzmarca Menor, plano antigo ${where}');
update public.membership_plans set description = 'Qzmarca Menor, plano ${where}' where description = 'Qzmarca Menor, plano antigo ${where}';
update public.membership_plans set amount_cents = 200 where description = 'Qzmarca Menor, plano ${where}';
insert into public.academy_sites (academy_id, headline, about, privacy_text_version) values ('${academy}', 'Jiu-Jitsu', 'Qzmarca Menor, site antigo ${where}', 'v1');
update public.academy_sites set about = 'Qzmarca Menor, site ${where}' where about = 'Qzmarca Menor, site antigo ${where}';
insert into public.no_class_periods (academy_id, starts_on, ends_on, audience, reason) values ('${academy}', current_date, current_date, 'all', 'Qzmarca Menor, dias sem aula ${where}'),
  ('${academy}', current_date, current_date, 'all', 'Qzmarca Menor, dias antigos ${where}');
delete from public.no_class_periods where reason like '%dias antigos%';
insert into public.support_messages (academy_id, kind, body) values ('${academy}', 'question', 'Qzmarca Menor, mensagem ${where}');
insert into public.leads (academy_id, full_name, phone, source, message)
values ('${academy}', 'Qzmarca Mae', '21911110002', 'walk_in', 'qzmarca pergunta o horário ${where}');`;

/**
 * O que falta no cenário do 57: a conta em uso e a que perdeu o acesso, o Mural, os outros textos, uma importação
 * desfeita, a mesma planilha mandada de novo e, na outra academia, o pai do menor como professor e como responsável.
 */
const extras = `
begin;
insert into auth.sessions (id, user_id, created_at, updated_at, user_agent, ip)
values (gen_random_uuid(), '${MOTHER_ACCOUNT}', now() - interval '2 days', now(), 'Navegador da Qzmarca', '203.0.113.7');
insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
values (gen_random_uuid(), '${MOTHER_ACCOUNT}', '${MOTHER_ACCOUNT}', '{"email": "qzmarca.mae@beltflow.test"}', 'email', now(), now(), now());
insert into auth.audit_log_entries (id, payload, created_at, ip_address)
select gen_random_uuid(), json_build_object('action', 'login', 'actor_id', '${MOTHER_ACCOUNT}', 'actor_name', 'Qzmarca Mae'),
       now() - n * interval '1 hour', '203.0.113.7' from generate_series(1, 3) n;
-- Um recado já corrigido, um que ainda cita o menor, um na outra academia, também corrigido, e um de quem só tem o nome
-- parecido. A nota do outro aluno também o cita.
insert into public.announcements (id, academy_id, title, body, audience, expires_on) values
  ('${NOTES[0]}', '${ACADEMY}', 'Parabéns', 'QZMARCA MENOR na faixa nova', 'all', current_date + 5),
  ('${NOTES[1]}', '${ACADEMY}', 'Campeonato', 'Torça pelo Qzmarca Menor', 'all', current_date + 5),
  ('${NOTES[2]}', '${OTHER_ACADEMY}', 'Outra academia', 'Bem-vindo, Qzmarca Menor', 'all', current_date + 5),
  ('${NOTES[3]}', '${ACADEMY}', 'Outro aluno', 'Bem-vindo, Aqzmarca Menorzinho', 'all', current_date + 5),
  (gen_random_uuid(), '${ACADEMY}', 'Parabéns', 'Irmão Fica levou o ouro', 'all', current_date + 5),
  (gen_random_uuid(), '${ACADEMY}', 'Parabéns', 'E o Irmão da Fica, a prata', 'all', current_date + 5),
  (gen_random_uuid(), '${ACADEMY}', 'Parabéns', 'Bom treino, Irmão D’Fica', 'all', current_date + 5),
  (gen_random_uuid(), '${ACADEMY}', 'Aviso', 'O Irmão Que não veio fica para a próxima', 'all', current_date + 5);
update public.announcements set body = 'Exame no sábado' where id = '${NOTES[0]}';
update public.announcements set title = 'Título novo' where id = '${NOTES[2]}';
insert into public.student_notes (academy_id, student_id, body)
select s.academy_id, s.id, 'Treina junto com Qzmarca Menor' from public.students s where s.full_name = 'Irmão Que Fica';
insert into public.attendance_mark_clock (academy_id, session_id, student_id, tab_id, seq)
select t.academy_id, t.session_id, t.student_id, gen_random_uuid(), 1
from public.attendance t join public.students s on s.id = t.student_id where s.full_name = 'Qzmarca Menor';
${citing(ACADEMY, "daqui")}
${citing(OTHER_ACADEMY, "da outra")}
insert into public.academy_memberships (academy_id, user_id, role) values ('${OTHER_ACADEMY}', '${FATHER_ACCOUNT}', 'instructor');
insert into public.instructors (academy_id, membership_id, full_name)
select m.academy_id, m.id, case m.academy_id when '${ACADEMY}' then 'Professor Pai' else 'Ficha da Outra' end
from public.academy_memberships m where m.user_id = '${FATHER_ACCOUNT}';
insert into public.guardians (academy_id, profile_id, full_name, phone)
values ('${OTHER_ACADEMY}', '${FATHER_ACCOUNT}', 'Professor Pai', '21922220002');
-- Convites já revogados: com um aberto, a exclusão do aluno deixaria a mãe, porque a conta dela ainda seria usada.
insert into public.academy_invitations (academy_id, email, role, token_hash, revoked_at)
select a.id, 'qzmarca.mae@beltflow.test', 'instructor', 'cenário ' || a.slug, now()
from public.academies a where a.slug in ('priv-a', 'priv-b');
-- Dois pedidos que só podem ser do adulto: um pelo telefone, escrito com o 55, e outro só pelo e-mail.
insert into public.leads (academy_id, full_name, phone, email, source, message) values
  ('${ACADEMY}', 'Outro Nome', '5521911110003', null, 'walk_in', 'pelo telefone com o 55'),
  ('${ACADEMY}', 'Outro Nome', '21900000009', 'qzadulto@beltflow.test', 'walk_in', 'pelo e-mail');
-- Um certificado com mais uma assinatura, e os dois jeitos de dar desconto.
insert into public.certificates (academy_id, graduation_id, settings_version, render_version, number, snapshot, issued_by, request_id, revoked_at, revocation_reason)
select c.academy_id, c.graduation_id, c.settings_version, 1, '2020-0001', jsonb_set(c.snapshot, '{extra_signatures}', '[{"name": "Mestre Convidado", "role": "Presidente"}]'), c.issued_by, gen_random_uuid(), now(), 'Modelo trocado'
from public.certificates c join public.graduations g on g.id = c.graduation_id join public.students s on s.id = g.student_id
where s.full_name = 'Qzmarca Menor' and c.revoked_at is null;
insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, ends_on, discount_kind, discount_value)
select s.academy_id, s.id, p.id, current_date - v.n, current_date - v.n + 5, v.kind::public.discount_kind, v.value
from public.students s, public.membership_plans p, (values (90, 'percent', 10), (60, 'fixed', 1500)) v (n, kind, value)
where s.full_name = 'Irmão Que Fica' and p.name = 'Plano Mensal';
-- O pai também mexe em outras coisas, nas duas academias.
insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, new_data)
select a.id, '${FATHER_ACCOUNT}', 'insert', 'classes', gen_random_uuid()::text, '{}'
from public.academies a where a.slug in ('priv-a', 'priv-b');
select tests.authenticate_as('${OWNER}');
select count(*) from public.revoke_portal_access('${ACADEMY}', 'student',
  (select s.id from public.students s where s.full_name = 'Qzadulto Silva'));
-- A planilha com a coluna errada: numa linha, o e-mail do pai; na outra, tudo menos o telefone, que é o da criança.
select count(*) from public.import_students('${ACADEMY}', '[{"full_name": "Qzsaiu Importado", "birth_date": "2016-02-01",
  "guardian_full_name": "Qzsaiu Pai", "guardian_email": "qzsaiu.pai@beltflow.test"},
  {"full_name": "Qzcoluna Errada", "birth_date": "1970-01-01", "phone": "21933330001"}]', 'v1', true);
reset role;
commit;
begin;
select tests.authenticate_as('${OWNER}');
select count(*) from public.undo_student_import('${ACADEMY}',
  (select i.id from public.student_imports i where i.academy_id = '${ACADEMY}'), true,
  array(select s.id from public.students s where s.full_name in ('Qzsaiu Importado', 'Qzcoluna Errada')));
-- A mesma criança volta, com o contato certo do pai, que também está na ficha dela e é o de quem já foi responsável.
-- Depois, só o pai troca de telefone.
select count(*) from public.import_students('${ACADEMY}', '[{"full_name": "Qzveio Importado", "birth_date": "2001-02-01"},
  {"full_name": "Qzsaiu Importado", "birth_date": "2016-02-01", "phone": "5521933330001", "guardian_full_name": "Qzsaiu Pai",
   "guardian_email": "qzsaiu.certo@beltflow.test", "guardian_phone": "21933330001"}]', 'v1', true);
select count(*) from public.students s cross join lateral public.create_and_link_guardian(s.id, 'Qzsaiu Madrasta', null, '21933330001', 'other', false)
where s.full_name = 'Qzsaiu Importado';
select count(*) from public.students s join public.guardians g on g.full_name = 'Qzsaiu Madrasta' cross join lateral public.unlink_guardian(s.id, g.id)
where s.full_name = 'Qzsaiu Importado';
reset role;
update public.guardians set phone = '21933330002' where full_name = 'Qzsaiu Pai';
-- O pai também treina aqui, com a mesma conta. O tio também, sem conta: só o telefone é o mesmo, numa das fichas com o
-- 55. E o sobrinho dele, menor de idade, tem o telefone do tio na ficha.
insert into public.students (academy_id, profile_id, full_name, birth_date, phone, status, registration_number, data_notice_version) values
  ('${ACADEMY}', '${FATHER_ACCOUNT}', 'Pai Que Treina', '1980-03-03', null, 'active', 900, 'v1'),
  ('${ACADEMY}', null, 'Tio Que Treina', '1979-09-09', '5521922220001', 'active', 901, 'v1'),
  ('${ACADEMY}', null, 'Sobrinho Menor', '2017-01-01', '21922220001', 'inactive', 902, 'v1');
commit;
-- O retrato de cada linha do banco, para saber o que a exclusão muda.
create schema probe;
create table probe.before (tbl text, rec jsonb);
create function probe.take() returns void language plpgsql as $$ declare t text; begin
  truncate probe.before;
  for t in select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'private', 'auth', 'storage') and c.relkind in ('r', 'p') loop
    execute format('insert into probe.before select %L, to_jsonb(x) from %s x', t, t);
  end loop;
end $$;
select probe.take();
create function probe.changed() returns setof probe.before language plpgsql as $$ declare t text; begin
  for t in select distinct b.tbl from probe.before b loop
    return query execute format('select b.* from probe.before b where b.tbl = %L
      and not exists (select 1 from %s x where to_jsonb(x) = b.rec)', t, t);
  end loop;
end $$;`;

/**
 * Cinco anos de treino, seis vezes por semana, com a chamada feita por alguém, e observações que estragariam a planilha
 * ou parariam a consulta.
 */
const fiveYears = `
begin;
select tests.authenticate_as('${OWNER}');
reset role;
with sessions as (
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
  select k.academy_id, k.id, d, (d + time '19:00') at time zone 'America/Sao_Paulo', 60, 'closed', now()
  from public.classes k, generate_series(current_date - 2190, current_date - 365, interval '1 day') d
  where k.id = '${CLASS}' and extract(isodow from d) < 7
  returning id, academy_id
)
insert into public.attendance (academy_id, session_id, student_id, status, recorded_by)
select x.academy_id, x.id, s.id, 'present', '${OWNER}' from sessions x, public.students s where s.full_name = 'Qzadulto Silva';
insert into public.student_notes (academy_id, student_id, body)
select s.academy_id, s.id, x.body from public.students s, (values (E'=1+1\\nsegunda linha'), ('2026-02-31'), ('2026-02-31T99:00')) x (body)
where s.full_name = 'Qzadulto Silva';
commit;`;

/** Os textos de uma linha do banco, com o nome do campo, também dentro de um jsonb, menos o que a lista não repete. */
function* texts(value, key = "") {
  if (key === "search_name" || key === "token_hash") return;
  if (typeof value === "string") yield { key, text: value };
  else if (value && typeof value === "object") {
    for (const [name, inner] of Object.entries(value)) yield* texts(inner, name);
  }
}

const short = (tbl) => tbl.replace(/^public\./, "");

/** O código com que a lista identifica esta linha do banco. */
const codeOf = (row) => String(row.id ?? row.guardian_id ?? row.user_id ?? "");

export function checkSubjectAccess(check, database) {
  const query = /^with request as [\s\S]*?^order by linha;$/m.exec(file)?.[0] ?? "";
  const [lookup] = /(?<=\/\*\n)[\s\S]*?(?=\*\/)/.exec(file) ?? [];
  /** Só o resultado das consultas, sem o aviso de cada comando (INSERT, ROLLBACK). */
  const run = (sql) => psql(null, { input: `\\set QUIET on\n${sql}\n`, database }).trim();
  const fill = (sql, academy, person) =>
    sql
      .replaceAll("TROQUE-PELO-ENDERECO-DA-ACADEMIA", academy)
      .replaceAll("TROQUE-PELO-ID-DA-PESSOA", person);
  /** A lista de cada pessoa, uma por linha da saída: o JSON não tem quebra de linha. */
  const lists = (people) =>
    run(
      people
        .map(([academy, person]) => {
          const sql = fill(query, academy, person).replace(/;$/, "");
          return `select jsonb_agg(t order by t.linha) from (\n${sql}\n) t;`;
        })
        .join("\n"),
    )
      .split("\n")
      .map((line) => JSON.parse(line));
  const list = (academy, person) => lists([[academy, person]])[0];
  const everything = (rows) => rows.map((row) => Object.values(row).join(" ")).join("\n");

  // A forma do arquivo.
  const code = file
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--.*$/gm, "")
    .replace(/'(?:''|[^'])*'/g, "''");
  check(
    code.trim().startsWith("with ") &&
      code.split(";").length === 2 &&
      !/\b(insert|update|delete|merge|drop|alter|create|truncate|call|do|set)\b/i.test(code),
    "o arquivo de ver os dados é uma consulta só, e só lê",
  );
  // O painel corta em 100 linhas a consulta que não tem comentário nenhum, só com um aviso ao lado da contagem.
  check(
    query.includes("--"),
    "o painel não corta a lista em 100 linhas: a consulta tem comentário",
  );
  check(
    /^\d+\|01\. Leia antes\|\|\|Nenhuma academia com este endereço/.test(run(file)),
    "com as marcas por trocar, o arquivo diz que não achou e não lista ninguém",
  );

  // O cenário, gravado na cópia.
  const [scenario, rest] = privacyTest.split(SCENARIO_END);
  if (!rest) throw new Error(`O 57_privacy.sql não tem mais a linha "${SCENARIO_END}".`);
  run(`${scenario}\ncommit;\n${extras}`);
  const people = JSON.parse(
    run(`select jsonb_object_agg(x.name, x.id) from (
      select full_name as name, id from public.students where academy_id = '${ACADEMY}'
      union all select full_name, id from public.guardians where academy_id = '${ACADEMY}') x;`),
  );
  const kid = people["Qzmarca Menor"];
  const uncle = people["Tio de Dois"];
  const [
    rows,
    forMother,
    forUncle,
    adult,
    brother,
    imported,
    removed,
    back,
    father,
    trainer,
    nephew,
  ] = lists(
    [
      ...["0001", people["Qzmarca Mae"], uncle, people["Qzadulto Silva"]],
      ...[people["Irmão Que Fica"], people["Qzveio Importado"], "5", people["Qzsaiu Importado"]],
      ...["900", "901", "902"],
    ].map((person) => ["priv-a", person]),
  );
  /** As linhas "Leia antes". */
  const intro = (answer) =>
    answer.filter((row) => row.assunto === "01. Leia antes").map((row) => row.o_que_esta_guardado);
  const toRead = (answer) => answer.filter((row) => row.confira_antes_de_entregar);

  check(
    rows[0].o_que_esta_guardado.startsWith("Dados de Qzmarca Menor, matrícula 1, Academia Priv") &&
      rows[1].o_que_esta_guardado.startsWith(`Esta lista tem ${rows.length} linhas`) &&
      rows.at(-1).linha === rows.length &&
      rows[2].o_que_esta_guardado.startsWith("É menor de idade") &&
      adult[2].o_que_esta_guardado.startsWith("É maior de idade") &&
      [rows, adult, imported].every((answer) =>
        intro(answer)
          .at(-1)
          .startsWith(`Linhas para ler antes de entregar: ${toRead(answer).length}. `),
      ),
    "as primeiras linhas dizem de quem é a lista, quantas linhas ela tem, quem pode pedir e quantas é preciso ler",
  );
  check(
    [kid, kid.toUpperCase(), "1", "#0001"].every(
      (id) => list(ACADEMY, id).length === rows.length,
    ) &&
      list("priv-b", kid).length === 1 &&
      list("priv-a", "9999").length === 1,
    "acha pelo id ou pela matrícula, e não acha o aluno de uma academia na outra",
  );

  // Nada é gravado: numa transação só de leitura o banco recusaria, e numa comum ele nem dá um número de gravação a ela.
  const filled = fill(file, "priv-a", kid);
  let onlyReads = true;
  try {
    run(`begin transaction read only;\n${filled}\nrollback;`);
    onlyReads = run(
      `begin;\n${filled}\nselect 'gravou: ' || (pg_current_xact_id_if_assigned() is not null);\nrollback;`,
    )
      .split("\n")
      .includes("gravou: false");
  } catch {
    onlyReads = false;
  }
  check(onlyReads, "a lista não grava nada no banco");

  // O que a exclusão apaga ou limpa está na lista, linha por linha: roda os passos 2, 5 e 7 do 03 e o que é no painel.
  const steps = [...erasure.matchAll(/\/\*\n([\s\S]*?)\*\//g)].map((match) => match[1]);
  const boardErase = steps.find((step) => step.includes("TROQUE-PELO-ID-DO-RECADO"));
  const erase = [
    steps[0],
    `delete from auth.users where id = '${MOTHER_ACCOUNT}';`,
    steps[5],
    ...NOTES.slice(0, 2).map((id) => boardErase.replaceAll("TROQUE-PELO-ID-DO-RECADO", id)),
  ]
    .join("\n")
    .replaceAll("TROQUE-PELO-ID-DO-ALUNO", kid)
    .replaceAll("TROQUE-PELO-ID-DA-CONTA", MOTHER_ACCOUNT)
    .replaceAll("TROQUE-PELO-NOME", "qzmarca menor");
  const before = JSON.parse(run("select jsonb_agg(b) from probe.before b;"));
  const erased = JSON.parse(
    run(`begin;\n${erase}\nselect jsonb_agg(c) from probe.changed() c;\nrollback;`)
      .split("\n")
      .at(-1),
  );
  // A conta da mãe só sai na lista dela.
  const answerFor = (tbl) =>
    /^auth\.|\.(profiles|push_devices|notice_preferences|student_message_recipients)$/.test(tbl)
      ? forMother
      : rows;
  const missing = erased.filter(({ tbl, rec }) => {
    // As cópias de um recado saem pelo texto, sem repetir o que é igual: a conferência dos textos, adiante, cobra.
    if (rec.entity === "announcements") return false;
    // O registro de acessos sai somado, com o código da conta.
    const id = tbl === "auth.audit_log_entries" ? rec.payload.actor_id : codeOf(rec);
    // O aviso que não fala de aluno nenhum (o do Mural) é da conta de quem recebeu.
    const answer = tbl === "public.notices" && !rec.student_id ? forMother : answerFor(tbl);
    return !answer.some((row) => row.onde_fica === short(tbl) && row.codigo === id);
  });
  const tables = [...new Set(erased.map(({ tbl }) => short(tbl)))];
  for (const { tbl, rec } of missing.slice(0, 10))
    console.error(`       falta ${tbl} ${codeOf(rec)}`);
  check(
    missing.length === 0 &&
      tables.length >= 24 &&
      // A mãe sai junto com o aluno: sem isso, o Histórico dela não estaria sendo conferido.
      erased.some(({ rec }) => rec.entity === "guardians"),
    `tudo o que a exclusão apaga ou limpa está na lista: ${erased.length} linhas de ${tables.length} tabelas`,
  );

  // As tabelas que apontam para o aluno e a exclusão não muda (presença, turma, faixa atual) também.
  const linked = run(`select distinct c.table_name from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name in ('student_id', 'guardian_id', 'lead_id',
      'invoice_id', 'graduation_id', 'entry_id', 'alert_id', 'converted_student_id', 'subscription_id', 'profile_id')
      and c.table_name not like 'platform\\_%' order by 1;`).split("\n");
  const unlisted = linked.filter((name) => !rows.some((row) => row.onde_fica === name));
  for (const name of unlisted) console.error(`       falta a tabela ${name}`);
  check(
    unlisted.length === 0 && linked.length >= 22,
    `as ${linked.length} tabelas que apontam para o aluno aparecem`,
  );

  // Todo texto do menor e da mãe aparece como está no banco, na linha do registro dele. O Histórico mostra só o que
  // mudou em cada vez, e por isso o texto dele vale em qualquer linha.
  const all = everything(rows);
  const about = (text) => rows.filter((row) => row.o_que_esta_guardado.includes(text));
  const like = (text) => rows.filter((row) => text.test(row.o_que_esta_guardado));
  const own = ({ rec }) =>
    rec.academy_id !== OTHER_ACADEMY &&
    (!rec.student_id || rec.student_id === kid) &&
    ![rec.id, rec.entity_id].includes(NOTES[3]);
  const marked = before.filter(own).flatMap(({ tbl, rec }) => {
    const answer = answerFor(tbl);
    const lines = answer.filter(
      (row) => row.onde_fica === short(tbl) && row.codigo === codeOf(rec),
    );
    const place = lines.length > 0 && tbl !== "public.audit_logs" ? lines : answer;
    return [...texts(rec)]
      .filter(({ text }) => MARK.test(text))
      .map(({ key, text }) => ({
        tbl,
        key,
        text,
        lines: place.filter((row) => everything([row]).includes(text)),
      }));
  });
  const lost = marked.filter(({ lines }) => lines.length === 0);
  for (const { tbl, text } of lost.slice(0, 10)) console.error(`       falta em ${tbl}: ${text}`);
  const values = ["07/03/2015", "21911110001", "21911110002", "R$ 200,00"];
  check(
    lost.length === 0 &&
      marked.length >= 100 &&
      [...values, "Situação: antes Ativo, depois Afastado"].every((text) => all.includes(text)),
    `os ${marked.length} textos que citam o menor ou a mãe aparecem inteiros, e as datas, os valores e o antes e depois também`,
  );
  // Todo texto digitado sai com o aviso, em cada linha onde aparece. Só o nome, o contato e o caminho da foto não são.
  const typed = marked.filter(
    ({ tbl, key }) =>
      tbl.startsWith("public.") && !/^(full_name|student_name|email|photo_path)$/.test(key),
  );
  const fields = new Set(typed.map(({ tbl, key }) => `${short(tbl)}.${key}`));
  const unwarned = typed.filter(({ lines }) =>
    lines.some((row) => !/Texto livre|O nome aparece/.test(row.confira_antes_de_entregar)),
  );
  for (const { tbl, key, text } of unwarned.slice(0, 10))
    console.error(`       sem aviso em ${tbl}.${key}: ${text}`);
  check(
    unwarned.length === 0 &&
      fields.size >= 30 &&
      fields.has("competition_entries.weight_division") &&
      // Data, valor e opção fixa não são texto livre, nem num aviso.
      like(/^Aviso: (Mensalidade vencida|Certificado pendente|Interessado .*); Situação: /).filter(
        (row) => row.confira_antes_de_entregar === "",
      ).length === 3 &&
      toRead(imported).length === 0,
    `os ${fields.size} campos de texto livre do cenário saem com o aviso, e quem não tem nenhum não tem nada para ler`,
  );
  check(
    all.includes("Texto antigo de um recado do Mural: Parabéns | QZMARCA MENOR na faixa nova") &&
      all.includes("Recado do Mural: Campeonato | Torça pelo Qzmarca Menor") &&
      !/Menorzinho|Outra academia/.test(all),
    "o nome num recado do Mural aparece, com ou sem maiúsculas, mesmo já corrigido, e o nome só parecido, não",
  );
  check(
    ["aula", "copa", "plano", "site", "mensagem", "o horário", "dias sem aula"].every((place) =>
      all.includes(`${place} daqui`),
    ) &&
      // O que a academia já corrigiu só está no Histórico.
      ["aula antiga", "copa antiga", "plano antigo", "site antigo", "dias antigos"].every(
        (place) => like(new RegExp(`^Texto antigo d.*Qzmarca Menor, ${place} daqui$`)).length === 1,
      ) &&
      like(/^Texto antigo /).length === 6 &&
      rows
        .filter((row) => row.assunto.startsWith("17."))
        .every((row) => /O nome aparece neste texto/.test(row.confira_antes_de_entregar)) &&
      !/da outra|Ficha da Outra/i.test(all) &&
      [
        /^Convite para a equipe\. /,
        /^Também é da equipe da academia\. Papel: Professor;/,
        /^Ficha de professor\. Nome: Professor Pai;/,
        /^O que mais esta conta fez na academia .*Quantas vezes: 1$/,
      ].every((text) => like(text).length === 1),
    "o nome nos outros textos da academia também aparece, e o que a pessoa é ou fez, só nesta academia",
  );
  // No lugar do código de outra tabela sai o nome dela: sem o nome, o campo sumiria sem aviso.
  check(
    [
      /^Turma: Turma A;/,
      /^Aula: Turma A, /,
      /^Faixa: Cinza e branca; Grau: 0; Tipo: Graduação;/,
      /^Ligação a um plano\. Plano: Plano Mensal;/,
      /^Inscrição\. Campeonato: Copa Sintética, /,
      /^Resultado\. Inscrição: Copa Sintética, /,
      /^Pagamento\. Mensalidade: \d\d\/\d{4};/,
      /^Graduação: \d\d\/\d\d\/\d{4}; Versão do modelo:/,
      /^Aviso: Sem treinar; O que aconteceu: /,
    ].every((text) => like(text).length > 0) &&
      rows.some((row) => row.confira_antes_de_entregar === "Responsável: Avó Desvinculada"),
    "no lugar dos códigos saem os nomes: turma, aula, faixa, plano, campeonato, mensalidade, aviso e responsável",
  );
  // O desconto em porcentagem não é dinheiro, e a hora é a da academia: no cenário, toda aula é ao meio-dia.
  check(
    /Valor do desconto: 10%(;|$)/m.test(everything(brother)) &&
      everything(brother).includes("Valor do desconto: R$ 15,00") &&
      rows
        .filter((row) => row.onde_fica === "attendance")
        .every(
          (row) =>
            / 12:00$/.test(row.quando) &&
            /^Aula: Turma A, \S+ 12:00;/.test(row.o_que_esta_guardado),
        ) &&
      like(/^Aviso: Sem treinar; Situação: .*; Fechado em: \S+ 12:00;/).length === 1,
    "o desconto sai em porcentagem ou em reais, e as horas, no fuso da academia",
  );
  // Só o primeiro e o último nome também contam, e a lista não promete que não há mais nada.
  const about17 = (answer) => answer.filter((row) => row.assunto.startsWith("17."));
  check(
    about17(brother).length === 3 &&
      ["Irmão Fica levou o ouro", "Irmão da Fica, a prata", "Irmão D’Fica"].every((text) =>
        about17(brother).some((row) => row.o_que_esta_guardado.endsWith(text)),
      ) &&
      about17(brother).every((row) =>
        row.confira_antes_de_entregar.startsWith(
          "O nome aparece neste texto, só o primeiro e o último: confira",
        ),
      ) &&
      about17(adult)[0].o_que_esta_guardado.startsWith("Nada achado com o nome inteiro"),
    "o nome escrito só com o primeiro e o último é achado, e a parte vazia não diz que nada existe",
  );
  const origin = (row) => row.o_que_esta_guardado.startsWith("O cadastro veio de uma planilha");
  check(
    imported.filter(origin).length === 1 && !rows.some(origin),
    "quem veio de uma planilha tem a origem do cadastro na lista",
  );
  check(
    adult.some(
      (row) =>
        row.onde_fica === "auth.users" &&
        row.confira_antes_de_entregar.startsWith("Conta que aceitou um convite e não está mais"),
    ),
    "a conta de quem perdeu o acesso ao portal também aparece, marcada para conferir",
  );

  // A mesma pessoa em outra ficha: "Leia antes" diz com que número rodar de novo. O sobrinho, menor de idade, com o
  // telefone do tio, não é o tio.
  const goneCode = removed.find((row) => row.onde_fica === "guardians")?.codigo ?? "";
  const TWIN =
    /: (?:matrícula|responsável, código) ([\w-]+)( \(saiu ao desfazer uma importação\))?\. (Se o responsável também pediu os dados dele, r|R)ode de novo com ela( e confira se é a mesma pessoa)?\.$/;
  const others = (answer) =>
    intro(answer)
      .filter((text) => text.startsWith("Há outra ficha "))
      .map((text) => {
        const [, id, gone, who, doubt] = TWIN.exec(text) ?? [];
        return `${who?.length > 1 ? "do responsável " : ""}${id}${gone ? " saiu" : ""}${doubt ? " confira" : ""}`;
      })
      .join(", ");
  check(
    others(back) === `6 saiu confira, 5 saiu, do responsável ${goneCode} saiu confira` &&
      others(removed) === `8, do responsável ${people["Qzsaiu Pai"]} confira`,
    "quem foi importado, desfeito e importado de novo é avisado da outra ficha, com a matrícula dela",
  );
  check(
    others(father) === people["Professor Pai"] &&
      others(rows) === "do responsável 901 confira, do responsável 900" &&
      others(trainer) === `${uncle} confira` &&
      others(forUncle) === "901 confira" &&
      others(nephew) === "",
    "quem é aluno e responsável é avisado da outra ficha, pela conta ou só pelo telefone, com ou sem o 55",
  );

  // O nome da equipe tem coluna própria; o que é de outra pessoa está na de conferir, e nunca misturado com o dado.
  const cell = (find) => rows.find(find) ?? {};
  const staff = /priv\.dono\.a@|Mestre A/;
  check(
    !rows.some((row) => staff.test(row.o_que_esta_guardado + row.confira_antes_de_entregar)) &&
      cell((r) => r.onde_fica === "student_notes").quem_registrou ===
        "Escrita por: priv.dono.a@beltflow.test" &&
      cell((r) => r.onde_fica === "graduations").quem_registrou.includes(
        "Nome de quem aprovou: Mestre A",
      ) &&
      about("Cadastrou um aluno.")[0]?.quem_registrou === "Feito por: priv.dono.a@beltflow.test",
    "o nome de quem escreveu, registrou ou aprovou sai só na coluna quem_registrou",
  );
  const OF_OTHERS =
    /^(Dado deste responsável|Texto livre|Anotação interna|O nome aparece|Nome: |Responsável: |Outras assinaturas: |Mesmo telefone)/;
  check(
    toRead(rows).every((row) => OF_OTHERS.test(row.confira_antes_de_entregar)),
    "a coluna de conferir só fala de dado de outra pessoa e de texto livre",
  );
  check(
    about("Número: 2020-0001;")[0]?.confira_antes_de_entregar.startsWith(
      "Outras assinaturas: Mestre Convidado",
    ) && !all.includes("Presidente"),
    "as outras assinaturas do certificado saem marcadas",
  );
  // O telefone do pai na ficha da criança: sem o aviso, ele iria para a mãe.
  const phone = (answer, text) => answer.filter((row) => row.o_que_esta_guardado.includes(text));
  check(
    phone(back, "Telefone: 5521933330001").length === 2 &&
      phone(back, "Telefone: 5521933330001").every(
        (row) =>
          row.confira_antes_de_entregar ===
          "É também o contato de Qzsaiu Madrasta e Qzsaiu Pai: confira",
      ) &&
      about("Telefone: 21911110001").every((row) => row.confira_antes_de_entregar === ""),
    "o contato do aluno que é também o de um responsável sai marcado, na ficha e no Histórico",
  );
  // As entradas, o aparelho e o IP são da pessoa, e não da academia: só na lista dela.
  check(
    rows
      .filter((row) => /^auth\.|^profiles$/.test(row.onde_fica))
      .every((row) => row.o_que_esta_guardado.startsWith("Tem conta de acesso. ")) &&
      !/203\.0\.113\.7|Navegador da Qzmarca/.test(all) &&
      like(/^Tem conta de acesso\. .* só saem na lista do próprio responsável/).length === 2 &&
      [
        "auth.sessions",
        "auth.audit_log_entries",
        "auth.users",
        "auth.identities",
        "profiles",
      ].every((name) => forMother.some((row) => row.onde_fica === name)) &&
      ["203.0.113.7", "Navegador da Qzmarca"].every((text) => everything(forMother).includes(text)),
    "as entradas, o aparelho e o IP do responsável só saem na lista dele",
  );
  check(
    rows
      .filter((row) => row.de_quem.startsWith("Responsável: "))
      .every((row) =>
        row.confira_antes_de_entregar.startsWith("Dado deste responsável: entregue só a ele"),
      ) &&
      new Set(rows.map((row) => row.de_quem)).size === 5 &&
      rows.filter((row) => row.onde_fica === "student_guardians").length === 3 &&
      about("Já foi responsável")[0]?.confira_antes_de_entregar === "Nome: Avó Desvinculada",
    "cada responsável sai separado e marcado, e de quem já foi responsável sai só o nome",
  );
  check(
    [
      about("qzmarca pergunta o horário"),
      phone(adult, "Mensagem: pelo telefone com o 55;"),
      phone(adult, "Mensagem: pelo e-mail;"),
    ].every(
      (lines) =>
        lines.length === 1 &&
        lines[0].confira_antes_de_entregar.includes("Mesmo telefone ou e-mail"),
    ),
    "o interessado com o mesmo telefone, com ou sem o 55, ou só com o mesmo e-mail aparece, marcado para conferir",
  );

  // O responsável por si mesmo: só ele, e cada filho só pelo nome, marcado.
  check(
    !/Qzmarca Menor|Professor Pai|Tio de Dois|07\/03\/2015/.test(
      everything(forMother.filter((row) => !row.confira_antes_de_entregar)),
    ) &&
      ["qzmarca.mae@beltflow.test", "21911110002", "v-portal", "Navegador da Qzmarca"].every(
        (text) => everything(forMother).includes(text),
      ) &&
      forUncle
        .filter((row) => row.onde_fica === "student_guardians")
        .map((row) => row.confira_antes_de_entregar)
        .join() === "Aluno: Irmão Que Fica,Aluno: Qzmarca Menor",
    "o pedido do responsável por si mesmo traz os dados dele, e do aluno só o nome",
  );
  // O responsável que saiu numa importação desfeita: o código está na lista do filho e na busca pelo nome.
  const found = (name) =>
    run(fill(lookup, "priv-a", "").replaceAll("TROQUE-PELO-NOME", name)).split("\n");
  check(
    found("avo desvinculada")[0].startsWith(`${people["Avó Desvinculada"]}|Avó Desvinculada|`) &&
      found("qzsaiu pai").some(
        (line) => line === `${goneCode}|Qzsaiu Pai|qzsaiu.pai@beltflow.test||saiu`,
      ),
    "o código do responsável sem aluno se acha pelo nome, também o de quem saiu",
  );
  const gone = "A ficha não existe mais: saiu quando a academia desfez uma importação";
  const forGone = list("priv-a", goneCode);
  check(
    removed[0].o_que_esta_guardado.startsWith("Dados de Qzsaiu Importado, matrícula 5") &&
      forGone[0].o_que_esta_guardado.startsWith("Dados de Qzsaiu Pai, responsável") &&
      [removed, forGone].every((answer) => intro(answer).some((text) => text.startsWith(gone))) &&
      ["01/02/2016", "qzsaiu.pai@beltflow.test", "Apagou a ficha do aluno"].every((text) =>
        everything(removed).includes(text),
      ) &&
      everything(forGone).includes(
        "Apagou um responsável. Nome: Qzsaiu Pai; E-mail: qzsaiu.pai@beltflow.test",
      ),
    "quem saiu ao desfazer uma importação, aluno ou responsável, também tem resposta, pela cópia do Histórico",
  );

  // As outras pessoas das academias que têm responsáveis, uma por uma. Na lista do aluno só cabem ele e os responsáveis
  // dele; na do responsável, ele e os alunos dele. Nem o irmão nem o outro responsável, nem outra academia. Um texto
  // livre pode citar alguém, e por isso sai marcado.
  const everyone = JSON.parse(
    run(`with bond as (
        select distinct coalesce(l.new_data, l.old_data) ->> 'student_id' as student,
               coalesce(l.new_data, l.old_data) ->> 'guardian_id' as guardian
        from public.audit_logs l where l.entity = 'student_guardians')
      select jsonb_agg(x) from (
        select s.academy_id, s.id, s.full_name as name, s.email, s.phone, s.profile_id as account,
               array(select b.guardian from bond b where b.student = s.id::text) as related from public.students s
        union all
        select g.academy_id, g.id, g.full_name, g.email, g.phone, g.profile_id,
               array(select b.student from bond b where b.guardian = g.id::text) from public.guardians g) x;`),
  );
  const academies = JSON.parse(
    run("select jsonb_object_agg(a.id, a.name) from public.academies a;"),
  );
  const records = new Map(
    before.filter(({ rec }) => rec.id).map(({ tbl, rec }) => [`${short(tbl)} ${rec.id}`, rec]),
  );
  const withGuardians = new Set(
    everyone.filter((o) => o.related.length > 0).map((o) => o.academy_id),
  );
  const asked = everyone.filter((me) => withGuardians.has(me.academy_id));
  const answers = lists(asked.map((me) => [me.academy_id, me.id]));
  const leaks = answers.flatMap((answer, i) => {
    const me = asked[i];
    const mine = everyone.filter((o) => o.id === me.id || me.related.includes(o.id));
    const [ids, names, accounts] = ["id", "name", "account"].map((key) => mine.map((o) => o[key]));
    const text = everything(
      answer.filter((row) => !/Texto livre|O nome aparece/.test(row.confira_antes_de_entregar)),
    );
    const secrets = everyone
      .filter(
        (o) =>
          !ids.includes(o.id) &&
          !names.includes(o.name) &&
          !(o.account && accounts.includes(o.account)),
      )
      .flatMap((o) => [o.name, o.email, o.academy_id !== me.academy_id && o.phone])
      .concat(Object.keys(academies).map((id) => id !== me.academy_id && academies[id]))
      .filter((secret) => secret && text.includes(secret));
    // Pelo código de cada linha: o registro é desta academia e, se for de um aluno, é de quem pediu.
    const strangers = answer.filter((row) => {
      const rec = records.get(`${row.onde_fica} ${row.codigo}`) ?? {};
      const student = rec.student_id ?? (rec.new_data ?? rec.old_data)?.student_id;
      return (
        (rec.academy_id && rec.academy_id !== me.academy_id) || (student && !ids.includes(student))
      );
    });
    return [...secrets, ...strangers.map((row) => `${row.onde_fica} ${row.codigo}`)].map(
      (what) => `${me.name}: ${what}`,
    );
  });
  for (const leak of leaks.slice(0, 10)) console.error(`       na lista de ${leak}`);
  check(
    leaks.length === 0 && answers.length >= 60 && answers.every((answer) => answer.length > 10),
    `nas listas de ${answers.length} pessoas, nenhuma mostra outro aluno, outro responsável nem outra academia`,
  );
  const hashes = before.map(({ rec }) => rec.token_hash).filter(Boolean);
  const everyAnswer = everything(answers.flat());
  check(
    hashes.length >= 4 && !hashes.some((hash) => everyAnswer.includes(hash)),
    "o código dos convites não está em nenhuma lista",
  );

  // Cabe no painel, que corta a consulta em 60 segundos, e na planilha, que aceita 32.767 letras por célula e leria
  // como fórmula o que começa com um sinal. O painel escreve "null" onde o banco devolve nulo.
  run(fiveYears);
  const started = Date.now();
  const long = list("priv-a", people["Qzadulto Silva"]);
  const seconds = (Date.now() - started) / 1000;
  const megabytes = Buffer.byteLength(JSON.stringify(long)) / 1024 / 1024;
  const fits = (cell) =>
    typeof cell === "number" ||
    (typeof cell === "string" && cell.length < 32_767 && !/[\r\n]|^[=+\-@]/.test(cell));
  check(
    ["=1+1 / segunda linha", "2026-02-31", "2026-02-31T99:00"].every((note) =>
      long.some((row) => row.o_que_esta_guardado === `Observação: ${note}`),
    ) &&
      long.length > 3000 &&
      toRead(long).length < 30 &&
      seconds < 20 &&
      megabytes < 5 &&
      [...long, ...rows, ...forMother].flatMap(Object.values).every(fits),
    `cinco anos de treino cabem no painel e na planilha: ${long.length} linhas, ${toRead(long).length} para ler, ${megabytes.toFixed(1)} MB, ${seconds.toFixed(1)} s`,
  );

  // Depois da exclusão, a mesma lista não traz mais a pessoa: só o caminho da foto, que sai no painel.
  run(erase);
  const after = list("priv-a", kid).filter((row) => row.onde_fica !== "storage.objects");
  check(
    after[0].o_que_esta_guardado.startsWith("Dados de Aluno removido a pedido") &&
      !MARK.test(everything(after)),
    "depois da exclusão, a lista não traz mais nenhum texto da pessoa",
  );
}
