/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas da revisão de UX da Sprint 10a (pronto para o piloto), em 1440x900 e 375x812, com os
// dados fictícios do seed. Contra o ambiente LOCAL (http://localhost:3000), com o app já no ar.
//
// O que grava (dados sintéticos, como a revisão pede):
//   - uma academia nova "Academia Meio Caminho UX <id>" (a Super Admin cria pela função da
//     plataforma, como o E2E faz; o dono aceita o convite). Nela: duas importações por tamanho de
//     tela (uma com colunas de outros nomes, outra com todos os tipos de linha), uma turma com
//     horário (para os primeiros passos ficarem pela metade), exportações (até passar do limite de
//     3 por hora) e mensagens no "Fale com a BeltFlow", que a plataforma marca como vista e resolvida;
//   - na Academia Suspensa do seed: uma exportação e uma mensagem (a academia é dela; nada mais).
// A Academia Começo só é olhada. A Academia Demo só é olhada (nenhuma gravação).
//
// Fases (argumento): papeis | importar | exportar | mensagem | plataforma | suspensa | erro.
// Sem argumento, roda todas. A academia nova é criada uma vez por execução (fases importar,
// exportar, mensagem e plataforma usam a mesma).
// Como usar, da raiz do repositório:
//   node docs/sprints/sprint-10/captures-10a/capture-ux-10a.mjs [fase ...]
import { readFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-10", "captures-10a");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const MAILPIT = "http://127.0.0.1:55324";
const PASSWORD = "BeltFlow2026";
const PHASES = process.argv.slice(2);
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true };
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
const DEMO = "academia-demo";
const COMECO = "academia-comeco";
const SUSPENSA = "academia-suspensa";
const findings = [];
const run = (phase) => PHASES.length === 0 || PHASES.includes(phase);

// ---------------------------------------------------------------- ambiente e academia nova

function env() {
  const out = {};
  for (const line of readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  const url = out.NEXT_PUBLIC_SUPABASE_URL;
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("Só no Supabase local.");
  return { url, key: out.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
}

function anon() {
  const { url, key } = env();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function clientAs(email) {
  const client = anon();
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return client;
}

async function confirmationLink(to) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const id = (await res.json()).messages?.[0]?.ID;
    if (id) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const link = msg.Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S+/)?.[0];
      if (link) return link.replace(/[)\]>]+$/, "");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`e-mail para ${to} não chegou`);
}

let academyPromise = null;
/** A academia nova da revisão (criada uma vez por execução). */
function reviewAcademy() {
  academyPromise ??= (async () => {
    const id = `${Date.now().toString(36)}`;
    const slug = `meio-caminho-ux-${id}`;
    const name = `Academia Meio Caminho UX ${id}`;
    const ownerEmail = `ux10a-dono-${id}@beltflow.test`;
    const platform = await clientAs("superadmin@beltflow.test");
    const created = await platform.rpc("create_academy", {
      p_name: name,
      p_slug: slug,
      p_owner_email: ownerEmail,
    });
    if (created.error) throw new Error(created.error.message);
    const { academy_id: academyId, invitation_token: token } = created.data[0];
    const signUp = await anon().auth.signUp({
      email: ownerEmail,
      password: PASSWORD,
      options: { data: { full_name: "Mestre Paulo Meio Caminho (fictício)" } },
    });
    if (signUp.error) throw new Error(signUp.error.message);
    await fetch(await confirmationLink(ownerEmail), { redirect: "manual" });
    const owner = await clientAs(ownerEmail);
    const accepted = await owner.rpc("accept_invitation", { p_token: token });
    if (accepted.error) throw new Error(accepted.error.message);
    console.log("academia da revisão:", slug, ownerEmail);
    return { academyId, slug, name, ownerEmail };
  })();
  return academyPromise;
}

// ---------------------------------------------------------------- planilhas sintéticas

