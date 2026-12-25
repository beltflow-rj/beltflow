#!/usr/bin/env node
// Sprint 10b (P5): cópia do banco da NUVEM (o projeto ligado com `supabase link`), com os dados e o
// esquema. Quem prova que ela se restaura é o scripts/verify-backup.mjs, num banco descartável; ela
// nunca vai para o banco local, que os testes e as IAs usam (o scripts/restore-local.mjs recusa).
//
// Uso (no terminal do fundador, depois de `npx supabase login` e `npx supabase link`):
//   node scripts/backup-cloud.mjs [pasta]
//   node scripts/backup-cloud.mjs [pasta] --from-local   (ensaio contra o banco LOCAL, para os testes)
//
// O CLI do Supabase não pede a senha do banco (conferido na versão 3.7.0): o login dele dá acesso ao
// banco inteiro, a qualquer programa aberto no mesmo usuário do Windows. Quem fecha essa porta é o
// logout, que o script lembra no fim, também quando a cópia falha.
//
// Sem pasta, grava em beltflow-copias/cloud-<aaaa-mm-ddThh-mm-ss>/, na pasta do usuário (decisão K4). Os
// dados ali são REAIS: o script recusa a pasta do projeto, onde as IAs trabalham, e o OneDrive, que os
// mandaria para a internet. Nunca mande o arquivo a ninguém nem a uma IA.
//
// O que grava:
//   data.sql   : só os dados (COPY), por `supabase db dump --remote --data-only --use-copy`;
//   schema.sql : as tabelas, funções e regras, sem dado de ninguém. O `db dump` comum deixa de fora o
//                que a BeltFlow pôs no Auth e no Storage (o gatilho da conta nova, as regras das fotos);
//                por isso o esquema sai com os quatro schemas por escrito;
//   meta.json  : de onde veio (`source`), o ref do projeto copiado, a última migration do banco (pela
//                lista do CLI), a contagem de linhas de cada tabela, tirada do próprio data.sql (no
//                banco da nuvem não há acesso direto aqui), e a impressão digital dos dois arquivos, para
//                a conferência perceber se um deles mudou.
// Uma cópia que para no meio não deixa nada para trás: seriam dados de alunos esquecidos numa pasta.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  decodeText,
  fingerprint,
  folderRefusal,
  forbiddenFolders,
  isWhole,
  privateFolder,
} from "./lib/backup-check.mjs";
import { cliErrorMessage, linkedProjectRef, parseMigrationList } from "./lib/cloud-checks.mjs";
import { countCopyRows, COUNTED_SCHEMAS } from "./lib/dump-counts.mjs";
import { newMark, removeDumpContainer } from "./lib/dump-container.mjs";
import { lastMigration, say, supabaseCli } from "./lib/local-db.mjs";

const args = process.argv.slice(2);
const fromLocal = args.includes("--from-local");
// Chamado pelo scripts/cloud-weekly.mjs, que sai da conta e confere a cópia ele mesmo.
const weekly = args.includes("--weekly");
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const home = privateFolder();
const dir = resolve(args.find((a) => !a.startsWith("--")) ?? join(home, `cloud-${stamp}`));
const refusal = folderRefusal(dir, forbiddenFolders());
if (refusal) {
  console.error(
    refusal === "repo"
      ? "Esta pasta é a do projeto, onde as IAs trabalham: dados reais não podem ficar nela."
      : "Esta pasta é do OneDrive: os dados reais iriam para a internet e para os outros aparelhos.",
  );
  console.error(`Rode sem dizer a pasta, e a cópia vai para ${home}.`);
  process.exit(2);
}
// O projeto vai escrito nos comandos, na tela e no meta.json: a pasta pode ter sido religada ao
// beltflow-dev, e uma variável SUPABASE_PROJECT_ID passaria na frente do projeto ligado.
const projectRef = fromLocal ? undefined : linkedProjectRef();
if (!fromLocal && !projectRef) {
  console.error("A pasta não está ligada a nenhum projeto. Rode antes, no seu terminal:");
  console.error("npx supabase login");
  console.error("npx supabase link --project-ref <ref-do-beltflow-prod>");
  process.exit(2);
}
const remote = fromLocal ? [] : [`--remote=${projectRef}`];

/** A marca do contêiner do pg_dump desta execução, e se o dump que está rodando a leva. */
const mark = newMark();
let dumping = "";
let cleaning;
/** Tira o contêiner do dump que parou. Uma vez só: o Ctrl+C começa, e o fim espera. */
const clean = () => (cleaning ??= dumping === "" ? true : removeDumpContainer(mark));

// Com Ctrl+C, o CLI, que está na mesma janela, para sozinho. Este programa precisa continuar vivo para apagar
// o que ficou pela metade. O contêiner sai já: fechar a janela dá poucos segundos.
let interrupted = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(signal, () => {
    interrupted = true;
    void clean();
  });
}

/** Roda o CLI do Supabase do projeto, sem shell: nenhum argumento passa por interpretação. */
function supabase(cliArgs, stdout = "inherit") {
  return new Promise((done, fail) => {
    // O que o CLI perguntar é respondido no terminal (revisão da 10b, B7).
    const child = spawn(process.execPath, [supabaseCli(), ...cliArgs], {
      stdio: ["inherit", stdout, "inherit"],
    });
    let output = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk) => (output += chunk));
    child.on("error", fail);
    child.on("close", (code) => {
      if (interrupted) fail(new Error("ela foi interrompida"));
      else if (code === 0) done(output);
      else fail(new Error(cliErrorMessage(output) || "o CLI do Supabase parou"));
    });
  });
}

