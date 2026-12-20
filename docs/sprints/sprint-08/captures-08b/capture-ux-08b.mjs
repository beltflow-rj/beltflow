/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas da revisão de UX da Sprint 08b (Campeonatos), em 1440x900 e 375x812, com os dados
// fictícios do seed, para cada papel da Academia Demo, o portal (aluno e responsável) e o catálogo
// da plataforma. Contra o ambiente LOCAL.
// NÃO grava nada: os envios de formulário usam dados inválidos que o servidor recusa (inscrição
// sem aluno, peso medido "76 kg", evento com link http://, interessado sem o aviso de dados, aluno
// sem nome). Os links oficiais (beltflow.test) nunca são abertos. Como usar, da raiz do repositório:
//   1. banco local com o seed (npm run db:reset, se precisar)
//   2. npx next build && npx next start -p 3000
//   3. node docs/sprints/sprint-08/captures-08b/capture-ux-08b.mjs [prefixos...]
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
  ["admin", "demo.admin@beltflow.test"],
  ["professor", "demo.professor@beltflow.test"],
  ["financeiro", "demo.financeiro@beltflow.test"],
  ["aprovador", "demo.aprovador@beltflow.test"],
];
const EVENTS = {
  past: "Copa Fictícia de Inverno (seed)",
  next: "Aberto Fictício Nacional (seed)",
  stale: "Pan Fictício das Américas (seed)",
  local: "Festival Interno da Academia Demo (seed)",
};
const STUDENTS = {
  lia: "c7a00000-0000-4000-8000-000000000035",
  davi: "c7a00000-0000-4000-8000-000000000036",
  caio: "c7a00000-0000-4000-8000-000000000038",
};
const findings = [];

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

async function shot(page, name, { fullPage = false, clip } = {}) {
  if (!wanted(name)) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) {
    console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
    findings.push(`${name}: rolagem horizontal ${overflow}px`);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, clip });
  console.log("ok", name);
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
        const label = (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || "").trim().replace(/\s+/g, " ").slice(0, 40);
        out.push(`${el.tagName.toLowerCase()} "${label}" (${Math.round(r.width)}x${Math.round(r.height)})`);
      }
    }
    return out;
  });
  if (small.length) findings.push(`${name}: alvos < 44px: ${small.join("; ")}`);
}

