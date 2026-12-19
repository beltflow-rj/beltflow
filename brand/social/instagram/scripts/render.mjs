/* eslint-disable no-console -- script de linha de comando: imprime o progresso */
// Renderiza cada HTML de src/ para PNG em png/, mais as prévias (círculo do perfil, grade e folhas).
// Rode da raiz do repositório:  node brand/social/instagram/scripts/render.mjs [filtro]
// Ex.: node brand/social/instagram/scripts/render.mjs post-2
import { chromium } from "playwright";
import { readdirSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BASE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(BASE, "src");
const OUT = join(BASE, "png");
const filtro = process.argv[2] ?? "";

const pastas = ["perfil", "post-1", "post-2", "post-3"];
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const pasta of pastas) {
  const dir = join(SRC, pasta);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".html")).sort()) {
    const rel = `${pasta}/${f}`;
    if (filtro && !rel.includes(filtro)) continue;
    await page.goto(pathToFileURL(join(dir, f)).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const quadrado = await page.evaluate(() => document.body.classList.contains("quadrado"));
    const size = { width: 1080, height: quadrado ? 1080 : 1350 };
    await page.setViewportSize(size);
    // confere se algum texto ficou para fora da tela
    const vazou = await page.evaluate(({ width, height }) => {
      const bad = [];
      for (const el of document.querySelectorAll("[data-checar], h1, h2, p")) {
        const r = el.getBoundingClientRect();
        if (r.right > width - 40 || r.bottom > height - 20 || r.left < 40) bad.push(el.textContent.trim().slice(0, 40));
      }
      return bad;
    }, size);
    if (vazou.length) console.warn(`  aviso ${rel}: perto da borda -> ${vazou.join(" | ")}`);
    mkdirSync(join(OUT, pasta), { recursive: true });
    const out = join(OUT, pasta, f.replace(".html", ".png"));
    await page.screenshot({ path: out, clip: { x: 0, y: 0, ...size } });
    console.log("ok", relative(BASE, out));
  }
}

// ---------- prévias ----------
const fileUrl = (p) => pathToFileURL(p).href;
async function shoot(html, width, height, out) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out });
  console.log("ok", relative(BASE, out));
}
const fonte = `@font-face{font-family:Manrope;src:url('${fileUrl(join(BASE, "../../fonts/Manrope-Variable-latin.woff2"))}');font-weight:200 800}
body{margin:0;font-family:Manrope,sans-serif;color:#0E1726}`;

// 1) Foto de perfil no círculo (110 px e 40 px), em fundo claro e escuro, como no app
const perfis = existsSync(join(OUT, "perfil")) ? readdirSync(join(OUT, "perfil")).filter((n) => /^perfil-[a-z]\.png$/.test(n)).sort() : [];
if (perfis.length && (!filtro || filtro.includes("perfil"))) {
  const linha = () => perfis.map((p) => {
    const src = fileUrl(join(OUT, "perfil", p));
    const letra = p.match(/perfil-([a-z])/)[1].toUpperCase();
    return `<div class="op"><div class="row">
      <img src="${src}" style="width:110px;height:110px;border-radius:50%">
      <img src="${src}" style="width:40px;height:40px;border-radius:50%">
      <img src="${src}" style="width:32px;height:32px;border-radius:50%">
    </div><div class="leg">Opção ${letra}</div></div>`;
  }).join("");
  const html = `<style>${fonte}
    .tema{display:flex;gap:56px;padding:40px 48px}
    .claro{background:#fff}.escuro{background:#000;color:#F5F5F5}
    .row{display:flex;align-items:center;gap:22px}
    img{display:block;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
    .leg{margin-top:14px;font-weight:700;font-size:18px}
    h3{font-size:16px;font-weight:600;margin:0;padding:24px 48px 0;color:#4A5568}
    .escuro h3{color:#A9B6CC}
  </style>
  <div class="claro"><h3>Instagram claro: perfil (110 px), stories e comentários (40 e 32 px)</h3><div class="tema">${linha()}</div></div>
  <div class="escuro"><h3>Instagram escuro</h3><div class="tema">${linha()}</div></div>`;
  await shoot(html, 1000, 540, join(OUT, "perfil", "previa-circulos.png"));
}

// 2) Grade do perfil com as 3 capas fixadas (recorte 3:4 do grid atual)
const capas = ["post-1", "post-2", "post-3"].map((p) => join(OUT, p, "slide-01.png"));
if (capas.every(existsSync) && !filtro) {
  const cel = (src) => `<div class="c"><img src="${fileUrl(src)}"></div>`;
  const html = `<style>${fonte}
    body{background:#fff;padding:0}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;width:1170px}
    .c{aspect-ratio:3/4;overflow:hidden;position:relative;background:#eee}
    .c img{position:absolute;width:100%;height:auto;top:50%;left:50%;transform:translate(-50%,-50%) scale(1.0667)}
    .vazio{aspect-ratio:3/4;background:#EFEFEF}
  </style><div class="g">${capas.map(cel).join("")}<div class="vazio"></div><div class="vazio"></div><div class="vazio"></div></div>`;
  await shoot(html, 1170, 1040 + 6, join(OUT, "grade-perfil.png"));
  // miniatura como no celular (3 colunas em 390 px)
  const mini = html.replace("width:1170px", "width:390px").replace("gap:3px", "gap:1px");
  await shoot(mini, 390, 347, join(OUT, "grade-perfil-celular.png"));
}

// 3) Folha de contato de cada carrossel
for (const p of ["post-1", "post-2", "post-3"]) {
  if (filtro && !p.includes(filtro)) continue;
  const dir = join(OUT, p);
  if (!existsSync(dir)) continue;
  const slides = readdirSync(dir).filter((n) => /^slide-\d+\.png$/.test(n)).sort();
  const html = `<style>${fonte} body{background:#E2E6EC;padding:24px;display:flex;gap:16px}
    img{width:300px;height:375px;display:block;border-radius:6px}
    .n{font-size:15px;font-weight:700;margin-top:6px;color:#4A5568}</style>
    ${slides.map((s, i) => `<div><img src="${fileUrl(join(dir, s))}"><div class="n">${i + 1}</div></div>`).join("")}`;
  await shoot(html, 48 + slides.length * 316 - 16, 450, join(OUT, `folha-${p}.png`));
}

await browser.close();