/** Grava um dump na pasta e o devolve, só se ele veio inteiro. */
async function dump(file, ...flags) {
  dumping = flags.some((flag) => flag.includes(mark)) ? "marked" : "unmarked";
  // Sempre com `-f`: pela saída, o CLI avisa em inglês, no Windows, que os acentos podem se perder.
  await supabase(["db", "dump", ...remote, ...flags, "-f", join(dir, file)]);
  dumping = "";
  return readFileSync(join(dir, file));
}

/** Depois de um dump que parou: o contêiner dele não pode continuar lendo o banco. */
async function stopDump() {
  const sure = await clean();
  if (sure && dumping !== "unmarked") return;
  console.error("Um programa desta cópia ainda pode estar terminando no Docker. Ele some sozinho.");
  console.error(
    "Confira com: docker ps. É um supabase/postgres criado há poucos minutos, com nome de duas",
  );
  console.error(
    "palavras em inglês. Não mexa nos outros. Se durar mais de dez minutos, mostre ao Claude.",
  );
}

function whole(file, bytes) {
  const text = decodeText(bytes);
  if (!isWhole(file, text)) throw new Error(`o ${file} veio cortado`);
  return text;
}

/** Apaga o que esta cópia gravou, e a pasta, se ficou vazia. Diz se conseguiu. */
function discard() {
  try {
    for (const file of ["data.sql", "schema.sql", "meta.json"]) {
      // `recursive` só para o Node insistir enquanto o Windows ainda segura o arquivo.
      rmSync(join(dir, file), { force: true, recursive: true, maxRetries: 10 });
    }
  } catch {
    return false;
  }
  try {
    rmdirSync(dir);
  } catch {
    // Tem outra coisa na pasta: ela fica.
  }
  return true;
}

mkdirSync(dir, { recursive: true });
// Pasta reaproveitada: a marca "local" da cópia anterior não pode ficar ao lado de dados reais, nem por
// um instante, porque é ela que abre a porta do banco local.
rmSync(join(dir, "meta.json"), { force: true });

const remove = `Remove-Item -Recurse "${dir}"`;
say(`Copiando ${fromLocal ? "o banco LOCAL (ensaio)" : `o projeto ${projectRef} da nuvem`} ...`);
say(`Se a janela fechar ou o computador desligar no meio, apague a pasta: ${remove}`);
try {
  const data = await dump("data.sql", "--data-only", "--use-copy", "-x", `public.${mark}`);
  const counts = countCopyRows(whole("data.sql", data));
  const last = fromLocal
    ? lastMigration()
    : parseMigrationList(
        await supabase(["migration", "list", ...remote, "--output-format", "json"], "pipe"),
      )
        .migrations.map((m) => (m.remote ?? "").trim())
        .filter(Boolean)
        .sort()
        .at(-1);
  if (!last) throw new Error("não consegui ler a última migration do banco");
  const meta = {
    created_at: new Date().toISOString(),
    source: fromLocal ? "local" : "cloud",
    ...(projectRef ? { project_ref: projectRef } : {}),
    last_migration: last,
    counts,
    sha256: { "data.sql": fingerprint(data) },
  };
  const saveMeta = () =>
    writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
  saveMeta();

  try {
    // Só o dump sem `--schema` traz as extensões; com `--schema`, só as tabelas dos quatro schemas.
    const extensions = decodeText(await dump("schema.sql")).match(/^CREATE EXTENSION .*;$/gm) ?? [];
    // Com os comentários, porque o último deles é que diz que o dump foi até o fim.
    const flags = ["--schema", [...COUNTED_SCHEMAS, mark].join(","), "--keep-comments"];
    const tables = whole("schema.sql", await dump("schema.sql", ...flags));
    const schema = `${extensions.join("\n")}\n${tables}`;
    writeFileSync(join(dir, "schema.sql"), schema);
    meta.sha256["schema.sql"] = fingerprint(schema);
    saveMeta();
  } catch (error) {
    if (interrupted) throw error;
    await stopDump();
    // Sem o esquema não dá para conferir, mas os dados já estão inteiros: num desastre, valem.
    process.exitCode = 1;
    rmSync(join(dir, "schema.sql"), { force: true });
    console.error(`Os dados foram copiados, mas o esquema não: ${error.message}.`);
    console.error(
      "Sem ele não dá para conferir a cópia. Rode de novo; se repetir, mostre ao Claude o",
    );
    console.error(`que saiu na tela. Quando uma cópia nova passar, apague esta: ${remove}`);
  }
  if (interrupted) throw new Error("ela foi interrompida");

  const rows = Object.values(counts).reduce((a, b) => a + b, 0);
  const size = (data.length / 1024 / 1024).toFixed(1);
  say(
    `Pronto: ${Object.keys(counts).length} tabelas com dados, ${rows} linhas, ${size} MB. Migration: ${last}.`,
  );
  if (!fromLocal && !weekly) {
    say(`Projeto copiado: ${projectRef}. Confira que é o beltflow-prod.`);
  }
  if (!process.exitCode && !weekly) {
    say(`Para provar que ela se restaura: node scripts/verify-backup.mjs "${dir}"`);
  }
} catch (error) {
  process.exitCode = 1;
  await stopDump();
  console.error(`A cópia não terminou: ${error.message}.`);
  if (discard()) console.error("O que já estava gravado foi apagado. Rode de novo.");
  else console.error(`Não consegui apagar o que já estava gravado. Apague você: ${remove}`);
}
if (!fromLocal && !weekly) {
  say("Feche o acesso ao banco agora: npx supabase unlink e npx supabase logout --yes");
}