/** Quantas ações laranja (bg-action) visíveis há na página. */
async function orangeCount(page, name) {
  const n = await page.evaluate(() =>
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

/** O href da ficha de um evento a partir da lista (com "Passados" para o realizado). */
async function eventHref(page, name) {
  await page.goto(`${CH}?passados=1`);
  const link = page
    .locator("li[data-championship-id]")
    .getByRole("link", { name, exact: false })
    .first();
  return link.getAttribute("href");
}

async function waitHydrated(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(600);
}

async function menu(page, size, name) {
  if (size === "desktop") {
    const nav = page.locator("aside").first();
    const box = await nav.boundingBox();
    await shot(page, name, box ? { clip: { x: 0, y: 0, width: Math.min(box.width + 8, 400), height: 900 } } : {});
  } else {
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.waitForTimeout(400);
    await shot(page, name);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
}

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  for (const [role, email] of ROLES) {
    const ctx = await browser.newContext(options);
    // Nada sai para o domínio de teste dos links oficiais.
    await ctx.route("https://**.beltflow.test/**", (r) => r.abort());
    const page = await signIn(ctx, email);
    const p = `${role}-${size}`;
    const team = role !== "financeiro";
    const manager = role === "dono" || role === "admin";

    await step(`${p} menu`, async () => {
      await page.goto(APP);
      await menu(page, size, `${p}-menu`);
    });

    await step(`${p} lista`, async () => {
      const r = await page.goto(CH);
      if (!team) findings.push(`${p}: /championships status ${r?.status()}`);
      await shot(page, `${p}-campeonatos-lista`);
      if (!team) return;
      await shot(page, `${p}-campeonatos-lista-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-campeonatos-lista`);
      await orangeCount(page, `${p}-campeonatos-lista`);
    });
    if (!team) {
      await step(`${p} medalhas-404`, async () => {
        const r = await page.goto(`${CH}/medals`);
        findings.push(`${p}: /championships/medals status ${r?.status()}`);
      });
      await step(`${p} ficha-aluno`, async () => {
        await page.goto(`${APP}/students/${STUDENTS.lia}`);
        findings.push(`${p}: seção #campeonatos na ficha = ${await page.locator("#campeonatos").count()}`);
      });
      await ctx.close();
      continue;
    }

    if (role === "dono" || role === "professor") {
      await step(`${p} filtros`, async () => {
        await page.goto(`${CH}?uf=PR`);
        await shot(page, `${p}-campeonatos-filtro-uf`, { fullPage: size === "mobile" });
        await page.goto(`${CH}?organizador=cbjj`);
        await shot(page, `${p}-campeonatos-filtro-organizador`);
        await page.goto(`${CH}?uf=AC`);
        await shot(page, `${p}-campeonatos-filtro-vazio`);
        await page.goto(`${CH}?passados=1`);
        const past = page.getByRole("region", { name: /^Passados/ });
        if (await past.count()) await past.scrollIntoViewIfNeeded();
        await shot(page, `${p}-campeonatos-passados`);
        await shot(page, `${p}-campeonatos-passados-inteira`, { fullPage: true });
      });
      await step(`${p} conferencia-vencida`, async () => {
        await page.goto(CH);
        const card = page
          .locator("li[data-championship-id]")
          .filter({ has: page.getByRole("link", { name: EVENTS.stale }) })
          .first();
        await card.scrollIntoViewIfNeeded();
        await card.screenshot({ path: path.join(OUT, `${p}-cartao-conferencia-vencida.png`) });
        const fresh = page
          .locator("li[data-championship-id]")
          .filter({ has: page.getByRole("link", { name: EVENTS.next }) })
          .first();
        await fresh.screenshot({ path: path.join(OUT, `${p}-cartao-conferido-recente.png`) });
        const local = page
          .locator("li[data-championship-id]")
          .filter({ has: page.getByRole("link", { name: EVENTS.local }) })
          .first();
        await local.screenshot({ path: path.join(OUT, `${p}-cartao-evento-da-academia.png`) });
        console.log("ok cartões", p);
      });
    }

    // Fichas dos eventos: o realizado (com resultados), o próximo do catálogo e o da academia.
    const hrefs = {};
    await step(`${p} hrefs`, async () => {
      for (const [k, n] of Object.entries(EVENTS)) hrefs[k] = await eventHref(page, n);
    });
    await step(`${p} ficha-realizado`, async () => {
      await page.goto(`${BASE}${hrefs.past}`);
      await shot(page, `${p}-evento-realizado`);
      await shot(page, `${p}-evento-realizado-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-evento-realizado`);
      await orangeCount(page, `${p}-evento-realizado`);
    });
    await step(`${p} ficha-proximo`, async () => {
      await page.goto(`${BASE}${hrefs.next}`);
      await shot(page, `${p}-evento-catalogo-proximo`);
      await shot(page, `${p}-evento-catalogo-proximo-inteira`, { fullPage: true });
    });
    if (role === "dono" || role === "professor" || role === "aprovador") {
      await step(`${p} ficha-local`, async () => {
        await page.goto(`${BASE}${hrefs.local}`);
        await shot(page, `${p}-evento-da-academia-inteira`, { fullPage: true });
      });
    }

    // Inscrever com erro (nada grava): vazio, depois aluno escolhido com "76 kg".
    if (role === "dono" || role === "professor") {
      await step(`${p} inscrever-erro`, async () => {
        await page.goto(`${BASE}${hrefs.past}`);
        await waitHydrated(page);
        const form = page.locator("#inscrever");
        if (!(await form.count())) {
          findings.push(`${p}: sem #inscrever na ficha do realizado`);
          return;
        }
        await form.scrollIntoViewIfNeeded();
        await shot(page, `${p}-inscrever-formulario`);
        await form.getByRole("button", { name: "Inscrever aluno" }).click();
        await page.waitForTimeout(1200);
        await form.scrollIntoViewIfNeeded();
        await shot(page, `${p}-inscrever-erro-vazio`);
        const opts = await form.getByLabel("Aluno").locator("option").allInnerTexts();
        findings.push(`${p}: alunos no seletor (${opts.length - 1}): ${opts.slice(1, 8).join(", ")}${opts.length > 8 ? "…" : ""}`);
        await form.getByLabel("Aluno").selectOption({ index: 1 });
        const beltAuto = await form.getByLabel("Faixa").inputValue();
        findings.push(`${p}: faixa preenchida ao escolher o aluno = "${beltAuto}"`);
        await form.getByLabel("Divisão de idade").selectOption({ label: "Adulto" });
        await form.getByLabel("Categoria de peso").fill("76 kg");
        await form.getByLabel("Situação").selectOption({ label: "Confirmado" });
        await form.getByRole("button", { name: "Inscrever aluno" }).click();
        await page.waitForTimeout(1500);
        const kept = {
          aluno: await form.getByLabel("Aluno").inputValue(),
          faixa: await form.getByLabel("Faixa").inputValue(),
          idade: await form.getByLabel("Divisão de idade").inputValue(),
          situacao: await form.getByLabel("Situação").inputValue(),
          peso: await form.getByLabel("Categoria de peso").inputValue(),
        };
        findings.push(`${p}: inscrição depois do erro "76 kg" mantém ${JSON.stringify(kept)}`);
        await form.scrollIntoViewIfNeeded();
        await shot(page, `${p}-inscrever-erro-peso-medido`);
      });
      await step(`${p} registrar-resultado`, async () => {
        await page.goto(`${BASE}${hrefs.past}`);
        await waitHydrated(page);
        const row = page.locator("li[data-entry-id]").filter({ has: page.locator("summary") }).first();
        if (!(await row.count())) {
          findings.push(`${p}: nenhuma linha de atleta com controles no realizado`);
          return;
        }
        const summary = row.locator("summary").filter({ hasText: /resultado/ }).first();
        await summary.click();
        await page.waitForTimeout(300);
        await row.scrollIntoViewIfNeeded();
        await shot(page, `${p}-resultado-aberto`);
        await row.screenshot({ path: path.join(OUT, `${p}-linha-atleta-resultado-aberto.png`) });
        await smallTargets(page, `${p}-resultado-aberto`);
      });
      await step(`${p} proximo-sem-resultado`, async () => {
        await page.goto(`${BASE}${hrefs.next}`);
        const rows = page.locator("li[data-entry-id]");
        findings.push(`${p}: atletas visíveis no próximo = ${await rows.count()}; com controles = ${await rows.filter({ has: page.locator("summary") }).count()}`);
      });
    }

    await step(`${p} medalhas`, async () => {
      await page.goto(`${CH}/medals`);
      await shot(page, `${p}-quadro-medalhas`);
      await shot(page, `${p}-quadro-medalhas-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-quadro-medalhas`);
      if (role === "dono") {
        await page.goto(`${CH}/medals?ano=2019`);
        await shot(page, `${p}-quadro-medalhas-ano-vazio`);
      }
    });

    if (manager) {
      await step(`${p} novo-evento`, async () => {
        await page.goto(`${CH}/new`);
        await shot(page, `${p}-novo-evento`);
        await shot(page, `${p}-novo-evento-inteira`, { fullPage: true });
        await smallTargets(page, `${p}-novo-evento`);
        if (role !== "dono") return;
        await waitHydrated(page);
        await page.getByLabel("Nome do evento").fill("Copa de captura (não grava)");
        await page.getByLabel("Organizador").selectOption({ label: "Federação estadual" });
        await page.waitForTimeout(200);
        const fed = page.getByLabel("UF da federação");
        if (await fed.count()) await fed.selectOption("SP");
        await page.getByLabel("Cidade").fill("Santos");
        await page.getByLabel("UF", { exact: true }).selectOption("SP");
        await page.getByLabel("Situação").selectOption({ index: 1 }).catch(() => {});
        await page.getByLabel("Link do site oficial").fill("http://copa.beltflow.test");
        await page.getByRole("button", { name: "Cadastrar evento" }).click();
        await page.waitForTimeout(1500);
        const kept = {
          organizador: await page.getByLabel("Organizador").inputValue(),
          ufFederacao: (await fed.count()) ? await fed.inputValue() : "(sumiu)",
          uf: await page.getByLabel("UF", { exact: true }).inputValue(),
          situacao: await page.getByLabel("Situação").inputValue(),
        };
        findings.push(`${p}: novo evento depois do erro (http e sem início) mantém ${JSON.stringify(kept)}`);
        await shot(page, `${p}-novo-evento-erro`);
        await shot(page, `${p}-novo-evento-erro-inteira`, { fullPage: true });
      });
      await step(`${p} editar-evento`, async () => {
        await page.goto(`${BASE}${hrefs.local}/edit`);
        await shot(page, `${p}-editar-evento-inteira`, { fullPage: true });
      });
    } else {
      await step(`${p} novo-evento-404`, async () => {
        const r = await page.goto(`${CH}/new`);
        findings.push(`${p}: /championships/new status ${r?.status()}`);
      });
    }

    await step(`${p} ficha-aluno`, async () => {
      const student = role === "professor" ? STUDENTS.lia : STUDENTS.davi;
      await page.goto(`${APP}/students/${student}`);
      const sec = page.locator("#campeonatos");
      if (await sec.count()) {
        await sec.scrollIntoViewIfNeeded();
        await shot(page, `${p}-ficha-aluno-campeonatos`);
        await sec.screenshot({ path: path.join(OUT, `${p}-ficha-aluno-secao-campeonatos.png`) });
      } else findings.push(`${p}: sem #campeonatos na ficha de ${student}`);
      if (role === "dono") {
        await page.goto(`${APP}/students/${STUDENTS.caio}`);
        const s2 = page.locator("#campeonatos");
        if (await s2.count()) {
          await s2.scrollIntoViewIfNeeded();
          await s2.screenshot({ path: path.join(OUT, `${p}-ficha-aluno-secao-campeonatos-caio.png`) });
        }
      }
    });

    if (manager) {
      await step(`${p} resultados-prova`, async () => {
        await page.goto(`${APP}/results/attendance_rate`);
        await shot(page, `${p}-resultados-prova-frequencia`);
        await smallTargets(page, `${p}-resultados-prova-frequencia`);
        await page.goto(`${APP}/results/delinquency_rate`);
        await shot(page, `${p}-resultados-prova-inadimplencia`, { fullPage: true });
        const link = page.locator("main a[href*='/students/']").first();
        findings.push(`${p}: links para ficha na lista de prova (inadimplência) = ${await page.locator("main a[href*='/students/']").count()}`);
        if (role === "dono" && (await link.count())) {
          await link.click();
          await page.waitForURL(/\/students\//);
          await shot(page, `${p}-resultados-prova-abriu-ficha`);
        }
      });
    }

    // Formulários antigos depois de erro de validação (nada grava).
    if (role === "dono") {
      await step(`${p} novo-interessado-erro`, async () => {
        await page.goto(`${APP}/leads/new`);
        await waitHydrated(page);
        await page.getByLabel("Nome de quem procurou a academia").fill("Pessoa de captura");
        await page.getByLabel("Telefone (WhatsApp)").fill("11988887777");
        const turma = page.getByLabel("Turma de interesse (opcional)");
        const nOpts = await turma.locator("option").count();
        if (nOpts > 1) await turma.selectOption({ index: 1 });
        await page.getByLabel("Período preferido (opcional)").selectOption({ index: 2 });
        await page.getByLabel("Como chegou").selectOption({ index: 1 });
        const before = {
          turma: await turma.inputValue(),
          periodo: await page.getByLabel("Período preferido (opcional)").inputValue(),
          origem: await page.getByLabel("Como chegou").inputValue(),
        };
        // Sem marcar "Avisei a pessoa sobre o uso dos dados": recusado, nada grava.
        await page.getByRole("button", { name: "Cadastrar interessado" }).click();
        await page.waitForTimeout(1800);
        const after = {
          turma: await turma.inputValue(),
          periodo: await page.getByLabel("Período preferido (opcional)").inputValue(),
          origem: await page.getByLabel("Como chegou").inputValue(),
          nome: await page.getByLabel("Nome de quem procurou a academia").inputValue(),
        };
        findings.push(`${p}: Novo interessado antes ${JSON.stringify(before)} depois do erro ${JSON.stringify(after)}`);
        await shot(page, `${p}-novo-interessado-erro-inteira`, { fullPage: true });
      });
      await step(`${p} novo-aluno-erro`, async () => {
        await page.goto(`${APP}/students/new`);
        await waitHydrated(page);
        const selects = page.locator("main form select");
        const n = await selects.count();
        const before = {};
        for (let i = 0; i < n; i++) {
          const s = selects.nth(i);
          const c = await s.locator("option").count();
          if (c > 1) await s.selectOption({ index: c - 1 }).catch(() => {});
          before[(await s.getAttribute("name")) ?? i] = await s.inputValue();
        }
        // Sem nome: recusado, nada grava.
        const submit = page.locator("main form button[type=submit]").last();
        await submit.click();
        await page.waitForTimeout(1800);
        const after = {};
        for (let i = 0; i < n; i++) {
          const s = selects.nth(i);
          after[(await s.getAttribute("name")) ?? i] = await s.inputValue();
        }
        findings.push(`${p}: Novo aluno selects antes ${JSON.stringify(before)} depois do erro ${JSON.stringify(after)}`);
        await shot(page, `${p}-novo-aluno-erro-inteira`, { fullPage: true });
      });
    }

    await ctx.close();
  }

  // Portal: aluna adulta (Bia) e responsável conferido (Davi e Lia).
  await step(`portal-${size}`, async () => {
    const ctx = await browser.newContext(options);
    await ctx.route("https://**.beltflow.test/**", (r) => r.abort());
    let page = await signIn(ctx, "demo.aluno@beltflow.test");
    await page.goto(PORTAL);
    await shot(page, `aluno-${size}-portal-inicio`);
    await page.goto(`${PORTAL}/campeonatos`);
    await shot(page, `aluno-${size}-portal-campeonatos`);
    await shot(page, `aluno-${size}-portal-campeonatos-inteira`, { fullPage: true });
    await smallTargets(page, `aluno-${size}-portal-campeonatos`);
    await ctx.close();

    const ctx2 = await browser.newContext(options);
    await ctx2.route("https://**.beltflow.test/**", (r) => r.abort());
    page = await signIn(ctx2, "demo.responsavel@beltflow.test");
    await page.goto(`${PORTAL}/campeonatos`);
    await shot(page, `responsavel-${size}-portal-campeonatos-padrao`, { fullPage: true });
    await page.goto(`${PORTAL}/campeonatos?aluno=${STUDENTS.davi}`);
    await shot(page, `responsavel-${size}-portal-campeonatos-davi`, { fullPage: true });
    await page.goto(`${PORTAL}/campeonatos?aluno=${STUDENTS.lia}`);
    await shot(page, `responsavel-${size}-portal-campeonatos-lia`, { fullPage: true });
    await smallTargets(page, `responsavel-${size}-portal-campeonatos-lia`);
    await ctx2.close();
  });

  // Catálogo da plataforma (Super Admin).
  await step(`plataforma-${size}`, async () => {
    const ctx = await browser.newContext(options);
    const page = await signIn(ctx, "superadmin@beltflow.test");
    await page.goto(`${BASE}/platform`);
    await shot(page, `superadmin-${size}-plataforma`);
    await page.goto(`${BASE}/platform/championships`);
    await shot(page, `superadmin-${size}-catalogo-lista`);
    await shot(page, `superadmin-${size}-catalogo-lista-inteira`, { fullPage: true });
    await smallTargets(page, `superadmin-${size}-catalogo-lista`);
    await orangeCount(page, `superadmin-${size}-catalogo-lista`);
    await page.goto(`${BASE}/platform/championships/new`);
    await shot(page, `superadmin-${size}-catalogo-novo-inteira`, { fullPage: true });
    await page.goto(`${BASE}/platform/championships`);
    const edit = page.getByRole("link", { name: /: editar/ }).first();
    if (await edit.count()) {
      await edit.click();
      await page.waitForURL(/platform\/championships\/[0-9a-f-]{36}/);
      await shot(page, `superadmin-${size}-catalogo-editar-inteira`, { fullPage: true });
    }
    await ctx.close();
  });
}

await browser.close();
console.log("\n--- Observações automáticas ---");
for (const f of findings) console.log(f);
