/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Teste de mutação do tests/unit/db-mirror.test.ts: prova que o espelho SQL ↔ TypeScript pega
// divergências. Cada mutação muda UM trecho da migration ou do TypeScript, como alguém faria por
// engano, roda só o db-mirror e confere que ele falha. Uma mutação que passa ("ESCAPOU") é um
// buraco no teste; um trecho que não existe mais ("SUMIU") pede a atualização desta lista.
//
// Roda numa cópia temporária (src, migrations, o teste e a configuração do Vitest, com um link
// para o node_modules): os arquivos do repositório nunca são alterados, e dá para rodar com outro
// trabalho em andamento. Não usa banco. Uso: node scripts/db-mirror-mutations.mjs
// Saída 1 se alguma mutação escapar ou sumir.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SQL = "supabase/migrations/20261220000100_classes_attendance.sql";
const FOUNDATION = "supabase/migrations/20261218000100_foundation.sql";
const DOMAIN = "src/lib/classes/domain.ts";
const ROLES = "src/lib/permissions/roles.ts";
const VALID = "src/lib/validations/classes.ts";
const ERRORS = "src/lib/errors.ts";
const TYPES = "src/types/database.ts";

/** [nome, arquivo, trecho original (aparece uma vez só), trecho mutado] */
const MUTATIONS = [
  // Migration da Sprint 03: janela, papéis, policies, CHECKs, enums, JSON e regras das RPCs.
  ["S01 janela 48 h vira 49 h", SQL, "+ interval '48 hours';", "+ interval '49 hours';"],
  ["S02 janela <= vira <", SQL, "select now() <= p_starts_at", "select now() < p_starts_at"],
  [
    "S03 save_class aceita professor",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);",
  ],
  [
    "S04 resumo sem o financeiro",
    SQL,
    "array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]",
    "array['owner', 'admin', 'instructor']::public.academy_role[]",
  ],
  [
    "S05 financeiro lê attendance",
    SQL,
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));",
    "using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]));",
  ],
  [
    "S06 turmas só para gestores",
    SQL,
    "create policy classes_select on public.classes for select to authenticated\n  using (private.is_academy_member(academy_id));",
    "create policy classes_select on public.classes for select to authenticated\n  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));",
  ],
  [
    "S07 nome da turma 2..80 vira 2..60",
    SQL,
    "check (char_length(btrim(name)) between 2 and 80)",
    "check (char_length(btrim(name)) between 2 and 60)",
  ],
  [
    "S08 capacidade 1..500 vira 1..200",
    SQL,
    "check (capacity between 1 and 500)",
    "check (capacity between 1 and 200)",
  ],
  [
    "S09 dia da semana 0..6 vira 1..7",
    SQL,
    "check (weekday between 0 and 6)",
    "check (weekday between 1 and 7)",
  ],
  [
    "S10 duração mínima 15 vira 10",
    SQL,
    "constraint class_sessions_duration_range check (duration_minutes between 15 and 300)",
    "constraint class_sessions_duration_range check (duration_minutes between 10 and 300)",
  ],
  [
    "S11 motivo do cancelamento (CHECK) 3 vira 5",
    SQL,
    "char_length(btrim(cancel_reason)) between 3 and 300",
    "char_length(btrim(cancel_reason)) between 5 and 300",
  ],
  [
    "S12 motivo do cancelamento (RPC) 3 vira 5",
    SQL,
    "not between 3 and 300 then raise exception 'reason_required'",
    "not between 5 and 300 then raise exception 'reason_required'",
  ],
  [
    "S13 marcação nova 'late'",
    SQL,
    "('present', 'absent', 'excused')",
    "('present', 'absent', 'excused', 'late')",
  ],
  [
    "S14 ordem dos status da aula",
    SQL,
    "('open', 'closed', 'cancelled')",
    "('open', 'cancelled', 'closed')",
  ],
  [
    "S15 CHECK sem nome",
    SQL,
    "constraint classes_capacity_range check (capacity between 1 and 500)",
    "check (capacity between 1 and 500)",
  ],
  [
    "S16 chave de erro sem tradução",
    SQL,
    "not between 3 and 300 then raise exception 'reason_required'",
    "not between 3 and 300 then raise exception 'reason_missing'",
  ],
  [
    "S17 chave JSON starts_at vira start_time",
    SQL,
    "e.item - array['weekday', 'starts_at', 'duration_minutes'] = '{}'::jsonb",
    "e.item - array['weekday', 'start_time', 'duration_minutes'] = '{}'::jsonb",
  ],
  [
    "S18 grade com até 20 horários",
    SQL,
    "jsonb_array_length(p_schedules) > 28",
    "jsonb_array_length(p_schedules) > 20",
  ],
  [
    "S19 chamada com até 200 marcações",
    SQL,
    "jsonb_array_length(p_entries) not between 1 and 300",
    "jsonb_array_length(p_entries) not between 1 and 200",
  ],
  [
    "S20 dow vira isodow",
    SQL,
    "extract(dow from p_session_date)",
    "extract(isodow from p_session_date)",
  ],
  [
    "S21 janela vale para o admin, não para o professor",
    SQL,
    "Dono e admin: sem janela.\n  if v_role = 'instructor'",
    "Dono e admin: sem janela.\n  if v_role = 'admin'",
  ],
  [
    "S22 matrícula aceita inativo",
    SQL,
    "v_student.status not in ('experimental', 'active', 'on_leave')",
    "v_student.status not in ('experimental', 'active', 'on_leave', 'inactive')",
  ],
  [
    "S23 escrita direta em attendance",
    SQL,
    "-- 6. RPCs",
    "create policy attendance_insert on public.attendance for insert to authenticated with check (private.has_academy_role(academy_id, array['owner']::public.academy_role[]));\n-- 6. RPCs",
  ],
  [
    "S24 require_role sem lista literal",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, private.manager_roles());",
  ],
  [
    "S25 duas listas de papéis na mesma RPC",
    SQL,
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);",
    "perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);\n  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);",
  ],
  ["S26 período máximo 366 vira 20", SQL, "p_to - p_from > 366", "p_to - p_from > 20"],
  [
    "S27 horário só em dezenas de minuto",
    SQL,
    "'^([01][0-9]|2[0-3]):[0-5][0-9]$'",
    "'^([01][0-9]|2[0-3]):[0-5]0$'",
  ],
  ["S28 idade mínima < máxima (estrito)", SQL, "min_age <= max_age", "min_age < max_age"],
  [
    "S29 marcação recusada em aula fechada",
    SQL,
    "if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;\n  if v_session.session_date",
    "if v_session.status = 'closed' then raise exception 'session_cancelled'; end if;\n  if v_session.session_date",
  ],
  [
    "S30 CHECK de minuto cheio removido",
    SQL,
    "  constraint class_schedules_whole_minute check (extract(second from starts_at) = 0),\n",
    "",
  ],
  [
    "S31 aula extra com até 240 min",
    SQL,
    "or p_duration_minutes not between 15 and 300 then",
    "or p_duration_minutes not between 15 and 240 then",
  ],
  [
    "S32 grade com até 240 min",
    SQL,
    "::integer between 15 and 300",
    "::integer between 15 and 240",
  ],
  ["S33 duração com 2 dígitos", SQL, "'^[0-9]{1,3}$'", "'^[0-9]{1,2}$'"],
  ["S34 dia da semana do JSON 1..7", SQL, "'^[0-6]$'", "'^[1-7]$'"],
  [
    "S35 marcação nova recusa afastado (a matrícula aceita)",
    SQL,
    "and (s.archived_at is not null or s.status not in ('experimental', 'active', 'on_leave'))",
    "and (s.archived_at is not null or s.status not in ('experimental', 'active'))",
  ],
  [
    "S37 contagens escondidas do professor, não do financeiro",
    SQL,
    "  if v_role = 'financial' then\n    return query select null::integer",
    "  if v_role = 'instructor' then\n    return query select null::integer",
  ],
  // Fundação: o "membro" passaria a depender do papel.
  [
    "S36 is_academy_member filtra papel",
    FOUNDATION,
    "      and m.status = 'active'\n  );\n$$;\n\ncreate function private.has_academy_role",
    "      and m.status = 'active'\n      and m.role <> 'financial'\n  );\n$$;\n\ncreate function private.has_academy_role",
  ],
  // TypeScript: domínio, papéis, validações, erros e tipos gerados.
  [
    "T01 janela de correção 47 h",
    DOMAIN,
    "export const CORRECTION_WINDOW_HOURS = 48;",
    "export const CORRECTION_WINDOW_HOURS = 47;",
  ],
  [
    "T02 todos veem o detalhe das presenças",
    ROLES,
    "seeAttendanceDetails: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "seeAttendanceDetails: (r: AcademyRole) => EVERY_ROLE.includes(r),",
  ],
  [
    "T03 só gestores matriculam",
    ROLES,
    "manageEnrollments: (r: AcademyRole) => STAFF_WRITERS.includes(r),",
    "manageEnrollments: (r: AcademyRole) => MANAGERS.includes(r),",
  ],
  ["T04 nome da turma até 81", VALID, "  nameMax: 80,", "  nameMax: 81,"],
  [
    "T05 horário guarda os segundos",
    VALID,
    "  .transform((value) => value.slice(0, 5));\n\n/** Horário opcional",
    "  .transform((value) => value);\n\n/** Horário opcional",
  ],
  [
    "T06 ordem do público da turma",
    DOMAIN,
    'export const CLASS_AUDIENCES = ["kids", "adults", "all"] as const;',
    'export const CLASS_AUDIENCES = ["adults", "kids", "all"] as const;',
  ],
  [
    "T07 tipos gerados desatualizados",
    TYPES,
    '"attendance_status": ["present", "absent", "excused"]',
    '"attendance_status": ["present", "absent"]',
  ],
  [
    "T08 canEditSession <= vira <",
    ROLES,
    "return now.getTime() <= sessionWindowEndsAt",
    "return now.getTime() < sessionWindowEndsAt",
  ],
  [
    "T09 cliente envia dropIn",
    VALID,
    '    status: z.enum(ATTENDANCE_STATUSES, { error: "Marcação inválida." }).nullable(),\n',
    '    status: z.enum(ATTENDANCE_STATUSES, { error: "Marcação inválida." }).nullable(),\n    dropIn: z.boolean().optional(),\n',
  ],
  ["T10 invalid_period sem tradução", ERRORS, '  invalid_period: "Período inválido.",\n', ""],
  [
    "T11 semana começa na segunda",
    DOMAIN,
    '  "Domingo",\n  "Segunda-feira",',
    '  "Segunda-feira",\n  "Domingo",',
  ],
  ["T12 grade com até 30 horários", VALID, "  schedulesMax: 28,", "  schedulesMax: 30,"],
  [
    "T13 canEditSession ignora aula cancelada",
    ROLES,
    'if (session.status === "cancelled" || !can.takeAttendance(role)) return false;',
    "if (!can.takeAttendance(role)) return false;",
  ],
  [
    "T14 mensagem cita afastado entre os inelegíveis",
    ERRORS,
    "(arquivado, inativo ou cancelado)",
    "(arquivado, afastado ou cancelado)",
  ],
  [
    "T15 capacidade no Zod até 501",
    VALID,
    "    capacity: optionalWholeNumber(\n      L.capacityMin,\n      L.capacityMax,",
    "    capacity: optionalWholeNumber(\n      L.capacityMin,\n      L.capacityMax + 1,",
  ],
];

