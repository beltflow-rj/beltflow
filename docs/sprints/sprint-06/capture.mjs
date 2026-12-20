/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas das telas da Sprint 06a (certificados) para a revisão de UX (pasta captures/), com os
// dados fictícios do seed, mais a primeira página do PDF de cada um dos 3 modelos.
//
// Quase tudo é só leitura. As exceções:
// - para ter o PDF do modelo Minimalista (o seed só tem o Clássico, versão 1, e o Moderno, versão
//   2): o dono grava uma versão com o modelo Minimalista e, logo depois, outra com o Moderno de
//   volta (os mesmos textos);
// - para ter o PDF com logo (p05) e o editor com a prévia do logo (c07): o dono escolhe o modelo
//   Clássico e um logo PNG SINTÉTICO, gerado aqui pelo sharp (um emblema geométrico, sem marca de
//   ninguém), salva, e depois grava o Moderno de volta, sem logo.
// Rode `npm run db:reset` depois se quiser o banco igual ao seed.
//
// Os PDFs viram PNG no próprio Chromium: o pdf.js (pdfjs-dist, dependência de desenvolvimento)
// desenha a página num <canvas>, servido por page.route (nada sai da máquina).
//
// Como usar, sempre contra o ambiente LOCAL:
//   1. npm run db:reset
//   2. npx next build && npx next start -p 3000    (app em http://localhost:3000)
//   3. node docs/sprints/sprint-06/capture.mjs            (todas)
//      node docs/sprints/sprint-06/capture.mjs c01 p      (só as que começam com esses prefixos)
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "captures");
const ROOT = path.resolve(HERE, "..", "..", "..");
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const CERTIFICATES = `${ACADEMY}/graduation/certificates`;
const SETTINGS = `${ACADEMY}/settings/certificate`;
const PASSWORD = "BeltFlow2026";
const ONLY = process.argv.slice(2);
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const MOBILE = {
  ...COMMON,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DESKTOP = { ...COMMON, viewport: { width: 1280, height: 900 } };

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

async function signIn(browser, email, options, password = PASSWORD) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

/** Captura a página inteira; avisa se ela rola na horizontal (largura maior que a janela). */
async function shot(page, name, url, { fullPage = true } = {}) {
  if (!wanted(name)) return;
  if (url) await page.goto(url);
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

/** Ficha do aluno do seed com um certificado ativo e um cancelado (a Bia). */
async function studentWithCertificatesHref(page) {
  // A graduação da Bia (seed) é de uns 14 meses atrás, fora dos 90 dias do filtro padrão: procura
  // em duas janelas de um ano (o máximo do filtro).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  const shift = (days) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  for (const [from, to] of [
    [shift(-365), today],
    [shift(-730), shift(-366)],
  ]) {
    const href = await studentWithCertificatesIn(page, from, to);
    if (href) return href;
  }
  throw new Error("Nenhum aluno do seed com certificado cancelado");
}

async function studentWithCertificatesIn(page, from, to) {
  await page.goto(`${CERTIFICATES}?from=${from}&to=${to}`);
  await page.waitForLoadState("networkidle");
  const hrefs = await page
    .getByRole("region", { name: /^Emitidos/ })
    .locator("a[href*='/students/']")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  for (const href of hrefs) {
    await page.goto(`${BASE}${href}`);
    await page.waitForLoadState("networkidle");
    if ((await page.getByRole("list", { name: "Certificados cancelados" }).count()) > 0) {
      return href;
    }
  }
  return null;
}

/** Rola até a seção Graduação (a captura é da página inteira; isto só garante a carga). */
async function studentCertificates(page, name, href) {
  if (!wanted(name)) return;
  await page.goto(`${BASE}${href}`);
  await page.getByRole("heading", { name: "Graduação", exact: true }).scrollIntoViewIfNeeded();
  await shot(page, name);
}

