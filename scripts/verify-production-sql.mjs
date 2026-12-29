/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10b (P2): confere os arquivos de supabase/production/ numa CÓPIA descartável do banco local, que some no
// fim. Só os agendamentos rodam no banco local, porque o pg_cron só existe nele, e numa transação desfeita. Prova que
// o SQL que vai para a produção roda limpo depois das migrations e faz o que promete:
//   - 01_schedules.sql: cria os três agendamentos do pg_cron, ativos, do `postgres`; rodar de novo
//     não duplica; e o `postgres` executa cada comando agendado sem erro;
//   - 02_first_super_admin.sql: com um e-mail confirmado, vira Super Admin; com um e-mail que não
//     existe, não grava nada;
//   - 03_erase_student.sql: como está, só mostra a prévia; a linha comentada apaga os dados do aluno, e
//     as do passo 4, os do responsável sem aluno; as do passo 7 acham o nome num recado do Mural e o tiram de lá, e as
//     do passo 8, nos outros textos da academia e nas cópias do Histórico (lib/name-erasure-check.mjs);
//   - 04_erase_academy.sql: como está, só mostra a prévia; os passos comentados apagam uma academia com o
//     contrato encerrado, e as contas de login que só ela usava;
//   - 05_orphan_photos.sql: lista a foto sem dono com mais de um dia, nunca a que está na ficha nem a recém-enviada;
//   - 06_subject_access.sql: só lê; mostra tudo o que a exclusão apagaria e nada de outro aluno nem de outra academia,
//     marca o que é de outra pessoa e cabe no SQL Editor (lib/subject-access-check.mjs);
//   - 07_notices.sql: recusa as marcas por trocar; agenda o envio e a limpeza dos avisos, sem o segredo no comando;
//   - 08_invoices.sql: agenda a geração das faturas, uma vez só, e o `postgres` roda o comando sem erro.
// Como usar, da raiz do repositório, com o Supabase local no ar: node scripts/verify-production-sql.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { psql as psqlIn } from "./lib/local-db.mjs";
import { checkNameErasure } from "./lib/name-erasure-check.mjs";
import { checkSubjectAccess } from "./lib/subject-access-check.mjs";

const DIR = path.join(process.cwd(), "supabase", "production");
const schedules = readFileSync(path.join(DIR, "01_schedules.sql"), "utf8");
const superAdmin = readFileSync(path.join(DIR, "02_first_super_admin.sql"), "utf8");
const erasure = readFileSync(path.join(DIR, "03_erase_student.sql"), "utf8");
const academyErasure = readFileSync(path.join(DIR, "04_erase_academy.sql"), "utf8");

const orphanPhotos = readFileSync(path.join(DIR, "05_orphan_photos.sql"), "utf8");

const JOBS = {
  "beltflow-anonymize-leads": {
    schedule: "0 5 * * *",
    command: "select public.anonymize_stale_leads()",
  },
  "beltflow-refresh-alerts": {
    schedule: "0 6 * * *",
    command: "select public.refresh_alerts_nightly()",
  },
  "beltflow-purge-alerts": { schedule: "30 6 * * *", command: "select public.purge_old_alerts()" },
};

let problems = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
}

/** scripts/db-clones.mjs: cria a cópia a partir do molde (`test`) e a apaga (`drop`). */
const clones = (...args) =>
  execFileSync(process.execPath, [path.join("scripts", "db-clones.mjs"), ...args], {
    stdio: ["ignore", "ignore", "inherit"],
  });
const LAST_MIGRATION = "select max(version) from supabase_migrations.schema_migrations;";
if (!psqlIn("select 1 from pg_database where datname = 'bf_template';").trim()) clones("template");
const copy = `prod_${process.pid}`;
process.on("exit", () => clones("drop", copy));
process.on("SIGINT", () => process.exit(130));
clones("test", copy);
const database = `bf_${copy}`;
if (psqlIn(LAST_MIGRATION, { database }) < psqlIn(LAST_MIGRATION)) {
  console.error(
    "O molde está atrás do banco local. Rode `node scripts/db-clones.mjs template` e repita.",
  );
  process.exit(1);
}
const psql = (sql, options) => psqlIn(sql, { database, ...options });