const HEADER = [
  "Nome completo",
  "Data de nascimento",
  "E-mail",
  "Telefone",
  "Data de matrícula",
  "Situação",
  "Faixa",
  "Grau",
  "Nome do responsável",
  "E-mail do responsável",
  "Telefone do responsável",
  "Parentesco",
];
const toCsv = (rows) =>
  "\uFEFF" +
  rows
    .map((r) => r.map((v) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(";"))
    .join("\r\n") +
  "\r\n";

/** A planilha "de outro sistema": colunas com outros nomes, para a etapa de ligar colunas. */
function otherSystemCsv(tag) {
  return toCsv([
    ["Aluno", "Nascido em", "Celular", "Graduação"],
    [`Aluno Já Cadastrado ${tag} (fictício)`, "12/12/1992", "(21) 98888-0000", "Branca"],
  ]);
}

/** A planilha do modelo com todos os tipos de linha da prévia. */
function allKindsCsv(tag) {
  const y = new Date().getFullYear();
  return toCsv([
    HEADER,
    [`Rafael Teixeira ${tag} (fictício)`, "10/05/1990", "", "(21) 97777-1111", "01/03/2024", "Ativo", "Azul", "2", "", "", "", ""],
    [`Bia Lopes ${tag} (fictícia)`, `15/03/${y - 10}`, "", "", "", "Ativo", "Cinza e branca", "1", `Carla Lopes ${tag} (fictícia)`, `carla.${tag}@exemplo.test`, "(21) 99999-0000", "Mãe"],
    [`Davi Souza ${tag} (fictício)`, `20/07/${y - 9}`, "", "", "", "Ativo", "", "", "", "", "", ""],
    [`Data Errada ${tag} (fictício)`, "31/02/2000", "", "", "", "Ativo", "", "", "", "", "", ""],
    [`Faixa Errada ${tag} (fictício)`, "02/02/1988", "", "", "", "Ativo", "Roxa clara", "", "", "", "", ""],
    [`Email Errado ${tag} (fictício)`, "03/03/1987", "email-sem-arroba", "", "", "Ativo", "", "", "", "", "", ""],
    [`Grau Demais ${tag} (fictício)`, "04/04/1986", "", "", "", "Ativo", "Marrom", "9", "", "", "", ""],
    [`Rafael Teixeira ${tag} (fictício)`, "10/05/1990", "", "", "", "Ativo", "Azul", "2", "", "", "", ""],
    [`Aluno Já Cadastrado ${tag} (fictício)`, "12/12/1992", "", "", "", "Ativo", "", "", "", "", "", ""],
    [`Sem Data ${tag} (fictício)`, "", "", "", "", "Experimental", "", "", "", "", "", ""],
  ]);
}

// ---------------------------------------------------------------- auxiliares de tela

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
}

/** Alvos clicáveis menores que 44 px, ações laranja e travessões na tela (vão para o resumo). */
async function audit(page, name) {
  const r = await page.evaluate(() => {
    const scope = [...document.querySelectorAll("main, [role=dialog]")];
    const small = [];
    const orange = [];
    for (const root of scope)
      for (const el of root.querySelectorAll(
        "a, button, summary, select, input:not([type=hidden]):not([type=radio]):not([type=checkbox]), textarea, label:has(input[type=radio]), label:has(input[type=checkbox])",
      )) {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (getComputedStyle(el).visibility === "hidden" || el.closest("[aria-hidden=true],[hidden]")) continue;
        const label = (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40);
        if (b.height < 43.5 || b.width < 24)
          small.push(`${el.tagName.toLowerCase()} "${label}" (${Math.round(b.width)}x${Math.round(b.height)})`);
        if (/\bbg-action\b/.test(String(el.className))) orange.push(label);
      }
    const text = document.body.innerText;
    const dashes = [...text.matchAll(/.{0,40}\s[—–]\s.{0,40}/g)].map((m) => m[0]);
    return { small, orange: [...new Set(orange)], dashes };
  });
  if (r.small.length) findings.push(`${name}: alvos < 44px: ${r.small.join("; ")}`);
  findings.push(`${name}: laranja = ${r.orange.length} (${r.orange.join(" | ")})`);
  if (r.dashes.length) findings.push(`${name}: travessão: ${r.dashes.join(" || ")}`);
}

