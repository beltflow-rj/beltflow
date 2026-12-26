// O contêiner em que o CLI do Supabase roda o pg_dump de uma cópia (scripts/backup-cloud.mjs). Parar o CLI não
// para o contêiner: ele continua lendo o banco, com o acesso dentro, até terminar sozinho. Aqui ele é achado e
// removido. O CLI não dá nome nem etiqueta a ele; por isso cada execução pede ao dump que pule uma tabela que não
// existe, com um nome sorteado: o pedido não muda a cópia e fica escrito no contêiner (conferido na versão 3.7.0).
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

/** Um nome que nenhuma outra execução tem. Serve de tabela e de schema que não existem. */
export const newMark = () => `bf_copy_${randomUUID().replaceAll("-", "")}`;

// Só as duas variáveis que levam a marca: o ambiente do contêiner tem também o acesso ao banco, que não se lê.
const FORMAT =
  '{{.Id}} {{range .Config.Env}}{{$name := index (split . "=") 0}}' +
  '{{if or (eq $name "EXTRA_FLAGS") (eq $name "INCLUDED_SCHEMAS")}}{{json .}} {{end}}{{end}}';

/** Roda o Docker num console à parte, onde outro Ctrl+C não chega. */
function docker(...args) {
  return new Promise((done) => {
    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      timeout: 10_000,
    });
    let text = "";
    child.stdout.setEncoding("utf8").on("data", (part) => (text += part));
    child.on("error", () => done({ code: null, text }));
    child.on("close", (code) => done({ code, text }));
  });
}

/** Os contêineres com a marca, pelo identificador inteiro; undefined se o Docker não respondeu. */
async function find(mark) {
  const { code, text } = await docker("ps", "--all", "--quiet", "--no-trunc");
  if (code !== 0) return undefined;
  const ids = text.split(/\s+/).filter(Boolean);
  if (ids.length === 0) return [];
  // Um que some no meio faz o comando falhar, mas os outros saem na resposta.
  const found = await docker("inspect", "--type", "container", "--format", FORMAT, ...ids);
  if (found.code === null || found.text === "") return undefined;
  return found.text
    .split(/\r?\n/)
    .filter((line) => new RegExp(`\\b${mark}\\b`).test(line))
    .map((line) => line.split(" ")[0]);
}

/**
 * Remove o contêiner desta execução, e nenhum outro. Olha algumas vezes, porque ele pode nascer logo depois da
 * interrupção. Devolve se dá para garantir que não sobrou nenhum.
 * @param {string} mark
 */
export async function removeDumpContainer(mark) {
  let sure = false;
  for (let look = 0; look < 4; look += 1) {
    const ids = await find(mark);
    if (ids?.length) await docker("rm", "--force", ...ids);
    sure = ids !== undefined && ids.length === 0;
    if (look < 3) await new Promise((next) => setTimeout(next, 500));
  }
  return sure;
}
