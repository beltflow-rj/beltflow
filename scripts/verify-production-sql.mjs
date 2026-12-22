/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10b (P2): confere os arquivos de supabase/production/ no banco LOCAL, cada um numa
// transação desfeita no fim (nada fica gravado). Prova que o SQL que vai para a produção roda limpo
// depois das migrations e faz o que promete:
//   - 01_schedules.sql: cria os três agendamentos do pg_cron, ativos, do `postgres`; rodar de novo
//     não duplica; e o `postgres` executa cada comando agendado sem erro;
//   - 02_first_super_admin.sql: com um e-mail confirmado, vira Super Admin; com um e-mail que não
//     existe, não grava nada.
// Como usar, da raiz do repositório, com o Supabase local no ar: node scripts/verify-production-sql.mjs
import { readFileSync } from "node:fs";
import path from "node:path";

import { psql } from "./lib/local-db.mjs";

const DIR = path.join(process.cwd(), "supabase", "production");
const schedules = readFileSync(path.join(DIR, "01_schedules.sql"), "utf8");
const superAdmin = readFileSync(path.join(DIR, "02_first_super_admin.sql"), "utf8");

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

/** Roda o SQL numa transação desfeita e devolve só a saída do último comando de conferência. */
function inRollback(sql, probe) {
  const marker = "--8<-- conferência";
  const out = psql(null, {
    input: `begin;\n${sql}\n\\echo ${marker}\n${probe}\nrollback;\n`,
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

// Nada ficou gravado.
// Sem o pg_cron instalado no local, a própria extensão saiu com o rollback.
const cronInstalled = psql("select to_regclass('cron.job') is not null;").trim() === "t";
const left = cronInstalled
  ? psql("select count(*) from cron.job where jobname like 'beltflow-%';").trim()
  : "0";
check(left === "0", "nenhum agendamento ficou no banco local");

console.log(`\n${problems === 0 ? "SQL de produção conferido." : `${problems} problema(s).`}`);
if (problems > 0) process.exitCode = 1;
