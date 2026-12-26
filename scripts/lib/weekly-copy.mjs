// As regras da cópia da semana (scripts/cloud-weekly.mjs): qual pasta é mesmo uma cópia da nuvem, qual pode
// ser apagada, o que se lê do BitLocker e do CLI do Supabase, e o registro. Nada aqui fala com a nuvem nem com
// o banco. Testadas em tests/unit/weekly-copy.test.ts.
import { lstatSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

import { copySource, fingerprint } from "./backup-check.mjs";
import { isProjectRef } from "./cloud-checks.mjs";

/** O prazo de cada cópia, confirmado pelo fundador em 23/12/2026 (docs/OPERATIONS.md, seção 1). */
export const LIMIT_DAYS = 30;
/** De uma cópia à outra: o que venceria nesse meio sai agora, e não depois do prazo. */
const WEEK_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

/** O registro das cópias, dentro de beltflow-copias. */
export const RECORD_FILE = "registro-das-copias.txt";

/** Tudo o que o cloud:backup grava. O meta.json fica por último: é por ele que a pasta é reconhecida. */
const COPY_FILES = ["data.sql", "schema.sql", "meta.json"];

/**
 * O BitLocker do disco, pelo número que o Windows dá sem pedir administrador
 * (System.Volume.BitLockerProtection): 1 é ligado; os outros são sem proteção, desligado, pela metade ou suspenso.
 * @param {string} output
 * @returns {"on" | "off" | "unknown"}
 */
export function readBitLocker(output) {
  const value = output.trim();
  if (value === "1") return "on";
  return /^[02-8]$/.test(value) ? "off" : "unknown";
}

/**
 * O ref do projeto com este nome na lista do CLI. Vazio se não há um só: é a conta errada.
 * @param {string} output
 * @param {string} name
 */
export function projectByName(output, name) {
  try {
    const { projects } = JSON.parse(output.slice(output.indexOf("{")));
    const found = projects.filter((project) => project.name === name);
    const ref = found[0]?.ref ?? found[0]?.id;
    return found.length === 1 && isProjectRef(ref) ? ref : "";
  } catch {
    return "";
  }
}

/**
 * A conta está fechada? Só vale a resposta de quem tentou usar a conta e não achou login nenhum. Falha de rede,
 * ou uma frase que o CLI mude, não é prova: na dúvida, a conta conta como aberta.
 * @param {{ code: number | null, text: string }} attempt a resposta de `supabase projects list`
 */
export const isSignedOut = ({ code, text }) =>
  code !== 0 && code !== null && text.includes("Access token not provided");

const kind = (place) => {
  try {
    // `lstat` não segue atalho: a junction e o link aparecem como o que são.
    const info = lstatSync(place);
    if (info.isSymbolicLink()) return "shortcut";
    return info.isDirectory() ? "folder" : info.isFile() ? "file" : "other";
  } catch {
    return "none";
  }
};

/** É um atalho de pasta (junction ou link)? */
export const isShortcut = (place) => kind(place) === "shortcut";

/**
 * O que a pasta é, pelo conteúdo e nunca pelo nome. `copy` só vem quando foi o cloud:backup que a criou e não
 * há mais nada dentro; se não, `why` diz o motivo.
 * @param {string} dir
 */
export function inspectCopy(dir) {
  if (kind(dir) === "shortcut") return { why: "é um atalho" };
  if (kind(dir) !== "folder") return { why: "não é uma pasta" };
  if (kind(join(dir, "meta.json")) !== "file") return { why: "não tem o meta.json da cópia" };
  let meta;
  try {
    meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  } catch {
    return { why: "o meta.json não se lê" };
  }
  const createdAt = Date.parse(meta?.created_at);
  if (
    copySource(meta) !== "cloud" ||
    !isProjectRef(meta.project_ref) ||
    !/^[0-9a-f]{64}$/.test(meta.sha256?.["data.sql"]) ||
    Number.isNaN(createdAt)
  ) {
    return { why: "o meta.json não é o de uma cópia da nuvem" };
  }
  const files = readdirSync(dir);
  if (files.some((name) => !COPY_FILES.includes(name) || kind(join(dir, name)) !== "file")) {
    return { why: "tem outras coisas dentro" };
  }
  // Tamanho e hora de cada arquivo: é o que diz, depois da pergunta, se a pasta ainda é a mesma.
  const stamp = files
    .map((name) => lstatSync(join(dir, name)))
    .map(({ size, mtimeMs }) => `${size}@${mtimeMs}`)
    .join(" ");
  return { copy: { dir, createdAt, project: meta.project_ref, sha256: meta.sha256, stamp } };
}

/** Os arquivos continuam os que a cópia gravou? Uma cópia estragada depois não garante nada. */
function isIntact({ dir, sha256 }) {
  try {
    return ["data.sql", "schema.sql"].every(
      (file) => fingerprint(readFileSync(join(dir, file))) === sha256[file],
    );
  } catch {
    return false;
  }
}

/** As pastas que o registro diz que passaram na conferência. */
const passedNames = (record) =>
  new Set([...record.matchAll(/ \| passou \| [^|\n]* \| (\S+)\r?$/gm)].map(([, name]) => name));

/** Quando a pasta foi criada: pela data no nome (`fotos-2027-02-19`, `cloud-2027-…`) ou, sem ela, pelo disco. */
function folderDate(name, dir) {
  const [, written] = /^(?:cloud|fotos)-(\d{4}-\d\d-\d\d)/.exec(name) ?? [];
  const date = Date.parse(`${written}T12:00:00`);
  return Number.isNaN(date) ? lstatSync(dir).mtimeMs : date;
}

/** O relógio do computador pode andar um pouco para trás ao se acertar. */
const CLOCK_SLACK = 5 * 60 * 1000;

/**
 * Separa o que há na pasta. Só pode sair (`due`) a cópia que passou ou passaria de 30 dias antes da próxima
 * semana E tem outra mais nova, do mesmo projeto, que passou na conferência e continua inteira. Por isso a mais
 * nova que passou nunca sai, e, se nenhuma passou, não sai nenhuma: seria apagar a única que talvez sirva. A de
 * data futura (`future`) não conta: pareceria sempre a mais nova, e nunca venceria.
 * O resto o comando só avisa: `kept`, a cópia que fica; `strange`, o que tem nome de cópia e não é; e `photos`,
 * as pastas de fotos no fim do prazo. `overdue` diz se já passou dos 30 dias.
 * @param {string} root a pasta beltflow-copias
 * @param {string} record o texto do registro
 * @param {number} now
 */
export function sortCopies(root, record, now) {
  const all = [];
  const strange = [];
  const photos = [];
  const timing = (createdAt) => ({ createdAt, overdue: now - createdAt > LIMIT_DAYS * DAY });
  const isDue = ({ createdAt }) => now - createdAt > (LIMIT_DAYS - WEEK_DAYS) * DAY;
  for (const name of readdirSync(root).sort()) {
    const dir = join(root, name);
    const { copy, why } = inspectCopy(dir);
    if (copy) all.push({ ...copy, name, ...timing(copy.createdAt) });
    // O nome só serve para avisar: pode ser a sobra de uma cópia que o computador desligado interrompeu.
    else if (name.startsWith("cloud-")) {
      strange.push({ name, dir, why, ...timing(folderDate(name, dir)) });
    } else if (name.startsWith("fotos-")) {
      const folder = { name, dir, ...timing(folderDate(name, dir)) };
      if (isDue(folder)) photos.push(folder);
    }
  }
  const future = all.filter((copy) => copy.createdAt > now + CLOCK_SLACK);
  const copies = all.filter((copy) => !future.includes(copy));
  const passed = passedNames(record);
  const good = copies.filter((copy) => passed.has(copy.name) && isIntact(copy));
  const hasNewer = (copy) =>
    good.some((other) => other.project === copy.project && other.createdAt > copy.createdAt);
  return {
    due: copies.filter((copy) => isDue(copy) && hasNewer(copy)),
    kept: copies.filter((copy) => isDue(copy) && !hasNewer(copy)),
    future,
    strange,
    photos,
  };
}

/** O dia em que a cópia completa o prazo. */
export const dueDate = ({ createdAt }) => new Date(createdAt + LIMIT_DAYS * DAY);

/**
 * Apaga uma cópia. Olha a pasta de novo antes, e tira arquivo por arquivo, sem apagar em cascata: o que não for
 * da cópia fica, e um atalho nunca é seguido.
 * @param {{ dir: string, createdAt: number, stamp: string }} copy
 */
export function removeCopy({ dir, createdAt, stamp }) {
  const again = inspectCopy(dir);
  if (!again.copy) throw new Error(again.why);
  if (again.copy.createdAt !== createdAt || again.copy.stamp !== stamp)
    throw new Error("a pasta mudou");
  for (const file of COPY_FILES) {
    if (kind(join(dir, file)) === "file") unlinkSync(join(dir, file));
  }
  rmdirSync(dir);
}

/** Só "sim" por extenso apaga. */
export const isYes = (answer) => answer.trim().toLowerCase() === "sim";

const two = (value) => String(value).padStart(2, "0");
/** @param {Date} date */
export const day = (date) =>
  `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;

/**
 * Uma linha do registro: quando, o resultado, quanto levou e a pasta. Nada mais: nem projeto, nem conta, nem
 * mensagem do CLI.
 * @param {{ at: Date, result: string, ms: number, folder?: string }} entry
 */
export function recordLine({ at, result, ms, folder }) {
  const seconds = Math.round(ms / 1000);
  const time = `${Math.floor(seconds / 60)} min ${two(seconds % 60)} s`;
  const when = `${day(at)} ${two(at.getHours())}:${two(at.getMinutes())}`;
  return `${when} | ${result} | ${time} | ${folder || "sem cópia"}\n`;
}

/**
 * A vez de rodar, uma por computador e por pasta. É uma porta do sistema, e não um arquivo: ela se fecha
 * sozinha quando o programa morre, e nenhuma sobra trava a semana seguinte.
 * @param {string} root
 * @returns {Promise<boolean>}
 */
export function takeTurn(root) {
  const id = `beltflow-cloud-weekly-${fingerprint(root.toLowerCase()).slice(0, 16)}`;
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", (error) => (error.code === "EADDRINUSE" ? done(false) : fail(error)));
    server.listen(process.platform === "win32" ? `\\\\.\\pipe\\${id}` : `\0${id}`, () => {
      server.unref();
      done(true);
    });
  });
}