function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), "beltflow-mutations-"));
  for (const item of [
    "src",
    "supabase/migrations",
    "tests/unit/db-mirror.test.ts",
    "vitest.config.mts",
    "package.json",
  ]) {
    cpSync(path.join(ROOT, item), path.join(dir, item), { recursive: true });
  }
  // "junction" funciona no Windows sem permissão de administrador; nos outros sistemas é ignorado.
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
  return dir;
}

function runMirror(dir) {
  const report = path.join(dir, "mirror-report.json");
  if (existsSync(report)) rmSync(report);
  const vitest = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");
  spawnSync(
    process.execPath,
    [vitest, "run", "tests/unit/db-mirror.test.ts", "--reporter=json", `--outputFile=${report}`],
    { cwd: dir, encoding: "utf8" },
  );
  if (!existsSync(report)) return { failed: null, names: [] };
  const result = JSON.parse(readFileSync(report, "utf8"));
  const names = result.testResults.flatMap((file) =>
    file.assertionResults.filter((test) => test.status === "failed").map((test) => test.title),
  );
  const suiteError = result.testResults.some(
    (file) => file.status === "failed" && file.assertionResults.length === 0,
  );
  return { failed: suiteError ? Math.max(1, result.numFailedTests) : result.numFailedTests, names };
}

