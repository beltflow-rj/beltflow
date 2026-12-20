/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas da revisão de UX da Sprint 09a (assinaturas da BeltFlow, cobrança manual), em 1440x900
// e 375x812, com os dados fictícios do seed. Contra o ambiente LOCAL (http://localhost:3000).
//
// Fases (argumento): leitura | papeis | suspensa | fluxo. Sem argumento, roda todas.
//   leitura   Super Admin: /platform, /platform/academies (filtros, vazio), a assinatura de cada
//             academia do seed, as folhas abertas (e enviadas vazias, para ver os erros), Planos e
//             Cobrança. Não grava nada.
//   papeis    Cada papel e situação: a faixa de aviso, o menu e Configurações, Assinatura.
//   suspensa  Academia suspensa: o dono e o professor tentam gravar (aluno novo, configurações)
//             e o servidor recusa com academy_suspended. Nada é gravado.
//   fluxo     GRAVA dados sintéticos, como a revisão pede: na Academia Atrasada, pagamento parcial,
//             total, cancelar pagamento, desconto, mudar plano, vencimento, gerar fatura do mês
//             seguinte, suspender e reativar; na Teste no Prazo, estender teste; instruções de
//             pagamento salvas e depois apagadas. Encerrar piloto, encerrar contrato e nova versão
//             de plano param no passo de confirmação (ou num erro de validação), sem gravar, para
//             não mudar a Academia Demo nem o catálogo.
// Como usar, da raiz do repositório, com o app já no ar:
//   node docs/sprints/sprint-09/captures-09a/capture-ux-09a.mjs [fase]
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-09", "captures-09a");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = "BeltFlow2026";
const PHASES = process.argv.slice(2);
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
const ACADEMIES = {
  demo: "academia-demo",
  vizinha: "academia-vizinha",
  prazo: "academia-teste-prazo",
  vencido: "academia-teste-vencido",
  atrasada: "academia-atrasada",
  suspensa: "academia-suspensa",
  encerrada: "academia-encerrada",
};
const findings = [];

const run = (phase) => PHASES.length === 0 || PHASES.includes(phase);

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
}

async function shot(page, name, { fullPage = false } = {}) {
  await settle(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) {
    console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
    findings.push(`${name}: rolagem horizontal ${overflow}px`);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

/** Alvos clicáveis menores que 44 px (página inteira, inclusive folhas abertas). */
async function smallTargets(page, name, scope = "main") {
  const small = await page.evaluate((sel) => {
    const out = [];
    const roots = [...document.querySelectorAll(sel)];
    for (const root of roots)
      for (const el of root.querySelectorAll(
        "a, button, summary, select, input:not([type=hidden]):not([type=radio]):not([type=checkbox]), textarea",
      )) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (getComputedStyle(el).visibility === "hidden" || el.closest("[aria-hidden=true]")) continue;
        if (el.closest("[hidden]")) continue;
        if (r.height < 43.5 || r.width < 24) {
          const label = (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || "")
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 40);
          out.push(`${el.tagName.toLowerCase()} "${label}" (${Math.round(r.width)}x${Math.round(r.height)})`);
        }
      }
    return out;
  }, scope);
  if (small.length) findings.push(`${name}: alvos < 44px: ${small.join("; ")}`);
}

/** Quantas ações laranja (bg-action) visíveis há na página. */
async function orangeCount(page, name) {
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll("main a, main button, [role=dialog] a, [role=dialog] button")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && /\bbg-action\b/.test(el.className);
      })
      .map((el) => el.textContent.trim()),
  );
  findings.push(`${name}: ações laranja visíveis = ${labels.length} (${labels.join(" | ")})`);
}

/** Texto com travessão como pontuação (" — " ou " – "). */
async function dashes(page, name) {
  const hits = await page.evaluate(() => {
    const t = document.body.innerText;
    return [...t.matchAll(/.{0,40}\s[—–]\s.{0,40}/g)].map((m) => m[0]);
  });
  if (hits.length) findings.push(`${name}: travessão: ${hits.join(" || ")}`);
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

async function openSheet(page, name, opts = {}) {
  const btn = page
    .getByRole("button", typeof name === "string" ? { name, exact: opts.exact ?? true } : { name })
    .first();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.waitForTimeout(350);
  return dialog;
}

async function closeSheet(page) {
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
  await page.waitForTimeout(250);
}

async function bannerInfo(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-banner-kind]")].map(
      (el) => `${el.getAttribute("data-banner-kind")}: ${el.innerText.replace(/\s+/g, " ").trim()}`,
    ),
  );
}