/** Roda o SQL numa transação desfeita e devolve só a saída do último comando de conferência. */
function inRollback(sql, probe, options) {
  const marker = "--8<-- conferência";
  const out = psql(null, {
    input: `begin;\n${sql}\n\\echo ${marker}\n${probe}\nrollback;\n`,
    ...options,
  });
  // O psql também imprime a etiqueta do comando (ROLLBACK): fica de fora.
  return (out.split(marker)[1] ?? "")
    .split("\n")
    .filter((line) => line.trim() !== "" && line.trim() !== "ROLLBACK")
    .join("\n")
    .trim();
}

// 1. Agendamentos: rodar duas vezes (a segunda troca pelos mesmos).
const jobs = inRollback(
  `${schedules}\n${schedules}`,
  "select jobname || '|' || schedule || '|' || username || '|' || active::int || '|' || command from cron.job where jobname like 'beltflow-%' order by jobname;",
  { database: "postgres" },
)
  .split("\n")
  .filter(Boolean)
  .map((line) => line.split("|"));
check(
  jobs.length === 3,
  `três agendamentos depois de rodar o arquivo duas vezes (achou ${jobs.length})`,
);
for (const [name, schedule, user, active, command] of jobs) {
  const expected = JOBS[name];
  check(Boolean(expected), `${name}: nome esperado`);
  if (!expected) continue;
  check(schedule === expected.schedule, `${name}: horário ${schedule}`);
  check(user === "postgres", `${name}: roda como ${user}`);
  check(active === "1", `${name}: ativo`);
  check(command === expected.command, `${name}: comando ${command}`);
}

// 2. O `postgres` executa cada comando agendado (numa transação desfeita).
for (const [name, { command }] of Object.entries(JOBS)) {
  let ok = true;
  try {
    inRollback(`${command};`, "select 1;");
  } catch {
    ok = false;
  }
  check(ok, `${name}: o comando roda como postgres sem erro`);
}

// 2b. Antes das migrations (uma das funções faltando), o arquivo para com erro e não agenda nada.
let refused = false;
try {
  inRollback(`drop function public.purge_old_alerts();\n${schedules}`, "select 1;");
} catch {
  refused = true;
}
check(refused, "sem uma das funções (antes das migrations), o arquivo para com erro");

// 2c. Os avisos: como os agendamentos, no banco local e numa transação desfeita. O endereço é de mentira.
const notices = readFileSync(path.join(DIR, "07_notices.sql"), "utf8");
const FAKE_SECRET = "segredo-ficticio-0123456789abcdef";
const filledNotices = notices
  .replaceAll("TROQUE-PELO-ENDERECO-DO-APP", "https://app.beltflow.test")
  .replaceAll("TROQUE-PELO-SEGREDO-DO-DISPARO", FAKE_SECRET);
let untouched = false;
try {
  inRollback(notices, "select 1;", { database: "postgres" });
} catch {
  untouched = true;
}
check(untouched, "avisos: com as marcas por trocar, o arquivo para com erro");
const noticeJobs = inRollback(
  `${filledNotices}\n${filledNotices}`,
  `select jobname || '|' || schedule || '|' || username || '|' || active::int || '|' || (position('${FAKE_SECRET}' in command) = 0)::int
   from cron.job where jobname in ('beltflow-send-notices', 'beltflow-purge-notices') order by jobname;
   select string_agg(name || '=' || decrypted_secret, ' ' order by name) from vault.decrypted_secrets where name like 'beltflow_notices_%';`,
  { database: "postgres" },
);
check(
  noticeJobs ===
    `beltflow-purge-notices|0 7 * * *|postgres|1|1\nbeltflow-send-notices|*/5 * * * *|postgres|1|1\nbeltflow_notices_secret=${FAKE_SECRET} beltflow_notices_url=https://app.beltflow.test/notices/dispatch`,
  "avisos: dois agendamentos ativos, sem duplicar, e o segredo só no Vault",
);
check(
  inRollback("select private.purge_notices();", "select 1;") === "1",
  "avisos: a limpeza roda como postgres sem erro",
);

