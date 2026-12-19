#!/usr/bin/env node
/* eslint-disable no-console -- script de linha de comando: o relatório sai no console */
// Confere um PDF de certificado (Sprint 06a, critério C1): fontes embutidas (FontFile2 ou
// FontFile3 em todo FontDescriptor, e nenhuma fonte padrão sem arquivo), todas as páginas em A4
// deitado e o número de páginas. Usa o pdfjs-dist (dependência de desenvolvimento) para ler as
// páginas como um leitor de PDF de verdade.
//
// Uso: node docs/sprints/sprint-06/check-pdf.mjs <arquivo.pdf> [--pages N]
// Sai com código 1 se algo falhar.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const A4 = { w: 841.89, h: 595.28 };
const TOLERANCE = 1; // pt

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const pagesFlag = args.indexOf("--pages");
const expectedPages = pagesFlag >= 0 ? Number(args[pagesFlag + 1]) : null;
if (!file) {
  console.error("Uso: node docs/sprints/sprint-06/check-pdf.mjs <arquivo.pdf> [--pages N]");
  process.exit(2);
}

const bytes = readFileSync(file);
const failures = [];
const ok = (msg) => console.log(`ok    ${msg}`);
const fail = (msg) => {
  failures.push(msg);
  console.log(`FALHA ${msg}`);
};

console.log(
  `${file}: ${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`,
);

// ---------------------------------------------------------------- cabeçalho
if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") ok("cabeçalho %PDF-");
else fail("não começa com %PDF-");

// ---------------------------------------------------------------- fontes
// Texto cru do arquivo mais o conteúdo descomprimido dos fluxos (pega dicionários dentro de
// fluxos de objetos, quando o gerador usa /ObjStm).
const raw = bytes.toString("latin1");
let text = raw;
for (const match of raw.matchAll(/stream\r?\n/g)) {
  const start = match.index + match[0].length;
  const end = raw.indexOf("endstream", start);
  if (end < 0) continue;
  try {
    text += "\n" + inflateSync(bytes.subarray(start, end)).toString("latin1");
  } catch {
    // fluxo que não é Flate (imagem JPEG, por exemplo): ignorado
  }
}

const descriptors = [
  ...text.matchAll(/<<((?:(?!<<|>>)[\s\S])*?\/Type\s*\/FontDescriptor[\s\S]*?)>>/g),
].map((m) => m[1]);
const fontName = (d) => /\/FontName\s*\/([^\s/<>[\]()]+)/.exec(d)?.[1] ?? "(sem nome)";
if (descriptors.length === 0) fail("nenhum FontDescriptor (o texto não usa fonte embutida)");
for (const d of descriptors) {
  const embedded = /\/FontFile[23]\s/.test(d) || /\/FontFile[23]\s*\d/.test(d);
  if (embedded) ok(`fonte embutida: ${fontName(d)}`);
  else fail(`fonte sem arquivo embutido: ${fontName(d)}`);
  if (!/^[A-Z]{6}\+/.test(fontName(d)))
    console.log(`aviso fonte sem recorte (prefixo AAAAAA+): ${fontName(d)}`);
}
const STANDARD = /\/BaseFont\s*\/(Helvetica|Times|Courier|Symbol|ZapfDingbats)[\w-]*/;
const standard = STANDARD.exec(text);
if (standard) fail(`fonte padrão do PDF sem arquivo: ${standard[1]}`);

// ---------------------------------------------------------------- páginas
const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
const doc = await task.promise;
console.log(`páginas: ${doc.numPages}`);
if (expectedPages !== null) {
  if (doc.numPages === expectedPages) ok(`número de páginas = ${expectedPages}`);
  else fail(`esperava ${expectedPages} páginas, tem ${doc.numPages}`);
}
let a4 = 0;
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const { width, height } = page.getViewport({ scale: 1 });
  if (Math.abs(width - A4.w) <= TOLERANCE && Math.abs(height - A4.h) <= TOLERANCE) a4 += 1;
  else fail(`página ${n}: ${width.toFixed(2)} x ${height.toFixed(2)} pt, não é A4 deitado`);
}
if (a4 === doc.numPages) ok(`todas as ${a4} páginas em A4 deitado (${A4.w} x ${A4.h} pt)`);
await task.destroy();

if (failures.length) {
  console.log(`\n${failures.length} falha(s).`);
  process.exit(1);
}
console.log("\nPDF conferido.");