async function shot(page, name, { fullPage = false, check = true } = {}) {
  await settle(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) findings.push(`${name}: rolagem horizontal ${overflow}px`);
  if (check) await audit(page, name);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

async function step(label, fn) {
  try {
    await fn();
  } catch (error) {
    console.warn(`FALHOU ${label}: ${error.message.split("\n")[0]}`);
    findings.push(`${label}: falhou (${error.message.split("\n")[0]})`);
  }
}

async function hydrated(locator) {
  for (let i = 0; i < 40; i++) {
    const ok = await locator
      .evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$")))
      .catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function signIn(browser, size, email) {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return { context, page };
}

async function goto(page, url) {
  const res = await page.goto(`${BASE}${url}`);
  await settle(page);
  return res?.status() ?? 0;
}

/** Abre a folha do "Fale com a BeltFlow" (no celular, pelo menu). */
async function openSupport(page) {
  const trigger = page.getByRole("button", { name: "Fale com a BeltFlow" });
  if (!(await trigger.isVisible())) {
    const menu = page.getByRole("button", { name: "Abrir menu" });
    await hydrated(menu);
    await menu.click();
  }
  await trigger.waitFor();
  await hydrated(trigger);
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Fale com a BeltFlow" });
  await sheet.waitFor();
  await page.waitForTimeout(400);
  return sheet;
}

async function openMenu(page) {
  const menu = page.getByRole("button", { name: "Abrir menu" });
  await hydrated(menu);
  await menu.click();
  await page.getByRole("dialog").first().waitFor();
  await page.waitForTimeout(400);
}

/** Etapa 1: escolhe o arquivo, marca a ciência (quando pedido) e envia. */
async function uploadCsv(page, csv, fileName, { consent = true } = {}) {
  const input = page.getByLabel("Arquivo da planilha (.csv)");
  await input.waitFor();
  const submit = page.getByRole("button", { name: "Conferir a planilha" }).first();
  await hydrated(submit);
  await input.setInputFiles({ name: fileName, mimeType: "text/csv", buffer: Buffer.from(csv) });
  const notice = page.getByRole("checkbox", { name: /Confirmo que o aluno/ });
  if (consent && !(await notice.isChecked())) await notice.check();
  await submit.click();
}

const preview = (page) =>
  page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "3. Conferir e importar", exact: true }) });

// ---------------------------------------------------------------- fases

/** Primeiros passos (Começo, só olhar), lista de alunos, menu e o que cada papel vê. */
async function phasePapeis(browser) {
  for (const size of ["desktop", "mobile"]) {
    await step(`comeco ${size}`, async () => {
      const { context, page } = await signIn(browser, size, "nova.dono@beltflow.test");
      await goto(page, `/app/${COMECO}`);
      await shot(page, `comeco-dono-${size}-01-inicio`);
      await shot(page, `comeco-dono-${size}-01-inicio-inteira`, { fullPage: true, check: false });
      await goto(page, `/app/${COMECO}/students`);
      await shot(page, `comeco-dono-${size}-02-alunos-vazio`);
      await context.close();
    });

    for (const role of ["dono", "admin", "professor", "financeiro"]) {
      await step(`demo ${role} ${size}`, async () => {
        const { context, page } = await signIn(browser, size, `demo.${role}@beltflow.test`);
        await goto(page, `/app/${DEMO}`);
        await shot(page, `demo-${role}-${size}-01-inicio`);
        if (size === "mobile") {
          await openMenu(page);
          await shot(page, `demo-${role}-${size}-02-menu`);
          await page.keyboard.press("Escape");
        }
        const st = await goto(page, `/app/${DEMO}/students`);
        await shot(page, `demo-${role}-${size}-03-alunos${st === 404 ? "-404" : ""}`);
        const si = await goto(page, `/app/${DEMO}/students/import`);
        await shot(page, `demo-${role}-${size}-04-importar${si === 404 ? "-404" : ""}`);
        const ss = await goto(page, `/app/${DEMO}/settings`);
        if (ss !== 404) await shot(page, `demo-${role}-${size}-05-configuracoes`, { fullPage: true });
        const se = await goto(page, `/app/${DEMO}/settings/export`);
        await shot(page, `demo-${role}-${size}-06-exportar${se === 404 ? "-404" : ""}`);
        await goto(page, `/app/${DEMO}`);
        await openSupport(page);
        await shot(page, `demo-${role}-${size}-07-fale-conosco`);
        await context.close();
      });
    }
  }
}