async function menu(page, size, name) {
  if (size === "desktop") {
    await shot(page, name);
  } else {
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.waitForTimeout(450);
    await shot(page, name);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
}

const sub = (slug) => `${BASE}/platform/academies/${slug}/subscription`;
const browser = await chromium.launch();

// ------------------------------------------------------------------------------------- leitura
if (run("leitura")) {
  for (const [size, options] of Object.entries(SIZES)) {
    const ctx = await browser.newContext(options);
    const page = await signIn(ctx, "superadmin@beltflow.test");
    const p = `plataforma-${size}`;

    await step(`${p} inicio`, async () => {
      await page.goto(`${BASE}/platform`);
      await shot(page, `${p}-01-inicio`);
      await menu(page, size, `${p}-01-menu`);
    });
    await step(`${p} academias`, async () => {
      await page.goto(`${BASE}/platform/academies`);
      await shot(page, `${p}-02-academias`);
      await shot(page, `${p}-02-academias-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-academias`);
      await orangeCount(page, `${p}-academias`);
      await dashes(page, `${p}-academias`);
      await page.goto(`${BASE}/platform/academies?situacao=suspended`);
      await shot(page, `${p}-03-academias-filtro-suspensa`, { fullPage: size === "mobile" });
      await page.goto(`${BASE}/platform/academies?plano=elite`);
      await shot(page, `${p}-03-academias-filtro-vazio`, { fullPage: size === "mobile" });
      await page.goto(`${BASE}/platform/academies`);
      const dialog = await openSheet(page, "Gerar faturas do mês");
      await shot(page, `${p}-04-folha-gerar-faturas-do-mes`);
      await smallTargets(page, `${p}-folha-gerar`, "[role=dialog]");
      await dialog.locator("input[name=period]").fill("");
      await dialog.getByRole("button", { name: "Gerar faturas" }).click();
      await page.waitForTimeout(800);
      await shot(page, `${p}-04-folha-gerar-faturas-vazio`);
      await closeSheet(page);
    });

    for (const [key, slug] of Object.entries(ACADEMIES)) {
      await step(`${p} assinatura ${key}`, async () => {
        await page.goto(sub(slug));
        await shot(page, `${p}-10-assinatura-${key}`);
        await shot(page, `${p}-10-assinatura-${key}-inteira`, { fullPage: true });
        await smallTargets(page, `${p}-assinatura-${key}`);
        await orangeCount(page, `${p}-assinatura-${key}`);
        await dashes(page, `${p}-assinatura-${key}`);
      });
    }

    // As folhas, abertas e enviadas vazias (o servidor ou o navegador recusa).
    const sheets = [
      [ACADEMIES.atrasada, /^Registrar pagamento da fatura/, "registrar-pagamento", "Registrar pagamento"],
      [ACADEMIES.atrasada, /^Cancelar o pagamento de/, "cancelar-pagamento", "Continuar"],
      [ACADEMIES.vencido, /^Cancelar a fatura de/, "cancelar-fatura", "Continuar"],
      [ACADEMIES.atrasada, "Mudar plano", "mudar-plano", null],
      [ACADEMIES.atrasada, "Desconto", "desconto", null],
      [ACADEMIES.atrasada, "Vencimento e carência", "vencimento", null],
      [ACADEMIES.atrasada, "Suspender", "suspender", "Continuar"],
      [ACADEMIES.atrasada, "Encerrar contrato", "encerrar-contrato", "Continuar"],
      [ACADEMIES.atrasada, "Gerar fatura", "gerar-fatura", null],
      [ACADEMIES.prazo, "Estender teste", "estender-teste", "Estender teste"],
      [ACADEMIES.demo, "Encerrar piloto", "encerrar-piloto", "Continuar"],
      [ACADEMIES.suspensa, "Reativar", "reativar", "Continuar"],
    ];
    for (const [slug, trigger, id, submit] of sheets) {
      await step(`${p} folha ${id}`, async () => {
        await page.goto(sub(slug));
        const dialog = await openSheet(page, trigger);
        await shot(page, `${p}-20-folha-${id}`);
        await smallTargets(page, `${p}-folha-${id}`, "[role=dialog]");
        await dashes(page, `${p}-folha-${id}`);
        if (submit) {
          await dialog.getByRole("button", { name: submit }).first().click();
          await page.waitForTimeout(900);
          await shot(page, `${p}-20-folha-${id}-enviada-vazia`);
        }
        await closeSheet(page);
      });
    }

    await step(`${p} planos`, async () => {
      await page.goto(`${BASE}/platform/plans`);
      await shot(page, `${p}-30-planos`);
      await shot(page, `${p}-30-planos-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-planos`);
      await orangeCount(page, `${p}-planos`);
      await dashes(page, `${p}-planos`);
      const dialog = await openSheet(page, "Nova versão do Belt Start");
      await shot(page, `${p}-31-folha-nova-versao`);
      await dialog.locator("input[name=price]").fill("abc");
      await dialog.getByRole("button", { name: "Salvar nova versão" }).click();
      await page.waitForTimeout(900);
      await shot(page, `${p}-31-folha-nova-versao-erro`);
      await closeSheet(page);
    });
    await step(`${p} cobranca`, async () => {
      await page.goto(`${BASE}/platform/billing-settings`);
      await shot(page, `${p}-40-cobranca`);
      await shot(page, `${p}-40-cobranca-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-cobranca`);
      await orangeCount(page, `${p}-cobranca`);
      await dashes(page, `${p}-cobranca`);
    });
    await ctx.close();
  }
}

// -------------------------------------------------------------------------------------- papeis
const PEOPLE = [
  ["demo-dono", "demo.dono@beltflow.test", ACADEMIES.demo, true],
  ["demo-admin", "demo.admin@beltflow.test", ACADEMIES.demo, false],
  ["demo-professor", "demo.professor@beltflow.test", ACADEMIES.demo, false],
  ["demo-financeiro", "demo.financeiro@beltflow.test", ACADEMIES.demo, false],
  ["prazo-dono", "teste.dono@beltflow.test", ACADEMIES.prazo, true],
  ["atrasada-dono", "atrasada.dono@beltflow.test", ACADEMIES.atrasada, true],
  ["suspensa-dono", "suspensa.dono@beltflow.test", ACADEMIES.suspensa, true],
  ["suspensa-professor", "suspensa.professor@beltflow.test", ACADEMIES.suspensa, false],
];
if (run("papeis")) {
  for (const [size, options] of Object.entries(SIZES)) {
    for (const [who, email, slug, owner] of PEOPLE) {
      const ctx = await browser.newContext(options);
      const page = await signIn(ctx, email);
      const p = `${who}-${size}`;
      await step(`${p} inicio`, async () => {
        await page.goto(`${BASE}/app/${slug}`);
        await shot(page, `${p}-01-inicio-faixa`);
        findings.push(`${p}: faixas = ${JSON.stringify(await bannerInfo(page))}`);
        await smallTargets(page, `${p}-inicio`, "[data-billing-banner]");
        if (who.endsWith("dono") || who === "suspensa-professor") await menu(page, size, `${p}-02-menu`);
      });
      await step(`${p} configuracoes`, async () => {
        const r = await page.goto(`${BASE}/app/${slug}/settings`);
        if (r?.status() !== 200) findings.push(`${p}: /settings status ${r?.status()}`);
        else await shot(page, `${p}-03-configuracoes`);
      });
      await step(`${p} assinatura`, async () => {
        const r = await page.goto(`${BASE}/app/${slug}/settings/subscription`);
        findings.push(`${p}: /settings/subscription status ${r?.status()}`);
        if (!owner) return;
        await shot(page, `${p}-04-assinatura`);
        await shot(page, `${p}-04-assinatura-inteira`, { fullPage: true });
        await smallTargets(page, `${p}-assinatura`);
        await orangeCount(page, `${p}-assinatura`);
        await dashes(page, `${p}-assinatura`);
      });
      await ctx.close();
    }
  }
}

// ------------------------------------------------------------------------------------ suspensa
if (run("suspensa")) {
  for (const [size, options] of Object.entries(SIZES)) {
    for (const [who, email] of [
      ["suspensa-dono", "suspensa.dono@beltflow.test"],
      ["suspensa-professor", "suspensa.professor@beltflow.test"],
    ]) {
      const ctx = await browser.newContext(options);
      const page = await signIn(ctx, email);
      const p = `${who}-${size}`;
      const app = `${BASE}/app/${ACADEMIES.suspensa}`;
      await step(`${p} aluno novo`, async () => {
        const r = await page.goto(`${app}/students/new`);
        findings.push(`${p}: /students/new status ${r?.status()}`);
        if (r?.status() !== 200) return;
        await shot(page, `${p}-10-aluno-novo`);
        await page.getByLabel(/Nome completo|Nome/).first().fill("Aluno Fictício Suspensa");
        await page.getByLabel("Data de nascimento").fill("2000-01-15");
        await page.getByRole("checkbox", { name: /Confirmo/ }).check();
        const submit = page.locator("main form button[type=submit]").last();
        await submit.scrollIntoViewIfNeeded();
        await submit.click();
        await page.waitForTimeout(1500);
        await shot(page, `${p}-11-aluno-novo-recusado`);
        const alerts = await page.locator("[role=alert]").allInnerTexts();
        findings.push(`${p}: aluno novo, alertas = ${JSON.stringify(alerts)}`);
      });
      await step(`${p} configuracoes`, async () => {
        const r = await page.goto(`${app}/settings`);
        if (r?.status() !== 200 || (await page.locator("main form button[type=submit]").count()) === 0) {
          findings.push(`${p}: configurações sem formulário (status ${r?.status()})`);
          return;
        }
        const submit = page.locator("main form button[type=submit]").first();
        await submit.scrollIntoViewIfNeeded();
        await submit.click();
        await page.waitForTimeout(1500);
        await shot(page, `${p}-12-configuracoes-recusada`);
        const alerts = await page.locator("[role=alert]").allInnerTexts();
        findings.push(`${p}: configurações, alertas = ${JSON.stringify(alerts)}`);
      });
      await step(`${p} turmas`, async () => {
        const r = await page.goto(`${app}/classes/new`);
        findings.push(`${p}: /classes/new status ${r?.status()}`);
        if (r?.status() === 200) await shot(page, `${p}-13-turma-nova`);
      });
      await ctx.close();
    }
  }
}

// --------------------------------------------------------------------------------------- fluxo
if (run("fluxo")) {
  const plat = await browser.newContext(SIZES.desktop);
  const pp = await signIn(plat, "superadmin@beltflow.test");
  const platMobile = await browser.newContext(SIZES.mobile);
  const pm = await signIn(platMobile, "superadmin@beltflow.test");
  const ownerCtx = await browser.newContext(SIZES.mobile);
  const owner = await signIn(ownerCtx, "atrasada.dono@beltflow.test");
  const ownerApp = `${BASE}/app/${ACADEMIES.atrasada}`;
  const p = "fluxo";

  async function ownerShot(name) {
    await owner.goto(ownerApp);
    findings.push(`${p} ${name}: faixas do dono = ${JSON.stringify(await bannerInfo(owner))}`);
    await shot(owner, `${p}-${name}-dono-inicio`);
    await owner.goto(`${ownerApp}/settings/subscription`);
    await shot(owner, `${p}-${name}-dono-assinatura`, { fullPage: true });
  }

  /** Abre a folha, preenche e envia; devolve o texto da confirmação no topo ou o erro. */
  async function submitSheet(page, trigger, fill, submit, { confirm, name, accessible } = {}) {
    const btn = accessible
      ? page.getByRole("button", { name: accessible }).first()
      : page.getByRole("button", { name: trigger === "Registrar pagamento" ? /^Registrar pagamento da fatura/ : trigger, exact: trigger === "Registrar pagamento" ? undefined : true }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await page.waitForTimeout(300);
    await fill(dialog);
    if (name) await shot(page, `${p}-${name}-preenchida`);
    await dialog.getByRole("button", { name: submit }).first().click();
    if (confirm) {
      await page.waitForTimeout(400);
      if (name) await shot(page, `${p}-${name}-confirmacao`);
      await dialog.getByRole("button", { name: confirm }).click();
    }
    await page.waitForTimeout(1800);
    const stillOpen = await dialog.isVisible().catch(() => false);
    if (stillOpen) {
      const err = await dialog.locator("[role=alert]").allInnerTexts();
      if (name) await shot(page, `${p}-${name}-erro`);
      findings.push(`${p} ${trigger}: folha continuou aberta, erro = ${JSON.stringify(err)}`);
      await closeSheet(page);
      return;
    }
    const msg = await page.locator("[data-billing-feedback]").innerText().catch(() => "(sem aviso)");
    findings.push(`${p} ${trigger}: ${msg}`);
    if (name) await shot(page, `${p}-${name}-feito`);
  }

  await step(`${p} inicio`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await shot(pp, `${p}-00-atrasada-antes`, { fullPage: true });
    await ownerShot("00-antes");
  });

  await step(`${p} pagamento parcial`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Registrar pagamento",
      async (d) => {
        await d.getByLabel("Valor pago (R$)").fill("30,00");
        await d.getByLabel("Forma de pagamento").selectOption("pix");
        await d.getByLabel(/Referência/).fill("PIX-UX-PARCIAL");
      },
      "Registrar pagamento",
      { name: "01-pagamento-parcial" },
    );
    await shot(pp, `${p}-01-pagamento-parcial-pagina`, { fullPage: true });
  });

  await step(`${p} pagamento total`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    const btn = pp.getByRole("button", { name: /^Registrar pagamento da fatura/ }).first();
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    await pp.waitForTimeout(300);
    const desc = await d.innerText();
    findings.push(`${p} folha do pagamento total: ${desc.replace(/\s+/g, " ").slice(0, 300)}`);
    await shot(pp, `${p}-02-pagamento-total-aberta`);
    // Valor maior que o saldo, para ver o erro, e depois o saldo exato.
    await d.getByLabel("Valor pago (R$)").fill("9999,00");
    await d.getByRole("button", { name: "Registrar pagamento" }).click();
    await pp.waitForTimeout(1500);
    await shot(pp, `${p}-02-pagamento-acima-do-saldo`);
    findings.push(`${p} pagamento acima do saldo: ${JSON.stringify(await d.locator("[role=alert]").allInnerTexts())}`);
    const hint = await d.innerText();
    const m = hint.match(/R\$\s?([\d.]+,\d{2})/g);
    findings.push(`${p} valores na folha: ${JSON.stringify(m)}`);
    await closeSheet(pp);
  });

  await step(`${p} pagamento total 2`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    // Saldo: 129,90 - 50,00 - 30,00 = 49,90.
    await submitSheet(
      pp,
      "Registrar pagamento",
      async (d) => {
        await d.getByLabel("Valor pago (R$)").fill("49,90");
        await d.getByLabel("Forma de pagamento").selectOption("transfer");
      },
      "Registrar pagamento",
      { name: "03-pagamento-total" },
    );
    await shot(pp, `${p}-03-pagamento-total-pagina`, { fullPage: true });
    await ownerShot("03-pago");
  });

  await step(`${p} cancelar pagamento`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Cancelar pagamento",
      async (d) => {
        await d.getByLabel("Motivo").fill("Teste de UX: pagamento lançado errado (fictício).");
      },
      "Continuar",
      { confirm: "Confirmar cancelamento", name: "04-cancelar-pagamento", accessible: /Cancelar o pagamento de R\$\s?49,90/ },
    );
    await shot(pp, `${p}-04-cancelar-pagamento-pagina`, { fullPage: true });
    await ownerShot("04-pagamento-cancelado");
  });

  await step(`${p} quitar de novo`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Registrar pagamento",
      async (d) => {
        await d.getByLabel("Valor pago (R$)").fill("49,90");
        await d.getByLabel("Forma de pagamento").selectOption("boleto");
      },
      "Registrar pagamento",
    );
  });

  await step(`${p} desconto`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Desconto",
      async (d) => {
        await d.getByLabel("Tipo de desconto").selectOption({ index: 2 });
        await d.getByLabel("Valor do desconto").fill("10");
        const until = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);
        await d.getByLabel("Vale até").fill(until);
        await d.getByLabel("Motivo").fill("Teste de UX: condição de cliente fundador (fictício).");
      },
      "Salvar desconto",
      { name: "05-desconto" },
    );
  });

  await step(`${p} mudar plano`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Mudar plano",
      async (d) => {
        await d.getByLabel("Novo plano").selectOption({ index: 0 });
        await d.getByLabel("Motivo").fill("Teste de UX: academia pediu o plano menor (fictício).");
      },
      "Mudar plano",
      { name: "06-mudar-plano" },
    );
  });

  await step(`${p} vencimento`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Vencimento e carência",
      async (d) => {
        await d.getByLabel("Dia do vencimento").fill("12");
      },
      "Salvar vencimento e carência",
      { name: "07-vencimento" },
    );
  });

  await step(`${p} gerar fatura`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    const btn = pp.getByRole("button", { name: "Gerar fatura", exact: true });
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    const max = await d.locator("input[name=period]").getAttribute("max");
    await d.locator("input[name=period]").fill(max ?? "");
    await shot(pp, `${p}-08-gerar-fatura-preenchida`);
    await d.getByRole("button", { name: "Gerar faturas" }).click();
    await pp.waitForTimeout(1800);
    const msg = await pp.locator("[data-billing-feedback]").innerText().catch(() => "(sem aviso)");
    findings.push(`${p} gerar fatura do mês seguinte (${max}): ${msg}`);
    await shot(pp, `${p}-08-gerar-fatura-feito`);
    // De novo: não duplica.
    await btn.click();
    await d.waitFor();
    await d.locator("input[name=period]").fill(max ?? "");
    await d.getByRole("button", { name: "Gerar faturas" }).click();
    await pp.waitForTimeout(1800);
    const msg2 = await pp.locator("[data-billing-feedback]").innerText().catch(() => "(sem aviso)");
    findings.push(`${p} gerar fatura de novo: ${msg2}`);
    await shot(pp, `${p}-08-gerar-fatura-de-novo`);
    await shot(pp, `${p}-08-pagina-depois`, { fullPage: true });
  });

  await step(`${p} gerar faturas do mes (geral)`, async () => {
    await pp.goto(`${BASE}/platform/academies`);
    await submitSheet(pp, "Gerar faturas do mês", async () => {}, "Gerar faturas", {
      name: "09-gerar-faturas-do-mes",
    });
  });

  await step(`${p} suspender`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Suspender",
      async (d) => {
        await d.getByLabel("Motivo da suspensão").selectOption("other");
      },
      "Continuar",
      { confirm: "Confirmar suspensão", name: "10-suspender-sem-nota" },
    );
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Suspender",
      async (d) => {
        await d.getByLabel("Motivo da suspensão").selectOption("non_payment");
        await d.getByLabel("Observação").fill("Teste de UX (fictício).");
      },
      "Continuar",
      { confirm: "Confirmar suspensão", name: "11-suspender" },
    );
    await shot(pp, `${p}-11-suspensa-pagina`, { fullPage: true });
    await ownerShot("11-suspensa");
    // O dono tenta gravar algo (configurações da academia).
    await owner.goto(`${ownerApp}/settings`);
    const submit = owner.locator("main form button[type=submit]").first();
    await submit.scrollIntoViewIfNeeded();
    await submit.click();
    await owner.waitForTimeout(1500);
    await shot(owner, `${p}-11-suspensa-dono-gravar-configuracoes`);
  });

  await step(`${p} reativar`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    await submitSheet(
      pp,
      "Reativar",
      async (d) => {
        await d.getByLabel("Motivo").fill("Teste de UX: pagamento combinado (fictício).");
      },
      "Continuar",
      { confirm: "Confirmar reativação", name: "12-reativar" },
    );
    await shot(pp, `${p}-12-reativada-pagina`, { fullPage: true });
    await ownerShot("12-reativada");
  });

  await step(`${p} estender teste`, async () => {
    await pp.goto(sub(ACADEMIES.prazo));
    await submitSheet(
      pp,
      "Estender teste",
      async (d) => {
        await d.getByLabel("Dias a mais").fill("7");
        await d.getByLabel("Motivo").fill("Teste de UX: dono pediu mais uma semana (fictício).");
      },
      "Estender teste",
      { name: "13-estender-teste" },
    );
    await shot(pp, `${p}-13-estender-teste-pagina`, { fullPage: true });
  });

  await step(`${p} encerrar piloto (sem confirmar)`, async () => {
    await pp.goto(sub(ACADEMIES.demo));
    const btn = pp.getByRole("button", { name: "Encerrar piloto", exact: true });
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    await d.getByLabel("Motivo").fill("Teste de UX (fictício).");
    await d.getByRole("button", { name: "Continuar" }).click();
    await pp.waitForTimeout(400);
    await shot(pp, `${p}-14-encerrar-piloto-confirmacao`);
    await closeSheet(pp);
  });

  await step(`${p} encerrar contrato (sem confirmar)`, async () => {
    await pp.goto(sub(ACADEMIES.vizinha));
    const btn = pp.getByRole("button", { name: "Encerrar contrato", exact: true });
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    await d.getByLabel("Motivo").fill("Teste de UX (fictício).");
    await d.getByRole("button", { name: "Continuar" }).click();
    await pp.waitForTimeout(400);
    await shot(pp, `${p}-15-encerrar-contrato-confirmacao`);
    await closeSheet(pp);
  });

  await step(`${p} folhas no celular`, async () => {
    await pm.goto(sub(ACADEMIES.atrasada));
    await shot(pm, `${p}-16-celular-atrasada-depois`, { fullPage: true });
    for (const [trigger, id, submit, confirm] of [
      ["Suspender", "suspender", "Continuar", true],
      ["Desconto", "desconto", null, false],
    ]) {
      const d = await openSheet(pm, trigger);
      await shot(pm, `${p}-16-celular-folha-${id}`);
      if (id === "suspender") {
        await d.getByLabel("Motivo da suspensão").selectOption("non_payment");
        await d.getByRole("button", { name: submit }).click();
        await pm.waitForTimeout(400);
        if (confirm) await shot(pm, `${p}-16-celular-folha-${id}-confirmacao`);
      }
      await closeSheet(pm);
    }
    const d = await openSheet(pm, /^Registrar pagamento da fatura/);
    await shot(pm, `${p}-16-celular-folha-pagamento`);
    await d.getByLabel("Valor pago (R$)").focus();
    await pm.waitForTimeout(300);
    await shot(pm, `${p}-16-celular-folha-pagamento-foco`);
    await closeSheet(pm);
  });

  await step(`${p} instrucoes de pagamento`, async () => {
    await pp.goto(`${BASE}/platform/billing-settings`);
    await pp.getByLabel("Instruções de pagamento").fill(
      "Pix (fictício): chave-ficticia@beltflow.test\nRecebedor: BeltFlow (fictício)\nMande o comprovante pelo contato abaixo.",
    );
    await pp.getByLabel("Contato de suporte").fill("financeiro-ficticio@beltflow.test");
    await shot(pp, `${p}-17-cobranca-preenchida`, { fullPage: true });
    await pp.locator("main form button[type=submit]").first().click();
    await pp.waitForTimeout(1800);
    await shot(pp, `${p}-17-cobranca-salva`, { fullPage: true });
    await owner.goto(`${ownerApp}/settings/subscription`);
    await shot(owner, `${p}-17-dono-como-pagar`, { fullPage: true });
    const own = await browser.newContext(SIZES.desktop);
    const od = await signIn(own, "atrasada.dono@beltflow.test");
    await od.goto(`${ownerApp}/settings/subscription`);
    await shot(od, `${p}-17-dono-como-pagar-desktop`);
    await shot(od, `${p}-17-dono-como-pagar-desktop-inteira`, { fullPage: true });
    await own.close();
    // Volta ao vazio do seed.
    await pp.goto(`${BASE}/platform/billing-settings`);
    await pp.getByLabel("Instruções de pagamento").fill("");
    await pp.getByLabel("Contato de suporte").fill("");
    await pp.locator("main form button[type=submit]").first().click();
    await pp.waitForTimeout(1800);
  });

  await step(`${p} historico do dono`, async () => {
    await owner.goto(`${ownerApp}/settings/history`);
    await shot(owner, `${p}-18-dono-historico`, { fullPage: true });
    const own = await browser.newContext(SIZES.desktop);
    const od = await signIn(own, "atrasada.dono@beltflow.test");
    await od.goto(`${ownerApp}/settings/history`);
    await shot(od, `${p}-18-dono-historico-desktop`);
    await own.close();
    await pp.goto(sub(ACADEMIES.atrasada));
    await shot(pp, `${p}-19-plataforma-final`, { fullPage: true });
  });

  await plat.close();
  await platMobile.close();
  await ownerCtx.close();
}

