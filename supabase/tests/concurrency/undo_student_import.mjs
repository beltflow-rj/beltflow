/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 11b: desfazer uma importação enquanto alguém usa um dos alunos. O pgTAP roda numa sessão só e não
// enxerga duas conexões; este abre conexões de verdade contra o Supabase LOCAL, nunca um projeto remoto.
//   1. Uma presença ainda não confirmada no aluno A: desfazer não espera, deixa o A ("busy") e tira os outros.
//   2. Desfazer ainda não confirmado: a presença que chega no aluno B espera e é recusada, sem sobrar órfã.
// Os dados ficam gravados, numa academia só deste teste; o "npm run db:reset" limpa.
// Uso: node supabase/tests/concurrency/undo_student_import.mjs   (PGTAP_DB=bf_<cópia> usa uma cópia)
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

const DB = process.env.PGTAP_DB ?? "postgres";

function psql(sql) {
  const started = Date.now();
  return new Promise((resolve) => {
    const args = ["-U", "postgres", "-d", DB, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
    const child = spawn("docker", ["exec", "-i", "supabase_db_beltflow", "psql", ...args]);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) =>
      resolve({ code, out: out.trim(), err: err.trim(), ms: Date.now() - started }),
    );
    child.stdin.end(sql);
  });
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const suffix = randomUUID().slice(0, 8);
const [academy, owner, klass, session] = Array.from({ length: 4 }, () => randomUUID());
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });
const asOwner = `select set_config('request.jwt.claims', '${jwt}', true) is null;\nset local role authenticated;\n`;
const student = (name) =>
  `(select id from public.students where academy_id = '${academy}' and full_name = '${name}')`;
const attendance = (name) =>
  `insert into public.attendance (academy_id, session_id, student_id, status) values ('${academy}', '${session}', ${student(name)}, 'present');`;
const importRows = (names) =>
  JSON.stringify(names.map((full_name) => ({ full_name, birth_date: "1990-01-01" })));
const undo = `select string_agg(u.full_name || ' ' || u.outcome || coalesce(' ' || u.reason, ''), ', ' order by u.full_name)
from public.undo_student_import('${academy}', (select i.id from public.student_imports i where i.academy_id = '${academy}'
  order by i.created_at desc limit 1), true,
  array(select s.id from public.students s where s.academy_id = '${academy}')) u;`;

let failures = 0;
function check(ok, text, detail) {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok" : "FALHOU"} ${text}${ok ? "" : `\n   ${JSON.stringify(detail)}`}`);
}
async function must(sql) {
  const run = await psql(sql);
  if (run.code !== 0) throw new Error(run.err);
  return run.out;
}

await must(`begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'corrida.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Corrida (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Corrida ${suffix}', 'corrida-${suffix}');
insert into public.academy_memberships (academy_id, user_id, role) values ('${academy}', '${owner}', 'owner');
insert into public.classes (id, academy_id, name) values ('${klass}', '${academy}', 'Turma');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values ('${session}', '${academy}', '${klass}', private.today_in('${academy}'), now() - interval '1 hour', 60);
commit;`);
const importStudents = (names) =>
  must(`begin;\n${asOwner}
select count(*) from public.import_students('${academy}', '${importRows(names)}', 'v1', true);\ncommit;`);

// 1. A presença começou antes.
await importStudents(["Aluno A", "Aluno C"]);
const marking = psql(`begin;\n${attendance("Aluno A")}\nselect pg_sleep(3);\ncommit;`);
await wait(1000);
const undone = await psql(`begin;\n${asOwner}${undo}\ncommit;`);
check(
  undone.out.endsWith("Aluno A keep busy, Aluno C remove"),
  "quem está em uso fica, e o outro sai",
  undone,
);
check(undone.ms < 1500, "desfazer não espera a outra pessoa", undone.ms);
check((await marking).code === 0, "a presença é gravada");
const kept = await must(
  `select count(*) from public.attendance where academy_id = '${academy}' and student_id = ${student("Aluno A")};`,
);
check(kept === "1", "a presença continua ligada ao aluno", kept);

// 2. Desfazer começou antes.
await importStudents(["Aluno B"]);
const undoing = psql(`begin;\n${asOwner}${undo}\nselect pg_sleep(3);\ncommit;`);
await wait(1000);
const late = await psql(attendance("Aluno B"));
check(
  late.code !== 0 && /foreign key/.test(late.err),
  "a presença que chega depois é recusada",
  late,
);
check((await undoing).code === 0, "desfazer termina sem impasse", await undoing);
const left = await must(
  `select count(*) from public.students where academy_id = '${academy}' and full_name = 'Aluno B';`,
);
check(left === "0", "o aluno saiu", left);

process.exit(failures > 0 ? 1 : 0);