/** Primeira página de um PDF como PNG, desenhada pelo pdf.js num <canvas> do Chromium. */
async function pdfFirstPage(browser, bytes, name) {
  if (!wanted(name)) return;
  const context = await browser.newContext({ viewport: { width: 1800, height: 1300 } });
  const page = await context.newPage();
  const build = path.join(ROOT, "node_modules", "pdfjs-dist", "build");
  const files = {
    "/pdf.mjs": { body: readFileSync(path.join(build, "pdf.mjs")), type: "text/javascript" },
    "/pdf.worker.mjs": {
      body: readFileSync(path.join(build, "pdf.worker.mjs")),
      type: "text/javascript",
    },
    "/doc.pdf": { body: bytes, type: "application/pdf" },
    "/index.html": {
      type: "text/html",
      body: `<!doctype html><html><body style="margin:0;background:#fff">
<canvas id="c"></canvas>
<script type="module">
import * as pdfjs from "/pdf.mjs";
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
const doc = await pdfjs.getDocument({ url: "/doc.pdf" }).promise;
const p = await doc.getPage(1);
const viewport = p.getViewport({ scale: 2 });
const canvas = document.getElementById("c");
canvas.width = viewport.width;
canvas.height = viewport.height;
await p.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
document.body.dataset.done = "1";
</script></body></html>`,
    },
  };
  await page.route("http://pdf.local/**", (route) => {
    const file = files[new URL(route.request().url()).pathname];
    if (!file) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: file.type, body: file.body });
  });
  page.on("pageerror", (error) => console.warn(`AVISO ${name}: ${error.message}`));
  await page.goto("http://pdf.local/index.html");
  await page.waitForSelector("body[data-done='1']", { state: "attached", timeout: 30_000 });
  await page.locator("#c").screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log("ok", name);
  await context.close();
}

/** Bytes de uma rota de PDF com a sessão da página. */
async function pdfBytes(page, href) {
  const response = await page.request.get(href);
  if (response.status() !== 200) throw new Error(`${href}: ${response.status()}`);
  return response.body();
}

/** Versão em uso do modelo, lida do texto "Versão N em uso." da tela. */
async function currentVersion(page) {
  await page.goto(SETTINGS);
  const text = await page.getByText(/^Versão \d+ em uso\.$/).innerText();
  return Number(/\d+/.exec(text)[0]);
}

/** O dono troca só o modelo e salva (cria uma versão nova com os mesmos textos). */
async function saveTemplate(page, label) {
  await page.goto(SETTINGS);
  const form = page.getByRole("form", { name: "Modelo do certificado" });
  await form.locator("label").filter({ hasText: label }).click();
  await form.getByRole("button", { name: "Salvar modelo" }).click();
  await form.getByRole("status").waitFor();
}

/**
 * Logo PNG sintético (240 × 120, fundo transparente): um emblema geométrico em azul tatame, sem
 * texto (não depende de fonte instalada) e sem marca de ninguém.
 */