const dir = sandbox();
let problems = 0;
try {
  const baseline = runMirror(dir);
  if (baseline.failed !== 0) {
    console.error(`O db-mirror já falha sem mutação (${baseline.failed}): corrija antes de medir.`);
    process.exitCode = 1;
  } else {
    for (const [name, file, find, replace] of MUTATIONS) {
      const target = path.join(dir, file);
      const pristine = readFileSync(target, "utf8");
      const eol = pristine.includes("\r\n") ? "\r\n" : "\n";
      const from = find.replaceAll("\n", eol);
      const to = replace.replaceAll("\n", eol);
      const count = pristine.split(from).length - 1;
      if (count !== 1) {
        problems += 1;
        console.log(`${name.padEnd(52)} SUMIU (trecho encontrado ${count} vezes)`);
        continue;
      }
      writeFileSync(
        target,
        pristine.replace(from, () => to),
      );
      const { failed, names } = runMirror(dir);
      writeFileSync(target, pristine);
      const caught = failed !== null && failed > 0;
      if (!caught) problems += 1;
      const detail = caught ? `${failed} teste(s): ${names.slice(0, 2).join(" | ")}` : "";
      console.log(`${name.padEnd(52)} ${caught ? "PEGA" : "ESCAPOU"} ${detail}`.slice(0, 220));
    }
    console.log(`\n${MUTATIONS.length} mutações; ${problems} escaparam ou sumiram.`);
    if (problems > 0) process.exitCode = 1;
  }
} finally {
  // Primeiro desfaz o link para o node_modules (sem segui-lo); só então apaga a cópia. Se o link
  // não sair, a cópia fica onde está: nunca uma remoção recursiva com o link no caminho.
  const link = path.join(dir, "node_modules");
  try {
    unlinkSync(link);
  } catch {
    try {
      rmdirSync(link);
    } catch {
      // segue para a checagem abaixo
    }
  }
  if (existsSync(link)) {
    console.error(`Não consegui desfazer o link ${link}; apague ${dir} à mão.`);
    process.exitCode = 1;
  } else {
    rmSync(dir, { recursive: true, force: true });
  }
}