/** Importação na academia nova: envio, erro sem ciência, ligar colunas, prévia, resultado. */
async function phaseImportar(browser) {
  const academy = await reviewAcademy();
  for (const size of ["desktop", "mobile"]) {
    const tag = size === "desktop" ? "PC" : "Cel";
    await step(`importar ${size}`, async () => {
      const { context, page } = await signIn(browser, size, academy.ownerEmail);
      if (size === "desktop") {
        await goto(page, `/app/${academy.slug}`);
        await shot(page, `meio-dono-${size}-00-inicio-antes`);
      }
      await goto(page, `/app/${academy.slug}/students`);
      await shot(page, `import-${size}-01-alunos-vazio`);
      await page.getByRole("link", { name: "Importar planilha" }).first().click();
      await settle(page);
      await shot(page, `import-${size}-02-envio`);
      await shot(page, `import-${size}-02-envio-inteira`, { fullPage: true, check: false });

      // Sem arquivo e sem ciência.
      const submit = page.getByRole("button", { name: "Conferir a planilha" }).first();
      await hydrated(submit);
      await submit.click();
      await shot(page, `import-${size}-03-sem-arquivo`);
      // Com arquivo, sem a ciência.
      await uploadCsv(page, otherSystemCsv(tag), "planilha-outro-sistema.csv", { consent: false });
      await page.getByRole("alert").first().waitFor().catch(() => {});
      await shot(page, `import-${size}-04-sem-ciencia`);

      // Colunas com outros nomes: ligar.
      await uploadCsv(page, otherSystemCsv(tag), "planilha-outro-sistema.csv");
      const mapping = page.getByRole("heading", { name: "2. Ligar as colunas" });
      await mapping.waitFor();
      await shot(page, `import-${size}-05-ligar-colunas`);
      await shot(page, `import-${size}-05-ligar-colunas-inteira`, { fullPage: true, check: false });
      await page.getByLabel("Data de nascimento (obrigatório)").selectOption({ label: "Nascido em" }).catch(async () => {
        await page.getByLabel("Data de nascimento (obrigatório)").selectOption("1");
      });
      await page.getByRole("button", { name: "Conferir a planilha" }).last().click();
      await preview(page).waitFor();
      await shot(page, `import-${size}-06-previa-um-aluno`, { fullPage: true });
      await preview(page).getByRole("button", { name: /^Importar \d/ }).click();
      await page.getByRole("region", { name: "Resultado da importação" }).waitFor();
      await shot(page, `import-${size}-07-resultado-um-aluno`);

      // A planilha com todos os tipos de linha.
      await page.getByRole("button", { name: "Importar outra planilha" }).first().click().catch(async () => {
        await goto(page, `/app/${academy.slug}/students/import`);
      });
      await settle(page);
      await uploadCsv(page, allKindsCsv(tag), "alunos-academia.csv");
      await preview(page).waitFor();
      await page.locator("[data-import-summary]").scrollIntoViewIfNeeded();
      await shot(page, `import-${size}-08-previa`);
      await shot(page, `import-${size}-08-previa-inteira`, { fullPage: true, check: false });
      await step(`filtro com erro ${size}`, async () => {
        await preview(page).getByRole("button", { name: /^Com erro/ }).click();
        await shot(page, `import-${size}-09-previa-com-erro`, { fullPage: true, check: false });
        await preview(page).getByRole("button", { name: /^Todas/ }).click();
      });
      const confirm = preview(page).getByRole("button", { name: /^Importar \d/ });
      await confirm.scrollIntoViewIfNeeded();
      await shot(page, `import-${size}-10-botao-importar`);
      await confirm.click();
      await page.getByRole("region", { name: "Resultado da importação" }).waitFor();
      await shot(page, `import-${size}-11-resultado`);
      await shot(page, `import-${size}-11-resultado-inteira`, { fullPage: true, check: false });
      const dl = page.waitForEvent("download", { timeout: 10_000 }).catch(() => null);
      await page.getByRole("button", { name: "Baixar o resultado" }).click().catch(() => {});
      const file = await dl;
      findings.push(`import ${size}: baixar o resultado = ${file ? file.suggestedFilename() : "sem download"}`);
      await goto(page, `/app/${academy.slug}/students`);
      await shot(page, `import-${size}-12-lista-depois`, { fullPage: true });

      if (size === "desktop") {
        // Uma turma com horário: os primeiros passos ficam pela metade.
        await goto(page, `/app/${academy.slug}`);
        await shot(page, `meio-dono-${size}-01-inicio-com-alunos`);
        await page
          .getByRole("region", { name: "Primeiros passos" })
          .getByRole("link", { name: /turma/ })
          .first()
          .click();
        await settle(page);
        await page.getByLabel("Nome da turma").fill("Adulto noite (fictícia)");
        const first = page.getByRole("group", { name: "Horário 1", exact: true });
        await first.getByLabel("Dia", { exact: true }).selectOption("2");
        await first.getByLabel("Início", { exact: true }).fill("19:00");
        await page.getByRole("button", { name: "Cadastrar turma" }).click();
        await page.waitForURL((u) => !u.pathname.endsWith("/new"));
      }
      await goto(page, `/app/${academy.slug}`);
      await shot(page, `meio-dono-${size}-02-inicio-metade`);
      await shot(page, `meio-dono-${size}-02-inicio-metade-inteira`, { fullPage: true, check: false });
      await context.close();
    });
  }
}