async function syntheticLogo() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">
  <circle cx="60" cy="60" r="48" fill="#1B3A6B"/>
  <circle cx="60" cy="60" r="30" fill="none" stroke="#FFFFFF" stroke-width="8"/>
  <rect x="124" y="34" width="100" height="16" rx="8" fill="#1B3A6B"/>
  <rect x="124" y="70" width="72" height="16" rx="8" fill="#6B3FB8"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  // Computador
  const owner = await signIn(browser, "demo.dono@beltflow.test", DESKTOP);
  const student = await studentWithCertificatesHref(owner);
  await studentCertificates(owner, "c01-ficha-certificados-dono", student);
  await shot(owner, "c02-certificados-dono", CERTIFICATES);
  await shot(owner, "c04-modelo-certificado-dono", SETTINGS);

  // PDFs: os 3 modelos (prévia da versão salva) e um certificado de verdade do seed.
  if (wanted("p")) {
    const seedVersion = await currentVersion(owner);
    await pdfFirstPage(
      browser,
      await pdfBytes(owner, `${SETTINGS}/preview?version=1`),
      "p01-pdf-modelo-classico",
    );
    await pdfFirstPage(
      browser,
      await pdfBytes(owner, `${SETTINGS}/preview?version=${seedVersion}`),
      "p02-pdf-modelo-moderno",
    );
    if (wanted("p03")) {
      await saveTemplate(owner, "Minimalista");
      const minimal = await currentVersion(owner);
      await pdfFirstPage(
        browser,
        await pdfBytes(owner, `${SETTINGS}/preview?version=${minimal}`),
        "p03-pdf-modelo-minimalista",
      );
      await saveTemplate(owner, "Moderno");
    }
    await owner.goto(`${BASE}${student}`);
    const download = owner.getByRole("link", { name: /^Baixar certificado/ }).first();
    await pdfFirstPage(
      browser,
      await pdfBytes(owner, `${BASE}${await download.getAttribute("href")}`),
      "p04-pdf-certificado-emitido",
    );
  }

  // Logo: o editor com a prévia do logo escolhido (c07) e o PDF do Clássico com logo (p05).
  if (wanted("c07") || wanted("p05")) {
    await owner.goto(SETTINGS);
    const form = owner.getByRole("form", { name: "Modelo do certificado" });
    await form.getByRole("button", { name: "Salvar modelo" }).waitFor();
    await owner.waitForLoadState("networkidle");
    await form.locator("label").filter({ hasText: "Clássico" }).click();
    await form.locator('input[type="file"][name="logo"]').setInputFiles({
      name: "logo-sintetico.png",
      mimeType: "image/png",
      buffer: await syntheticLogo(),
    });
    await form.getByRole("img", { name: "Prévia do logo" }).waitFor();
    await shot(owner, "c07-modelo-certificado-logo");
    await form.getByRole("button", { name: "Salvar modelo" }).click();
    await form.getByRole("status").filter({ hasText: "Modelo salvo." }).waitFor();
    const withLogo = await currentVersion(owner);
    await pdfFirstPage(
      browser,
      await pdfBytes(owner, `${SETTINGS}/preview?version=${withLogo}`),
      "p05-pdf-modelo-classico-com-logo",
    );
    // Volta ao Moderno, sem logo (os mesmos textos).
    await owner.goto(SETTINGS);
    const again = owner.getByRole("form", { name: "Modelo do certificado" });
    await again.getByRole("button", { name: "Salvar modelo" }).waitFor();
    await owner.waitForLoadState("networkidle");
    await again.getByRole("button", { name: "Remover logo" }).click();
    await again.locator("label").filter({ hasText: "Moderno" }).click();
    await again.getByRole("button", { name: "Salvar modelo" }).click();
    await again.getByRole("status").filter({ hasText: "Modelo salvo." }).waitFor();
  }
  await owner.context().close();

  const admin = await signIn(browser, "demo.admin@beltflow.test", DESKTOP);
  await shot(admin, "c05-modelo-certificado-admin", SETTINGS);
  await admin.context().close();

  const platform = await signIn(browser, "superadmin@beltflow.test", DESKTOP);
  await shot(platform, "c06-plataforma-certificado-nos-graus", `${BASE}/platform`);
  await platform.context().close();

  // Celular (375 px)
  const ownerM = await signIn(browser, "demo.dono@beltflow.test", MOBILE);
  await studentCertificates(ownerM, "m01-ficha-certificados-dono", student);
  await shot(ownerM, "m02-certificados-dono", CERTIFICATES);
  await shot(ownerM, "m04-modelo-certificado-dono", SETTINGS);
  await ownerM.context().close();

  const approverM = await signIn(browser, "demo.aprovador@beltflow.test", MOBILE);
  if (wanted("m03")) {
    await approverM.goto(`${BASE}${student}`);
    await approverM.getByRole("heading", { name: "Graduação", exact: true }).waitFor();
    await approverM.waitForLoadState("networkidle");
    const cancel = approverM.getByRole("button", { name: /^Cancelar certificado/ }).first();
    if ((await cancel.count()) > 0) {
      await cancel.click();
      await shot(approverM, "m03-ficha-cancelar-certificado-aprovadora");
    }
  }
  await approverM.context().close();

  const adminM = await signIn(browser, "demo.admin@beltflow.test", MOBILE);
  await shot(adminM, "m05-modelo-certificado-admin", SETTINGS);
  await adminM.context().close();

  const platformM = await signIn(browser, "superadmin@beltflow.test", MOBILE);
  await shot(platformM, "m06-plataforma-certificado-nos-graus", `${BASE}/platform`);
  await platformM.context().close();
} finally {
  await browser.close();
}
