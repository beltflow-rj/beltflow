// Sprint 10a — gerador de ZIP próprio (contrato 10a, seção 2; sem biblioteca nova). Método STORE
// (sem compressão: CSV de 500 alunos e 50.000 presenças fica em poucos MB, e o código fica pequeno
// e verificável), CRC-32 de cada arquivo, nomes em UTF-8 (bit 11 da flag), sem ZIP64 (cada arquivo
// e o total abaixo de 4 GB; passou disso, ZipError). Estrutura (APPNOTE 6.3.x): para cada arquivo, o
// cabeçalho local + os dados; depois o diretório central e o registro de fim.

export type ZipEntry = { name: string; data: Uint8Array | string; modifiedAt?: Date };

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (o mesmo do ZIP, do gzip e do PNG). */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1)
    crc = (CRC_TABLE[(crc ^ (bytes[i] as number)) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** O fuso das horas do ZIP quando quem chama não diz outro: o horário de Brasília. */
export const ZIP_TIME_ZONE = "America/Sao_Paulo";

/**
 * Data e hora no formato do MS-DOS (resolução de 2 s; de 1980 em diante), no fuso pedido. O formato
 * não guarda o fuso: quem abre o ZIP lê a hora como a do próprio relógio. Por isso ela nunca vem do
 * fuso do processo: na Vercel ele é UTC, e os arquivos sairiam 3 horas à frente do LEIAME.
 */
export function dosDateTime(date: Date, timeZone: string): { time: number; date: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23", // meia-noite é 0, nunca 24
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const year = Math.max(1980, part("year"));
  return {
    time: (part("hour") << 11) | (part("minute") << 5) | Math.floor(part("second") / 2),
    date: ((year - 1980) << 9) | (part("month") << 5) | part("day"),
  };
}

const MAX_32 = 0xffffffff;
const UTF8_FLAG = 0x0800;

/** Nome seguro dentro do ZIP: sem barra invertida, sem "..", sem caminho absoluto. */
function safeName(name: string): string {
  if (
    name === "" ||
    name.startsWith("/") ||
    name.includes("\\") ||
    name.split("/").some((part) => part === ".." || part === ".")
  )
    throw new ZipError(`Nome de arquivo inválido no ZIP: ${name}`);
  return name;
}

/** Monta o ZIP inteiro em memória, com a hora dos arquivos no fuso `timeZone` (dosDateTime). */
export function createZip(
  entries: readonly ZipEntry[],
  timeZone: string = ZIP_TIME_ZONE,
): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const seen = new Set<string>();

  for (const entry of entries) {
    const name = safeName(entry.name);
    if (seen.has(name)) throw new ZipError(`Arquivo repetido no ZIP: ${name}`);
    seen.add(name);
    const nameBytes = encoder.encode(name);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    if (data.length >= MAX_32 || offset >= MAX_32) throw new ZipError("ZIP grande demais.");
    const crc = crc32(data);
    const { time, date } = dosDateTime(entry.modifiedAt ?? new Date(), timeZone);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // assinatura do cabeçalho local
    lv.setUint16(4, 20, true); // versão necessária (2.0)
    lv.setUint16(6, UTF8_FLAG, true);
    lv.setUint16(8, 0, true); // método STORE
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); // tamanho comprimido
    lv.setUint32(22, data.length, true); // tamanho original
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // campo extra
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // assinatura do diretório central
    cv.setUint16(4, 20, true); // versão que criou
    cv.setUint16(6, 20, true); // versão necessária
    cv.setUint16(8, UTF8_FLAG, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comentário
    cv.setUint16(34, 0, true); // disco
    cv.setUint16(36, 0, true); // atributos internos
    cv.setUint32(38, 0, true); // atributos externos
    cv.setUint32(42, offset, true); // onde começa o cabeçalho local
    central.set(nameBytes, 46);

    locals.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  if (entries.length > 0xffff || offset + centralSize >= MAX_32)
    throw new ZipError("ZIP grande demais.");
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); // fim do diretório central
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
