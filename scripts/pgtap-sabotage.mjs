/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sabotagens do pgTAP da Sprint 03: prova que os testes do banco pegam regras quebradas. Cada
// sabotagem quebra UMA regra (janela do professor, policy, falta de afastado, resumo de
// frequência, avulso, grant, FK composta, isolamento, papéis, fuso, percentual do financeiro) e,
// na mesma transação, roda os arquivos de teste da Sprint 03. Pelo menos um teste tem de falhar.
//
// Nada fica gravado: cada rodada é uma transação só, desfeita no fim (rollback), e o script
// compara uma impressão digital do schema (funções, policies, restrições e grants) antes e
// depois. Exige o Supabase local da BeltFlow rodando (contêiner supabase_db_beltflow), nunca um
// projeto remoto. Uso: node scripts/pgtap-sabotage.mjs
// Saída 1 se alguma sabotagem não for pega, não se aplicar ou se o schema mudar.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS = path.join(ROOT, "supabase", "tests", "database");
const CONTAINER = "supabase_db_beltflow";
const FILES = [
  "12_classes_isolation",
  "13_classes_roles",
  "14_attendance_rules",
  "15_classes_constraints",
];
const APPLIED = "SABOTAGEM_APLICADA";

/** Troca um trecho do corpo de uma função; falha se o trecho não existir mais. */
const replaceInFunction = (id, signature, from, to) => `do $s$
declare v_old text; v_new text;
begin
  v_old := pg_get_functiondef('${signature}'::regprocedure);
  v_new := replace(v_old, ${literal(from)}, ${literal(to)});
  if v_new = v_old then raise exception '${id}: trecho não encontrado'; end if;
  execute v_new;
end $s$;`;

function literal(text) {
  return `'${text.replaceAll("'", "''")}'`;
}

const SABOTAGES = [
  [
    "S1 chamada sem a janela de 48 h do professor",
    replaceInFunction(
      "S1",
      "public.record_attendance(uuid, jsonb)",
      "if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then",
      "if false then",
    ),
  ],
  [
    "S2 financeiro lê o detalhe das presenças",
    "alter policy attendance_select on public.attendance using (private.is_academy_member(academy_id));",
  ],
  [
    "S3 aluno afastado leva falta ao fechar",
    replaceInFunction(
      "S3",
      "public.close_session(uuid)",
      "and s.status in ('experimental', 'active')",
      "and s.status in ('experimental', 'active', 'on_leave')",
    ),
  ],
  [
    "S4 resumo conta aula cancelada",
    replaceInFunction(
      "S4",
      "public.student_attendance_summary(uuid, date, date)",
      "and cs.status <> 'cancelled'",
      "",
    ),
  ],
  [
    "S5 avulso com falta ou justificada",
    replaceInFunction(
      "S5",
      "public.record_attendance(uuid, jsonb)",
      "where x.drop_in and x.status is not null and x.status <> 'present'",
      "where false",
    ),
  ],
  [
    "S6 escrita direta em attendance",
    "grant insert, update, delete on public.attendance to authenticated;",
  ],
  [
    "S7 FK simples (sem academy_id) em attendance",
    `alter table public.attendance drop constraint attendance_academy_id_student_id_fkey;
alter table public.attendance add constraint attendance_student_id_fkey
  foreign key (student_id) references public.students (id) on delete restrict;`,
  ],
  [
    "S8 turmas sem filtro de academia",
    "alter policy classes_select on public.classes using (true);",
  ],
  [
    "S9 professor cria e edita turma",
    replaceInFunction(
      "S9",
      "public.save_class(uuid, uuid, text, public.class_audience, smallint, smallint, uuid, smallint, jsonb)",
      "private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[])",
      "private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[])",
    ),
  ],
  [
    "S10 aula extra sempre no fuso de São Paulo",
    replaceInFunction(
      "S10",
      "public.open_session(uuid, uuid, date, time, smallint)",
      "at time zone private.academy_timezone(v_class.academy_id)",
      "at time zone 'America/Sao_Paulo'",
    ),
  ],
  [
    "S11 financeiro recebe as contagens",
    replaceInFunction(
      "S11",
      "public.student_attendance_summary(uuid, date, date)",
      "if v_role = 'financial' then",
      "if false then",
    ),
  ],
  [
    "S12 percentual arredondado para baixo",
    replaceInFunction(
      "S12",
      "private.attendance_rate(integer, integer)",
      "round(p_present * 100.0 / (p_present + p_absent))",
      "floor(p_present * 100.0 / (p_present + p_absent))",
    ),
  ],
];