/** Exportação: antes, logo depois do download, recarregada, e passando do limite. */
async function phaseExportar(browser) {
  const academy = await reviewAcademy();
  for (const size of ["desktop", "mobile"]) {
    await step(`exportar ${size}`, async () => {
      const { context, page } = await signIn(browser, size, academy.ownerEmail);
      await goto(page, `/app/${academy.slug}/settings`);
      await shot(page, `export-${size}-01-configuracoes`, { fullPage: true });
      await page.getByRole("link", { name: /Exportar dados/ }).first().click();
      await settle(page);
      await shot(page, `export-${size}-02-antes`);
      await shot(page, `export-${size}-02-antes-inteira`, { fullPage: true, check: false });
      const download = page.waitForEvent("download", { timeout: 30_000 });
      await page.getByRole("button", { name: "Baixar os dados" }).click();
      const file = await download;
      findings.push(`export ${size}: arquivo = ${file.suggestedFilename()}`);
      await page.waitForTimeout(800);
      await shot(page, `export-${size}-03-logo-depois-sem-recarregar`, { fullPage: true });
      await page.reload();
      await shot(page, `export-${size}-04-depois-recarregada`, { fullPage: true });
      if (size === "mobile") {
        // Passa do limite de 3 por hora (1 no computador + 1 aqui + 1 = 3; o 4º é recusado).
        for (let i = 0; i < 2; i++) {
          const d = page.waitForEvent("download", { timeout: 15_000 }).catch(() => null);
          await page.getByRole("button", { name: "Baixar os dados" }).click();
          const got = await d;
          await settle(page);
          findings.push(`export extra ${i + 1}: ${got ? "baixou" : `sem download, url ${page.url()}`}`);
        }
        await shot(page, `export-${size}-05-limite`, { fullPage: true });
      }
      await context.close();
    });
  }
}