// ---------------------------------------------------------------------------------- pagamentos
// Pagamento parcial, total (com o valor sugerido), acima do saldo, cancelar pagamento e quitar de
// novo, na fatura de dezembro da Academia Atrasada (gerada na fase "fluxo"). GRAVA.
if (run("pagamentos")) {
  const plat = await browser.newContext(SIZES.desktop);
  const pp = await signIn(plat, "superadmin@beltflow.test");
  const ownerCtx = await browser.newContext(SIZES.mobile);
  const owner = await signIn(ownerCtx, "atrasada.dono@beltflow.test");
  const ownerApp = `${BASE}/app/${ACADEMIES.atrasada}`;
  const p = "pagamentos";
  const PAY = /^Registrar pagamento da fatura de dezembro/;

  async function openPay() {
    await pp.goto(sub(ACADEMIES.atrasada));
    const btn = pp.getByRole("button", { name: PAY }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    await pp.waitForTimeout(350);
    return d;
  }
  async function result(d, label) {
    await pp.waitForTimeout(1800);
    if (await d.isVisible().catch(() => false)) {
      findings.push(`${p} ${label}: erro = ${JSON.stringify(await d.locator("[role=alert]").allInnerTexts())}`);
      return false;
    }
    findings.push(`${p} ${label}: ${await pp.locator("[data-billing-feedback]").innerText().catch(() => "(sem aviso)")}`);
    return true;
  }

  await step(`${p} parcial`, async () => {
    const d = await openPay();
    findings.push(`${p} folha: ${(await d.innerText()).replace(/\s+/g, " ").slice(0, 200)}`);
    await shot(pp, `${p}-01-folha-aberta`);
    await d.getByLabel("Valor pago (R$)").fill("9999,00");
    await d.getByRole("button", { name: "Registrar pagamento" }).click();
    await pp.waitForTimeout(1500);
    await shot(pp, `${p}-02-acima-do-saldo`);
    findings.push(`${p} acima do saldo: ${JSON.stringify(await d.locator("[role=alert]").allInnerTexts())}`);
    await d.getByLabel("Valor pago (R$)").fill("30,00");
    await d.getByLabel(/Referência/).fill("PIX-UX-PARCIAL");
    await shot(pp, `${p}-03-parcial-preenchida`);
    await d.getByRole("button", { name: "Registrar pagamento" }).click();
    await result(d, "parcial");
    await shot(pp, `${p}-03-parcial-feito`);
    await shot(pp, `${p}-03-parcial-pagina`, { fullPage: true });
    await owner.goto(`${ownerApp}/settings/subscription`);
    await shot(owner, `${p}-03-parcial-dono`, { fullPage: true });
  });
  await step(`${p} total`, async () => {
    const d = await openPay();
    await shot(pp, `${p}-04-total-sugerido`);
    await d.getByLabel("Forma de pagamento").selectOption("transfer");
    await d.getByRole("button", { name: "Registrar pagamento" }).click();
    await result(d, "total");
    await shot(pp, `${p}-04-total-pagina`, { fullPage: true });
    await owner.goto(ownerApp);
    findings.push(`${p} depois do total: faixas do dono = ${JSON.stringify(await bannerInfo(owner))}`);
    await owner.goto(`${ownerApp}/settings/subscription`);
    await shot(owner, `${p}-04-total-dono`, { fullPage: true });
  });
  await step(`${p} cancelar pagamento`, async () => {
    await pp.goto(sub(ACADEMIES.atrasada));
    const btn = pp.getByRole("button", { name: /^Cancelar o pagamento de .*Transferência/ }).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const d = pp.getByRole("dialog");
    await d.waitFor();
    await pp.waitForTimeout(300);
    await shot(pp, `${p}-05-cancelar-aberta`);
    await d.getByLabel("Motivo").fill("Teste de UX: transferência não caiu (fictício).");
    await d.getByRole("button", { name: "Continuar" }).click();
    await pp.waitForTimeout(400);
    await shot(pp, `${p}-05-cancelar-confirmacao`);
    await d.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await result(d, "cancelar pagamento");
    await shot(pp, `${p}-05-cancelar-pagina`, { fullPage: true });
    await owner.goto(`${ownerApp}/settings/subscription`);
    await shot(owner, `${p}-05-cancelado-dono`, { fullPage: true });
  });
  await step(`${p} quitar`, async () => {
    const d = await openPay();
    await d.getByRole("button", { name: "Registrar pagamento" }).click();
    await result(d, "quitar de novo");
    await pp.goto(sub(ACADEMIES.atrasada));
    await shot(pp, `${p}-06-final`, { fullPage: true });
    await owner.goto(`${ownerApp}/settings/history`);
    await shot(owner, `${p}-07-dono-historico`, { fullPage: true });
  });
  await plat.close();
  await ownerCtx.close();
}

await browser.close();
console.log("\n=== achados automáticos ===");
for (const f of findings) console.log("-", f);
