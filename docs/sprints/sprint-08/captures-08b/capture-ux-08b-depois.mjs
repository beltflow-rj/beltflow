/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas "depois" da rodada de correção da revisão de UX da Sprint 08b (REVIEWS_08B.md, seção 3),
// em 1440x900 e 375x812, só das telas corrigidas, com os dados fictícios do seed. Contra o ambiente
// LOCAL. Os nomes terminam em "-depois" para ficar ao lado das capturas da revisão
// (capture-ux-08b.mjs), na mesma pasta.
// NÃO grava nada: os envios usam dados que o servidor recusa (inscrição sem aluno, interessado sem
// telefone nem e-mail). Os links oficiais (beltflow.test) nunca são abertos. Da raiz do repositório:
//   1. banco local com o seed (npx supabase db reset, se precisar)
//   2. npx next build && npx next start -p 3000
//   3. node docs/sprints/sprint-08/captures-08b/capture-ux-08b-depois.mjs [prefixos...]
// As observações automáticas (alvos < 44 px, ações laranja, valores mantidos) saem no fim e vão
// para capture-ux-08b-depois.txt.
import { writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-08", "captures-08b");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const APP = `${BASE}/app/academia-demo`;
const CH = `${APP}/championships`;
const PORTAL = `${BASE}/portal/academia-demo`;
const PASSWORD = "BeltFlow2026";
const ONLY = process.argv.slice(2);
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const SIZES = {
  desktop: { ...COMMON, viewport: { width: 1440, height: 900 } },
  mobile: {
    ...COMMON,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};
const ROLES = [
  ["dono", "demo.dono@beltflow.test"],
  ["professor", "demo.professor@beltflow.test"],
];
const EVENTS = {
  past: "Copa Fictícia de Inverno (seed)",
  next: "Aberto Fictício Nacional (seed)",
};
const STUDENTS = {
  lia: "c7a00000-0000-4000-8000-000000000035",
  davi: "c7a00000-0000-4000-8000-000000000036",
};
const findings = [];

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

async function shot(page, name, { fullPage = false } = {}) {
  const file = `${name}-depois`;
  if (!wanted(file)) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) findings.push(`${file}: rolagem horizontal ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${file}.png`), fullPage });
  console.log("ok", file);
}

async function elementShot(locator, name) {
  const file = `${name}-depois`;
  if (!wanted(file)) return;
  await locator.scrollIntoViewIfNeeded();
  await locator.screenshot({ path: path.join(OUT, `${file}.png`) });
  console.log("ok", file);
}

/** Alvos clicáveis menores que 44 px na área principal (links, botões, summary, selects). */
async function smallTargets(page, name) {
  const small = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll(
      "main a, main button, main summary, main select, main input:not([type=hidden]):not([type=radio]):not([type=checkbox])",
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === "hidden" || el.closest("[aria-hidden=true]")) continue;
      if (el.closest("details:not([open])") && el.tagName !== "SUMMARY") continue;
      if (r.height < 43.5 || r.width < 24) {
        const label = (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40);
        out.push(`${el.tagName.toLowerCase()} "${label}" (${Math.round(r.width)}x${Math.round(r.height)})`);
      }
    }
    return out;
  });
  findings.push(`${name}: alvos < 44px: ${small.length ? small.join("; ") : "nenhum"}`);
}

/** Quantas ações laranja (bg-action) visíveis há na página. */
async function orangeCount(page, name) {
  const n = await page.evaluate(
    () =>
      [...document.querySelectorAll("main a, main button")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && /\bbg-action\b/.test(el.className);
      }).length,
  );
  findings.push(`${name}: ações laranja visíveis = ${n}`);
}

async function step(label, fn) {
  try {
    await fn();
  } catch (error) {
    console.warn(`FALHOU ${label}: ${error.message.split("\n")[0]}`);
    findings.push(`${label}: falhou (${error.message.split("\n")[0]})`);
  }
}

async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

async function waitHydrated(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(600);
}

/** O href da ficha de um evento a partir da lista (com "Passados" para o realizado). */
async function eventHref(page, name) {
  await page.goto(`${CH}?passados=1`);
  return page
    .locator("li[data-championship-id]")
    .getByRole("link", { name, exact: false })
    .first()
    .getAttribute("href");
}