const FINGERPRINT = `select 'FP:' || md5(string_agg(x, '|' order by x)) from (
  select pg_get_functiondef(p.oid) as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
  union all
  select tablename || policyname || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname = 'public'
  union all
  select conrelid::regclass::text || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select table_name || grantee || privilege_type from information_schema.role_table_grants where table_schema = 'public'
) s;`;

function psql(sql) {
  const run = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-X",
      "-q",
      "-t",
      "-A",
      "-v",
      "ON_ERROR_STOP=0",
    ],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (run.error) throw run.error;
  return `${run.stdout}\n${run.stderr}`;
}

/** Os helpers de 00_helpers.sql sem a transação, o plano e o finish do próprio arquivo. */
function helpers() {
  const skip = [
    /^begin;$/,
    /^commit;$/,
    /^select plan\(\d+\);$/,
    /^select has_schema\('tests'\);$/,
    /^select \* from finish\(\);$/,
    /^create extension/,
  ];
  return readFileSync(path.join(TESTS, "00_helpers.sql"), "utf8")
    .split(/\r?\n/)
    .filter((line) => !skip.some((pattern) => pattern.test(line.trim())))
    .join("\n");
}

/** O corpo do arquivo de teste sem o begin inicial e o rollback final. */
function body(file) {
  const lines = readFileSync(path.join(TESTS, `${file}.sql`), "utf8").split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim() === "begin;");
  let last = -1;
  lines.forEach((line, index) => {
    if (line.trim() === "rollback;") last = index;
  });
  if (first < 0 || last < 0) throw new Error(`${file}: esperava begin; e rollback;`);
  return lines.filter((_, index) => index !== first && index !== last).join("\n");
}

function run(file, sabotage) {
  const out = psql(
    [
      "begin;",
      "create extension if not exists pgtap with schema extensions;",
      "set local search_path = public, extensions;",
      helpers(),
      sabotage ?? "",
      `select '${APPLIED}';`,
      body(file),
      "rollback;",
    ].join("\n"),
  );
  const lines = out.split(/\r?\n/);
  const plan = Number(lines.find((line) => /^1\.\.\d+$/.test(line))?.slice(3) ?? NaN);
  return {
    applied: lines.includes(APPLIED),
    ok: lines.filter((line) => line.startsWith("ok ")).length,
    notOk: lines.filter((line) => line.startsWith("not ok")).length,
    errors: lines.filter((line) => line.includes("ERROR:")).length,
    plan,
    firstError: lines.find((line) => line.includes("ERROR:")) ?? "",
  };
}

const fingerprint = () =>
  psql(FINGERPRINT)
    .split(/\r?\n/)
    .find((line) => line.startsWith("FP:"));

let problems = 0;
const before = fingerprint();
if (!before) {
  console.error(`Sem resposta do banco: o contêiner ${CONTAINER} está rodando?`);
  process.exit(1);
}

for (const file of FILES) {
  const result = run(file);
  const clean =
    result.applied && result.notOk === 0 && result.errors === 0 && result.ok === result.plan;
  if (!clean) problems += 1;
  console.log(
    `sem sabotagem ${file.padEnd(24)} ${clean ? "verde" : "FALHOU"} (${result.ok}/${result.plan}) ${result.firstError}`,
  );
}

for (const [name, sql] of SABOTAGES) {
  const caughtBy = [];
  let applied = true;
  for (const file of FILES) {
    const result = run(file, sql);
    if (!result.applied) {
      applied = false;
      console.log(`${name.padEnd(48)} NÃO APLICOU: ${result.firstError}`);
      break;
    }
    if (result.notOk > 0 || result.errors > 0 || result.ok !== result.plan) {
      caughtBy.push(`${file} (${result.notOk} falha(s)${result.errors ? ", erro" : ""})`);
    }
  }
  if (!applied) {
    problems += 1;
    continue;
  }
  if (caughtBy.length === 0) problems += 1;
  console.log(`${name.padEnd(48)} ${caughtBy.length ? `PEGA: ${caughtBy.join("; ")}` : "ESCAPOU"}`);
}

const after = fingerprint();
if (after !== before) {
  problems += 1;
  console.error("O schema mudou depois das rodadas: alguma transação não foi desfeita.");
}
console.log(
  `\n${SABOTAGES.length} sabotagens; ${problems} problema(s). Schema intacto: ${after === before}.`,
);
if (problems > 0) process.exitCode = 1;