/** "Fale com a BeltFlow": vazia, com erro, enviada, com a lista. */
async function phaseMensagem(browser) {
  const academy = await reviewAcademy();
  for (const size of ["desktop", "mobile"]) {
    await step(`mensagem ${size}`, async () => {
      const { context, page } = await signIn(browser, size, academy.ownerEmail);
      await goto(page, `/app/${academy.slug}/students`);
      let sheet = await openSupport(page);
      await shot(page, `fale-${size}-01-vazia`);
      await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
      await page.waitForTimeout(800);
      await shot(page, `fale-${size}-02-erro-vazia`);
      const kind = size === "desktop" ? "Dúvida" : "Sugestão";
      await sheet.getByRole("group", { name: "Tipo" }).getByText(kind, { exact: true }).click();
      await sheet
        .getByLabel("Mensagem", { exact: true })
        .fill(
          size === "desktop"
            ? "Importei a planilha e dois alunos ficaram de fora. Como eu corrijo a data e mando de novo? (mensagem de teste da revisão)"
            : "Seria bom poder importar as turmas pela planilha também. (mensagem de teste da revisão)",
        );
      await shot(page, `fale-${size}-03-preenchida`);
      await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
      await sheet.locator("[data-support-sent]").waitFor();
      await shot(page, `fale-${size}-04-enviada`);
      await sheet.evaluate((el) => {
        const scroller = [el, ...el.querySelectorAll("*")].find((n) => n.scrollHeight > n.clientHeight + 4);
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
      await shot(page, `fale-${size}-05-lista`, { check: false });
      // Texto longo: o contador perto do limite.
      await sheet.getByLabel("Mensagem", { exact: true }).fill("Texto longo de teste. ".repeat(95));
      await sheet.getByLabel("Mensagem", { exact: true }).scrollIntoViewIfNeeded();
      await shot(page, `fale-${size}-06-contador-limite`, { check: false });
      await page.keyboard.press("Escape");
      await context.close();
    });
  }
}

/** Plataforma → Mensagens: lista, filtros, estados, vista e resolvida. */
async function phasePlataforma(browser) {
  const academy = await reviewAcademy();
  for (const size of ["desktop", "mobile"]) {
    await step(`plataforma ${size}`, async () => {
      const { context, page } = await signIn(browser, size, "superadmin@beltflow.test");
      await goto(page, "/platform");
      await shot(page, `plataforma-${size}-01-inicio`);
      if (size === "mobile") {
        await openMenu(page);
        await shot(page, `plataforma-${size}-02-menu`);
        await page.keyboard.press("Escape");
      }
      await goto(page, "/platform/messages");
      await shot(page, `plataforma-${size}-03-mensagens`);
      await shot(page, `plataforma-${size}-03-mensagens-inteira`, { fullPage: true, check: false });
      if (size === "desktop") {
        await page.getByRole("navigation", { name: "Mensagens por situação" }).getByRole("link").nth(1).click();
        await settle(page);
        await shot(page, `plataforma-${size}-04-novas`, { fullPage: true });
        await goto(page, "/platform/messages");
        await page.getByLabel("Academia").selectOption(academy.slug).catch(() => {});
        await page.getByRole("button", { name: "Filtrar" }).click();
        await settle(page);
        await shot(page, `plataforma-${size}-05-filtro-academia`, { fullPage: true });
        const seen = page.getByRole("button", { name: /^Marcar como vista/ }).first();
        await seen.click();
        await settle(page);
        await shot(page, `plataforma-${size}-06-vista`, { fullPage: true });
        await page.getByRole("button", { name: /^Marcar como resolvida/ }).first().click();
        await settle(page);
        await shot(page, `plataforma-${size}-07-resolvida`, { fullPage: true });
        await goto(page, "/platform/messages?status=resolved");
        await shot(page, `plataforma-${size}-08-resolvidas`, { fullPage: true });
        await goto(page, "/platform/messages");
        await page.getByLabel("Página de origem").fill("/app/nao-existe");
        await page.getByRole("button", { name: "Filtrar" }).click();
        await settle(page);
        await shot(page, `plataforma-${size}-09-filtro-vazio`, { fullPage: true });
      }
      await context.close();
    });
  }
}

/** Academia suspensa: importar, exportar e mensagem (dono e professor). */
async function phaseSuspensa(browser) {
  for (const size of ["desktop", "mobile"]) {
    await step(`suspensa dono ${size}`, async () => {
      const { context, page } = await signIn(browser, size, "suspensa.dono@beltflow.test");
      await goto(page, `/app/${SUSPENSA}`);
      await shot(page, `suspensa-dono-${size}-01-inicio`);
      await goto(page, `/app/${SUSPENSA}/students`);
      await shot(page, `suspensa-dono-${size}-02-alunos`);
      const st = await goto(page, `/app/${SUSPENSA}/students/import`);
      await shot(page, `suspensa-dono-${size}-03-importar${st === 404 ? "-404" : ""}`, { fullPage: true });
      await goto(page, `/app/${SUSPENSA}/settings/export`);
      await shot(page, `suspensa-dono-${size}-04-exportar`);
      if (size === "desktop") {
        const d = page.waitForEvent("download", { timeout: 30_000 }).catch(() => null);
        await page.getByRole("button", { name: "Baixar os dados" }).click();
        const file = await d;
        findings.push(`suspensa export: ${file ? file.suggestedFilename() : "sem download"}`);
        await page.reload();
        await shot(page, `suspensa-dono-${size}-05-exportar-depois`);
      }
      const sheet = await openSupport(page);
      await shot(page, `suspensa-dono-${size}-06-fale-conosco`);
      if (size === "desktop") {
        await sheet.getByRole("group", { name: "Tipo" }).getByText("Dúvida", { exact: true }).click();
        await sheet
          .getByLabel("Mensagem", { exact: true })
          .fill("Como faço para reativar a academia? (mensagem de teste da revisão)");
        await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
        await sheet.locator("[data-support-sent]").waitFor();
        await shot(page, `suspensa-dono-${size}-07-fale-conosco-enviada`);
      }
      await context.close();
    });
    await step(`suspensa professor ${size}`, async () => {
      const { context, page } = await signIn(browser, size, "suspensa.professor@beltflow.test");
      await goto(page, `/app/${SUSPENSA}/students`);
      await shot(page, `suspensa-professor-${size}-01-alunos`);
      await openSupport(page);
      await shot(page, `suspensa-professor-${size}-02-fale-conosco`);
      await context.close();
    });
  }
}

/** Telas de erro: tenta provocar um erro de servidor com endereços malformados (sem forçar nada). */
async function phaseErro(browser) {
  const candidates = [
    `/app/${DEMO}/students/nao-e-um-id`,
    `/app/${DEMO}/students?page=-1&q=${"%".repeat(3)}`,
    `/app/${DEMO}/attendance?date=2026-13-45`,
    `/app/${DEMO}/finance?month=9999-99`,
    `/app/${DEMO}/classes/00000000-0000-0000-0000-000000000000`,
    `/app/${DEMO}/graduation?belt=xx`,
    `/app/${DEMO}/students/import?etapa=zzz`,
    `/app/${DEMO}/settings/export?erro=<script>`,
    `/app/${DEMO}/settings/export?erro=rate_limited`,
  ];
  for (const size of ["desktop", "mobile"]) {
    await step(`erro ${size}`, async () => {
      const { context, page } = await signIn(browser, size, "demo.dono@beltflow.test");
      let i = 0;
      for (const url of candidates) {
        i += 1;
        const status = await goto(page, url);
        const code = await page.locator("[data-error-code]").count();
        const title = await page.locator("h1").first().textContent().catch(() => "");
        findings.push(`erro ${size} ${url}: status ${status}, código na tela: ${code > 0}, h1 "${(title || "").trim()}"`);
        if (code > 0 || status >= 400 || url.includes("erro=")) {
          await shot(page, `erro-${size}-${String(i).padStart(2, "0")}-${status}`, { fullPage: true });
        }
      }
      await context.close();
    });
  }
}

// ---------------------------------------------------------------- execução

const browser = await chromium.launch();
try {
  if (run("papeis")) await phasePapeis(browser);
  if (run("importar")) await phaseImportar(browser);
  if (run("exportar")) await phaseExportar(browser);
  if (run("mensagem")) await phaseMensagem(browser);
  if (run("plataforma")) await phasePlataforma(browser);
  if (run("suspensa")) await phaseSuspensa(browser);
  if (run("erro")) await phaseErro(browser);
} finally {
  await browser.close();
  console.log("\n--- RESUMO ---");
  for (const f of findings) console.log(f);
}