/** Topo (y) de um elemento, para conferir a ordem das seções. */
async function top(locator) {
  const box = await locator.boundingBox();
  return box ? Math.round(box.y) : null;
}

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  for (const [role, email] of ROLES) {
    const ctx = await browser.newContext(options);
    await ctx.route("https://**.beltflow.test/**", (r) => r.abort());
    const page = await signIn(ctx, email);
    const p = `${role}-${size}`;

    // UX-M5: a lista com os filtros recolhidos no celular (e abertos, para conferir).
    await step(`${p} lista`, async () => {
      await page.goto(CH);
      await shot(page, `${p}-campeonatos-lista`);
      const first = page.getByRole("region", { name: /^Próximos/ }).locator("li[data-championship-id]").first();
      findings.push(`${p}: topo do primeiro evento = ${await top(first)} px`);
      await smallTargets(page, `${p}-campeonatos-lista`);
      if (size === "mobile") {
        await page.goto(`${CH}?passados=1&uf=SP`);
        await shot(page, `${p}-campeonatos-filtros-recolhidos`);
        await page.locator("[data-filters-toggle] > summary").click();
        await page.waitForTimeout(200);
        await shot(page, `${p}-campeonatos-filtros-abertos`, { fullPage: true });
      }
    });

    const hrefs = {};
    await step(`${p} hrefs`, async () => {
      for (const [k, n] of Object.entries(EVENTS)) hrefs[k] = await eventHref(page, n);
    });

    // UX-M2, UX-M3, UX-B1, UX-B5: o realizado com os atletas primeiro e a inscrição recolhida.
    await step(`${p} ficha-realizado`, async () => {
      await page.goto(`${BASE}${hrefs.past}`);
      await waitHydrated(page);
      await shot(page, `${p}-evento-realizado`);
      await shot(page, `${p}-evento-realizado-inteira`, { fullPage: true });
      findings.push(
        `${p}: realizado, topo dos atletas = ${await top(page.getByRole("heading", { name: /^Atletas da academia/ }))}, da inscrição = ${await top(page.locator("#inscrever"))}`,
      );
      await smallTargets(page, `${p}-evento-realizado`);
      await orangeCount(page, `${p}-evento-realizado`);
    });

    // UX-M1 e UX-M6: abrir a inscrição, enviar vazia e ver o seletor com faixa e matrícula.
    await step(`${p} inscrever-erro`, async () => {
      await page.goto(`${BASE}${hrefs.past}`);
      await waitHydrated(page);
      const enroll = page.locator("details#inscrever");
      if (!(await enroll.count())) {
        findings.push(`${p}: sem a inscrição recolhida no realizado`);
        return;
      }
      await enroll.locator("summary").click();
      const form = enroll.locator("form");
      await form.getByRole("button", { name: "Inscrever aluno" }).click();
      await page.waitForTimeout(1200);
      await elementShot(enroll, `${p}-inscrever-erro-vazio`);
      const opts = await form.getByLabel("Aluno").locator("option").allInnerTexts();
      findings.push(`${p}: seletor de alunos (${opts.length - 1}): ${opts.slice(1, 5).join(" | ")}`);
      findings.push(
        `${p}: mensagem do aluno vazio = ${(await form.getByText("Escolha o aluno.").count()) ? "Escolha o aluno." : "(não achou)"}`,
      );
      await orangeCount(page, `${p}-inscrever-aberta`);
    });

    // O próximo: a inscrição primeiro (laranja); a linha que o professor não muda tem a nota.
    await step(`${p} ficha-proximo`, async () => {
      await page.goto(`${BASE}${hrefs.next}`);
      await waitHydrated(page);
      await shot(page, `${p}-evento-catalogo-proximo-inteira`, { fullPage: true });
      const notes = await page.locator("[data-entry-readonly]").count();
      findings.push(`${p}: próximo, linhas com a nota "outra turma" = ${notes}`);
      const readonly = page.locator("li[data-entry-id]").filter({ has: page.locator("[data-entry-readonly]") });
      if (await readonly.count()) await elementShot(readonly.first(), `${p}-linha-atleta-outra-turma`);
      await orangeCount(page, `${p}-evento-catalogo-proximo`);
    });

    // UX-M4: um rótulo só, sem corte.
    await step(`${p} medalhas`, async () => {
      const year = Number((await page.evaluate(() => new Date().toISOString())).slice(0, 4));
      await page.goto(`${CH}/medals?ano=${year}`);
      await shot(page, `${p}-quadro-medalhas`);
      await shot(page, `${p}-quadro-medalhas-inteira`, { fullPage: true });
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll("main h3, main dt")]
          .filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent?.trim()),
      );
      findings.push(`${p}: rótulos cortados no quadro = ${cut.length ? cut.join(", ") : "nenhum"}`);
    });

    // UX-B4: o nome do evento com cara de link na ficha do aluno.
    await step(`${p} ficha-aluno`, async () => {
      const student = role === "professor" ? STUDENTS.lia : STUDENTS.davi;
      await page.goto(`${APP}/students/${student}`);
      const sec = page.locator("#campeonatos");
      if (await sec.count()) await elementShot(sec, `${p}-ficha-aluno-secao-campeonatos`);
    });

    if (role === "dono") {
      // UX-B1 e UX-B2: a lista de prova com o link só no nome.
      await step(`${p} resultados-prova`, async () => {
        await page.goto(`${APP}/results/attendance_rate`);
        await shot(page, `${p}-resultados-prova-frequencia`);
        await smallTargets(page, `${p}-resultados-prova-frequencia`);
      });

      // UX-A1: "Novo interessado" depois de um erro (sem telefone nem e-mail; nada grava).
      await step(`${p} novo-interessado-erro`, async () => {
        await page.goto(`${APP}/leads/new`);
        await waitHydrated(page);
        await page.getByLabel("Nome de quem procurou a academia").fill("Pessoa de captura");
        const turma = page.getByLabel("Turma de interesse (opcional)");
        if ((await turma.locator("option").count()) > 1) await turma.selectOption({ index: 1 });
        await page.getByLabel("Período preferido (opcional)").selectOption({ index: 2 });
        await page.getByLabel("Como chegou").selectOption({ index: 1 });
        const read = async () => ({
          turma: await turma.inputValue(),
          periodo: await page.getByLabel("Período preferido (opcional)").inputValue(),
          origem: await page.getByLabel("Como chegou").inputValue(),
        });
        const before = await read();
        await page.getByRole("button", { name: "Cadastrar interessado" }).click();
        await page.waitForTimeout(1800);
        const after = await read();
        findings.push(
          `${p}: Novo interessado antes ${JSON.stringify(before)} depois do erro ${JSON.stringify(after)} (${JSON.stringify(before) === JSON.stringify(after) ? "mantém" : "PERDEU"})`,
        );
        await shot(page, `${p}-novo-interessado-erro-inteira`, { fullPage: true });
      });
    }

    await ctx.close();
  }

  // UX-B3: o portal com um cartão por evento.
  await step(`portal-${size}`, async () => {
    const ctx = await browser.newContext(options);
    await ctx.route("https://**.beltflow.test/**", (r) => r.abort());
    let page = await signIn(ctx, "demo.aluno@beltflow.test");
    await page.goto(`${PORTAL}/campeonatos`);
    await shot(page, `aluno-${size}-portal-campeonatos-inteira`, { fullPage: true });
    findings.push(
      `aluno-${size}: cartões de "${EVENTS.past}" no portal = ${await page.getByRole("heading", { name: EVENTS.past, level: 2 }).count()}`,
    );
    await smallTargets(page, `aluno-${size}-portal-campeonatos`);
    await ctx.close();

    const ctx2 = await browser.newContext(options);
    await ctx2.route("https://**.beltflow.test/**", (r) => r.abort());
    page = await signIn(ctx2, "demo.responsavel@beltflow.test");
    await page.goto(`${PORTAL}/campeonatos?aluno=${STUDENTS.lia}`);
    await shot(page, `responsavel-${size}-portal-campeonatos-lia`, { fullPage: true });
    await ctx2.close();
  });
}

await browser.close();
const report = ["--- Observações automáticas (depois) ---", ...findings].join("\n");
console.log(`\n${report}`);
if (ONLY.length === 0) {
  writeFileSync(path.join(OUT, "capture-ux-08b-depois.txt"), `${report}\n`, "utf8");
}
