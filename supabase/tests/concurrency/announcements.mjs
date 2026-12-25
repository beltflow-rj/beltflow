/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 14, o Mural (migration 20270101001900): duas pessoas mexendo AO MESMO TEMPO. O pgTAP
// (68_announcements.sql) roda numa sessão só; este script usa conexões de verdade (um psql por transação)
// contra o Supabase LOCAL da BeltFlow (contêiner supabase_db_beltflow), nunca um projeto remoto.
//
//   A. com 19 recados valendo, duas publicações juntas: uma entra e a outra recebe o limite de 20.
//   B. duas edições da mesma versão: a segunda recebe announcement_changed, e a primeira fica.
//   C. uma tira do mural enquanto a outra edita: a edição não traz o recado de volta.
//
// Os dados ficam gravados no banco, numa academia só deste teste; o "npm run db:reset" limpa.
// Uso: node supabase/tests/concurrency/announcements.mjs (DB=<banco> roda num clone).
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const HOLD_SECONDS = 2;
const STAGGER_MS = 700;
const CONTAINER = "supabase_db_beltflow";
const PSQL = [
  ...["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", process.env.DB ?? "postgres"],
  ...["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
];

function psqlSync(sql) {
  const run = spawnSync("docker", PSQL, { input: sql, encoding: "utf8" });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`psql falhou:\n${run.stderr}`);
  return run.stdout.trim();
}

function psqlAsync(sql) {
  return new Promise((resolve) => {
    const child = spawn("docker", PSQL);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", () => resolve(`${out.trim()} ${err.split(/\r?\n/)[0]}`.trim()));
    child.stdin.end(sql);
  });
}

/** A primeira transação segura a trava por HOLD_SECONDS; a segunda chega no meio. */
async function together(first, second) {
  const wrap = (sql, tail = "") =>
    `begin;\nselect set_config('request.jwt.claims', '${jwt}', true) \\g /dev/null\nset local role authenticated;\n${sql}${tail}commit;\n`;
  return Promise.all([
    psqlAsync(wrap(first, `select pg_sleep(${HOLD_SECONDS}) \\g /dev/null\n`)),
    new Promise((resolve) => setTimeout(resolve, STAGGER_MS)).then(() => psqlAsync(wrap(second))),
  ]);
}

const suffix = randomUUID().slice(0, 8);
const academy = randomUUID();
const owner = randomUUID();
const edited = randomUUID();
const withdrawn = randomUUID();
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });

psqlSync(`
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'conc.mural.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Mural (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Mural ${suffix}', 'conc-mural-${suffix}');
insert into public.academy_memberships (academy_id, user_id, role) values ('${academy}', '${owner}', 'owner');
insert into public.announcements (id, academy_id, title, body, audience, expires_on)
select case n when 1 then '${edited}'::uuid when 2 then '${withdrawn}'::uuid else gen_random_uuid() end,
       '${academy}', 'Recado ' || n, 'x', 'all', private.today_in('${academy}') from generate_series(1, 19) n;
commit;`);
const today = psqlSync(`select private.today_in('${academy}')`);
const seen = psqlSync(`select updated_at from public.announcements where id = '${edited}'`);
const save = (id, title, version = seen) =>
  `select 'gravou ' || (public.save_announcement('${academy}', ${id ? `'${id}'` : "null"}, '${title}', 'x', null, '${today}', '${version}') is not null);\n`;
const titleOf = (id) => psqlSync(`select title from public.announcements where id = '${id}'`);

let problems = 0;
function check(label, ok, detail) {
  if (!ok) problems += 1;
  console.log(`${ok ? "ok" : "FALHOU"} ${label}${ok ? "" : `: ${detail}`}`);
}
{
  const [first, second] = await together(save(null, "O vigésimo"), save(null, "O outro"));
  check("A1 a primeira publicação entra", first === "gravou true", first);
  check("A2 a segunda recebe o limite", second.includes("announcement_limit"), second);
}
{
  const [first, second] = await together(save(edited, "Da primeira"), save(edited, "Da segunda"));
  check("B1 a primeira edição grava", first === "gravou true", first);
  check("B2 a segunda é avisada", second.includes("announcement_changed"), second);
  check("B3 e fica a da primeira", titleOf(edited) === "Da primeira", titleOf(edited));
}
{
  const [first, second] = await together(
    `select public.withdraw_announcement('${academy}', '${withdrawn}', '${seen}') \\g /dev/null\n`,
    save(withdrawn, "De volta"),
  );
  check("C1 tirar do mural grava", first === "", first);
  check("C2 a edição não o acha mais", second.includes("announcement_not_found"), second);
}
{
  const later = psqlSync(`select updated_at from public.announcements where id = '${edited}'`);
  const [first, second] = await together(
    save(edited, "Corrigido agora", later),
    `select public.withdraw_announcement('${academy}', '${edited}', '${later}');\n`,
  );
  check("D1 a correção grava", first === "gravou true", first);
  check("D2 quem ia tirar é avisado", second.includes("announcement_changed"), second);
}
console.log(problems ? `${problems} problema(s).` : "Ninguém gravou por cima de ninguém.");
process.exitCode = problems ? 1 : 0;