// 2d. As faturas do mês: um agendamento, sem duplicar; antes das migrations, o arquivo para.
const invoices = readFileSync(path.join(DIR, "08_invoices.sql"), "utf8");
const invoiceJob = inRollback(
  `${invoices}\n${invoices}`,
  "select jobname || '|' || schedule || '|' || username || '|' || active::int || '|' || command from cron.job where jobname = 'beltflow-generate-invoices';",
  { database: "postgres" },
);
check(
  invoiceJob ===
    "beltflow-generate-invoices|0 8 * * *|postgres|1|select private.run_platform_invoices()",
  "faturas: um agendamento ativo, às 5h de São Paulo, sem duplicar",
);
check(
  inRollback(
    "create temporary table old_runs as select id from public.platform_invoice_runs;\nselect private.run_platform_invoices();",
    "select count(*) || '|' || count(error_code) from public.platform_invoice_runs where id not in (select id from old_runs);",
  ) === "1|0",
  "faturas: o comando roda como postgres, e a rodada fica gravada sem erro",
);
let early = false;
try {
  inRollback(`drop function private.run_platform_invoices(timestamptz);\n${invoices}`, "select 1;");
} catch {
  early = true;
}
check(early, "faturas: antes das migrations, o arquivo para com erro");

// 3. Primeiro Super Admin: e-mail confirmado vira admin; e-mail inexistente não grava nada.
const withEmail = (email) => superAdmin.replaceAll("TROQUE-PELO-SEU-EMAIL", email);
const added = inRollback(
  withEmail("demo.dono@beltflow.test"),
  "select count(*) from public.platform_admins a join auth.users u on u.id = a.user_id where u.email = 'demo.dono@beltflow.test';",
);
check(added === "1", "e-mail confirmado vira Super Admin");
const before = psql("select count(*) from public.platform_admins;").trim();
const none = inRollback(
  withEmail("ninguem.10b@beltflow.test"),
  "select count(*) from public.platform_admins;",
);
check(none === before, "e-mail que não existe não grava nada");
const upper = inRollback(
  withEmail("Demo.Dono@BeltFlow.test"),
  "select count(*) from public.platform_admins a join auth.users u on u.id = a.user_id where u.email = 'demo.dono@beltflow.test';",
);
check(upper === "1", "o e-mail com maiúsculas também encontra a conta");
check(superAdmin.includes("TROQUE-PELO-SEU-EMAIL"), "o arquivo não traz e-mail de verdade");

// 4. Exclusão a pedido (LGPD): o arquivo como está não apaga; os passos comentados fazem o que prometem.
const studentId = psql(
  "select student_id from public.student_guardians order by student_id limit 1;",
).trim();
const guardianId = "6a000000-0000-4000-8000-00000000d1d1";
const guardianSql = `insert into public.guardians (id, academy_id, full_name, email) select '${guardianId}', academy_id, 'Responsável Sem Aluno', 'sem.aluno@beltflow.test' from public.students where id = '${studentId}';`;
const forIds = erasure
  .replaceAll("TROQUE-PELO-ID-DO-ALUNO", studentId)
  .replaceAll("TROQUE-PELO-ID-DO-RESPONSAVEL", guardianId);
