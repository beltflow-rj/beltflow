#!/usr/bin/env node
// Exporta os PNGs da marca e os ícones do app a partir dos SVGs oficiais de brand/logo/.
//
// Uso: npm run brand:png            regrava os arquivos
//      npm run brand:png -- --check só confere se cada arquivo bate com o SVG
//
// O SVG é lido direto pelo sharp, sem navegador: a exportação antiga fotografava uma página e
// gravou o ícone de "imagem quebrada" em todos os PNGs. Nunca redesenha nada: só muda o tamanho.
// Conferido em tests/unit/brand-exports.test.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PNG = "brand/exports/png";
const TATAME = "#1B3A6B";

/** Cada PNG: o arquivo, o SVG de origem, a largura ou a altura e, se for opaco, a cor do fundo. */
export const PLAN = [
  ...["azul", "azul-claro", "branco", "tinta", "slogan-azul", "slogan-branco"].map((name) => ({
    file: `${PNG}/beltflow-logo-${name}-2400w.png`,
    svg: `beltflow-logo-${name}`,
    width: 2400,
  })),
  ...["azul", "branco"].map((name) => ({
    file: `${PNG}/beltflow-simbolo-${name}-1200h.png`,
    svg: `beltflow-simbolo-${name}`,
    height: 1200,
  })),
  ...["azul", "branco", "preto"].map((name) => ({
    file: `${PNG}/beltflow-patch-${name}-1080.png`,
    svg: `beltflow-patch-${name}`,
    width: 1080,
  })),
  ...["icone-app", "icone-app-noite"].flatMap((name) =>
    [180, 192, 512, 1024].map((width) => ({
      file: `${PNG}/beltflow-${name}-${width}.png`,
      svg: `beltflow-${name}`,
      width,
    })),
  ),
  ...[192, 512].map((width) => ({
    file: `${PNG}/beltflow-icone-mascaravel-${width}.png`,
    svg: "beltflow-icone-mascaravel",
    width,
  })),
  ...[16, 32, 48].map((width) => ({
    file: `${PNG}/beltflow-favicon-${width}.png`,
    svg: "beltflow-favicon",
    width,
  })),
  // Usados pelo app (manifest e tela de início do iPhone).
  { file: "public/brand/beltflow-icone-app-192.png", svg: "beltflow-icone-app", width: 192 },
  {
    file: "public/brand/beltflow-icone-mascaravel-512.png",
    svg: "beltflow-icone-mascaravel",
    width: 512,
  },
  // O iOS pinta de preto o que é transparente e arredonda os cantos sozinho: fundo cheio.
  { file: "src/app/apple-icon.png", svg: "beltflow-icone-app", width: 180, background: TATAME },
];

export const ICO = { file: "src/app/favicon.ico", svg: "beltflow-favicon", sizes: [16, 32, 48] };

/** Renderiza o SVG no tamanho pedido, já na densidade certa (sem ampliar pixels). */
export async function render({ svg, width, height, background }) {
  const source = readFileSync(join(ROOT, "brand/logo", `${svg}.svg`));
  const natural = await sharp(source).metadata();
  const scale = width ? width / natural.width : height / natural.height;
  let image = sharp(source, { density: 72 * scale }).resize({ width, height });
  if (background) image = image.flatten({ background });
  return image.png({ compressionLevel: 9 }).toBuffer();
}

/** ICO com um PNG por tamanho. */
export function buildIco(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map((entry) => entry.png)]);
}

/** Os PNGs de dentro de um ICO. */
export function readIco(ico) {
  return Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const at = 6 + 16 * i;
    const start = ico.readUInt32LE(at + 12);
    return { size: ico[at], png: ico.subarray(start, start + ico.readUInt32LE(at + 8)) };
  });
}

/** Fração de pixels bem diferentes entre duas imagens (1 se o tamanho não bate). */
export async function difference(a, b) {
  const [x, y] = await Promise.all(
    [a, b].map((png) =>
      sharp(png).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true }),
    ),
  );
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return 1;
  let different = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    const alphaX = x.data[i + 3];
    const alphaY = y.data[i + 3];
    let gap = Math.abs(alphaX - alphaY);
    for (let c = 0; c < 3; c++) {
      gap = Math.max(gap, Math.abs(x.data[i + c] * alphaX - y.data[i + c] * alphaY) / 255);
    }
    if (gap > 48) different++;
  }
  return different / (x.data.length / 4);
}

/** Confere cada arquivo gravado contra o SVG. Devolve [{ file, difference }]. */
export async function checkAll() {
  const results = [];
  for (const item of PLAN) {
    const saved = readFileSync(join(ROOT, item.file));
    results.push({ file: item.file, difference: await difference(saved, await render(item)) });
  }
  const saved = readIco(readFileSync(join(ROOT, ICO.file)));
  for (const size of ICO.sizes) {
    const png = saved.find((entry) => entry.size === size)?.png;
    const expected = await render({ svg: ICO.svg, width: size });
    results.push({
      file: `${ICO.file} (${size} px)`,
      difference: png ? await difference(png, expected) : 1,
    });
  }
  return results;
}

async function writeAll() {
  for (const item of PLAN) writeFileSync(join(ROOT, item.file), await render(item));
  const entries = [];
  for (const size of ICO.sizes) {
    entries.push({ size, png: await render({ svg: ICO.svg, width: size }) });
  }
  writeFileSync(join(ROOT, ICO.file), buildIco(entries));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--check")) await writeAll();
  const results = await checkAll();
  const wrong = results.filter((result) => result.difference > 0.01);
  for (const result of wrong) {
    console.error(`Não bate com o SVG: ${result.file} (${(100 * result.difference).toFixed(1)}%)`);
  }
  process.stdout.write(
    `${results.length - wrong.length} de ${results.length} imagens batem com o SVG.\n`,
  );
  process.exitCode = wrong.length ? 1 : 0;
}