const steps = [...forIds.matchAll(/\/\*\n([\s\S]*?)\*\//g)].map((match) => match[1]);
const [eraseStudent, studentCheck, guardianList, guardianPreview, eraseGuardian] = steps;
const boardErase = steps.find((step) => step.includes("TROQUE-PELO-ID-DO-RECADO"));
const boardList = steps[steps.indexOf(boardErase) - 1];
const nameQuery = `select full_name from public.students where id = '${studentId}';`;
const guardianQuery = `select count(*) from public.guardians where id = '${guardianId}';`;
const studentName = psql(nameQuery).trim();
check(
  inRollback("", forIds).startsWith("Prévia: nada foi gravado|0|") &&
    inRollback(forIds, nameQuery) === studentName,
  "o arquivo da exclusão, como está, só mostra a prévia",
);
check(
  inRollback(eraseStudent, nameQuery) === "Aluno removido a pedido",
  "o passo 2 apaga os dados do aluno",
);
check(
  inRollback(eraseStudent, studentCheck).startsWith("Aluno removido a pedido|"),
  "o passo 3 confere a ficha, as fotos e as contas",
);
check(
  inRollback(guardianSql, guardianList).includes(`${guardianId}|Responsável Sem Aluno|`),
  "o passo 4 lista o responsável sem aluno",
);
check(
  inRollback(`${guardianSql}\n${guardianPreview}`, guardianQuery) === "1" &&
    inRollback(`${guardianSql}\n${eraseGuardian}`, guardianQuery) === "0",
  "o passo 4 mostra a prévia do responsável e depois apaga",
);
// Dois recados citam o aluno: um que a academia já corrigiu, com o nome só no Histórico, e um que ainda o traz, sem
// acento. O passo 7 acha os dois procurando com acento e em minúsculas, limpa as cópias e só troca o texto que ainda cita.
const OLD_NOTE = "6c000000-0000-4000-8000-00000000d1d1";
const NOW_NOTE = "6c000000-0000-4000-8000-00000000d1d2";
const noteSql = `insert into public.announcements (id, academy_id, title, body, audience, expires_on)
select v.id, s.academy_id, 'Parabéns', v.body, 'all', current_date + 1 from public.students s,
  (values ('${OLD_NOTE}'::uuid, 'João Citação, faixa azul'), ('${NOW_NOTE}'::uuid, 'JOAO CITACAO, faixa azul')) v (id, body)
where s.id = '${studentId}';
update public.announcements set body = 'Exame no sábado' where id = '${OLD_NOTE}';`;
const academyOf = psql(
  `select a.slug from public.academies a join public.students s on s.academy_id = a.id where s.id = '${studentId}';`,
).trim();
const forNote = (sql, id = "") =>
  sql
    .replaceAll("TROQUE-PELO-ENDERECO", academyOf)
    .replaceAll("TROQUE-PELO-NOME", "joão citação")
    .replaceAll("TROQUE-PELO-ID-DO-RECADO", id);
const eraseNotes = [OLD_NOTE, NOW_NOTE].map((id) => forNote(boardErase, id)).join("\n");
check(
  inRollback(noteSql, forNote(boardList)) ===
    `${NOW_NOTE}|t|Parabéns | JOAO CITACAO, faixa azul|Parabéns | JOAO CITACAO, faixa azul\n` +
      `${OLD_NOTE}|f|Parabéns | Exame no sábado|Parabéns | João Citação, faixa azul`,
  "o passo 7 acha o nome num recado do Mural, com ou sem acento, mesmo já corrigido",
);
check(
  inRollback(`${noteSql}\n${eraseNotes}`, forNote(boardList)) === "",
  "o passo 7 limpa o recado e as cópias do Histórico: a lista volta vazia",
);
check(
  inRollback(
    `${noteSql}\n${eraseNotes}`,
    `select string_agg(title || '|' || body, ' ' order by id) from public.announcements where id in ('${OLD_NOTE}', '${NOW_NOTE}');`,
  ) === "Parabéns|Exame no sábado Removido a pedido|Removido a pedido",
  "o passo 7 deixa em paz o recado de hoje que não cita mais a pessoa",
);
let wrongId = false;
try {
  inRollback("", erasure);
} catch {
  wrongId = true;
}
check(wrongId, "com o id por trocar, o arquivo para com erro");
check(psql(nameQuery).trim() === studentName, "o aluno continua como estava");

// 5. Apagar uma academia: como está só mostra a prévia, e exige o contrato encerrado; os passos comentados
// apagam os dados, as contas que sobraram e conferem.
const slug = "academia-demo";
const ended =
  "update public.platform_subscriptions set stored_status = 'cancelled', suspended_reason = null where academy_id = (select id from public.academies where slug = 'academia-demo');";
const students = `select count(*) from public.students s join public.academies a on a.id = s.academy_id where a.slug = '${slug}';`;
const total = psql(students).trim();
const forSlug = academyErasure.replaceAll("TROQUE-PELO-ENDERECO-DA-ACADEMIA", slug);
const [eraseAcademy, deleteAccounts, academyCheck] = [
  ...forSlug.matchAll(/\/\*\n([\s\S]*?)\*\//g),
].map((match) => match[1]);
check(
  inRollback(ended, forSlug).startsWith("Prévia: nada foi gravado|") &&
    inRollback(`${ended}\n${forSlug}`, students) === total,
  "o arquivo de apagar a academia, como está, só mostra a prévia",
);
const erased = inRollback(ended, eraseAcademy);
const accounts = /Falta: contas de login\|\d+\|.*: ([0-9a-f,-]+)$/m.exec(erased)?.[1] ?? "";
check(accounts.includes(","), "o passo 2 apaga a academia e diz as contas que faltam");
const finished = inRollback(
  `${ended}\n${eraseAcademy}\n${deleteAccounts.replaceAll("TROQUE-PELOS-IDS", accounts)}`,
  academyCheck.replaceAll("TROQUE-PELOS-IDS", accounts),
);
check(/^0\|\d+\|0$/.test(finished), "os passos 3 e 4 apagam as contas e conferem o resto");
let contract = false;
try {
  inRollback("", forSlug);
} catch {
  contract = true;
}
check(contract, "com o contrato valendo, o arquivo para com erro");
check(inRollback("", academyErasure) === "", "com o endereço por trocar, nada acontece");
check(psql(students).trim() === total, "a academia continua como estava");

// 6. Fotos sem dono: uma linha por motivo; a foto em uso e a recém-enviada ficam de fora.
const noPhoto = psql(
  "select academy_id || '/' || id from public.students where photo_path is null order by id limit 1;",
).trim();
const withPhoto = psql(
  `select academy_id || '/' || id from public.students where academy_id || '/' || id <> '${noPhoto}' order by id limit 1;`,
).trim();
const academyId = noPhoto.split("/")[0];
const ghost = "6b000000-0000-4000-8000-00000000d1d1";
const photos = {
  [`${noPhoto}/sem-foto.jpg`]: "aluno sem foto na ficha",
  [`${withPhoto}/antiga.jpg`]: "a ficha usa outra foto",
  [`${academyId}/${ghost}/a.jpg`]: "aluno apagado",
  [`${ghost}/${ghost}/a.jpg`]: "academia apagada",
};
const listed = inRollback(
  `insert into storage.objects (bucket_id, name, created_at) values
    ${[...Object.keys(photos), `${withPhoto}/em-uso.jpg`]
      .map((name) => `('student-photos', '${name}', now() - interval '2 days')`)
      .join(", ")}, ('student-photos', '${noPhoto}/recente.jpg', now() - interval '1 hour');
  update public.students set photo_path = '${withPhoto}/em-uso.jpg' where id = '${withPhoto.split("/")[1]}';`,
  orphanPhotos,
);
check(
  Object.entries(photos).every(([name, reason]) =>
    listed.split("\n").some((line) => line.startsWith(`${name}|`) && line.endsWith(`|${reason}`)),
  ),
  "as fotos sem dono aparecem, cada uma com o motivo",
);
check(
  !listed.includes("em-uso.jpg") && !listed.includes("recente.jpg"),
  "a foto em uso e a enviada há uma hora ficam de fora",
);
check(
  !/\b(insert|update|delete|drop|alter|truncate)\b/i.test(orphanPhotos.replace(/--.*$/gm, "")),
  "o arquivo das fotos sem dono só lê",
);

// 7. Quem pede para ver os próprios dados. Por último, porque grava o cenário na cópia. E, com o aluno de lá já apagado,
// o passo 8 da exclusão: o nome dele nos outros textos da academia.
checkSubjectAccess(check, database);
checkNameErasure(check, database);

// Nada ficou gravado no banco local.
// Sem o pg_cron instalado no local, a própria extensão saiu com o rollback.
const cronInstalled = psqlIn("select to_regclass('cron.job') is not null;").trim() === "t";
const left = cronInstalled
  ? psqlIn("select count(*) from cron.job where jobname like 'beltflow-%';").trim()
  : "0";
check(left === "0", "nenhum agendamento ficou no banco local");

console.log(`\n${problems === 0 ? "SQL de produção conferido." : `${problems} problema(s).`}`);
if (problems > 0) process.exitCode = 1;
