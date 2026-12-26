import { expect, type Page, test } from "./fixtures";

import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  PASSWORD,
  signIn,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
} from "./helpers";
import { createMuralAcademy, muralUrl, publishAnnouncement } from "./mural-helpers";
import { PORTAL, portalUrl, SEED_STUDENTS } from "./portal-helpers";
import { siteUrl } from "./site-helpers";

// Sprint 10c, A7 (decisão D-10c-3): todo controle tocável do app da academia, do portal, da
// plataforma, das páginas de entrada e do site público tem pelo menos 44 px de altura de área de
// toque, em 375 px e em 1280 px. Roda nos dois projetos (desktop e mobile) e, em cada um, mede as
// duas larguras.
//
// A área de toque é a caixa do elemento (getBoundingClientRect). Se o elemento tem um ::after ou
// ::before em position: absolute maior que a caixa (o jeito de dar 44 px sem mudar o desenho
// compacto, como no Button), vale a altura dele. Checkbox e radio nativos contam pela área do
// <label> que os envolve (ou do label[for]).
//
// Exceções (WCAG 2.5.8, exceção "inline"): link no meio do texto corrido (display: inline) de um
// parágrafo (<p>), de um item de lista (<li>) ou da descrição de um cartão
// ([data-slot=card-description]). Elas não falham o teste, mas vão para o anexo
// "tap-targets-exceptions" de cada teste, para conferência. Hoje são:
//   - /classes/<id>/edit: "Configurações, Site da academia", no texto do cartão "No site da
//     academia" (link de texto, 19 px no computador).

const MIN = 44;
const WIDTHS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

type Small = { selector: string; height: number; inline: boolean };
type Finding = Small & { page: string; width: number };

/**
 * Pendências conhecidas: controles em arquivos de outra frente da 10c, que a frente principal
 * corrige. Não falham o teste; saem no anexo. Formato: trecho do caminho da página + regex do
 * seletor curto.
 */
const KNOWN_PENDING: { page: RegExp; selector: RegExp; why: string }[] = [];

async function smallTargets(page: Page): Promise<Small[]> {
  return page.evaluate((min) => {
    const SELECTOR = [
      "button",
      "a[href]",
      "input:not([type=hidden])",
      "select",
      "textarea",
      "summary",
      "[role=button]",
      "[role=tab]",
      "[role=link]",
      "[role=checkbox]",
      "[role=radio]",
      "[role=switch]",
      "[role=menuitem]",
    ].join(",");

    const isVisible = (el: Element) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return false;
      // Fora da tela de propósito (honeypot do site) ou escondido da tecnologia assistiva.
      if (rect.right <= 0 || rect.bottom <= 0) return false;
      if (el.closest("[aria-hidden=true], [inert]")) return false;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") return false;
      if (Number(style.opacity) === 0) return false;
      // sr-only (clip rect(0 0 0 0)) não é alvo visível.
      if (style.clip === "rect(0px, 0px, 0px, 0px)") return false;
      return true;
    };

    /**
     * Altura de um pseudo-elemento absoluto que estende a área de toque (o ::after de 44 px do
     * Button). Vale a altura usada dele (getComputedStyle dá px para position: absolute), que
     * cobre o botão: ele é centrado no botão.
     */
    const pseudoHeight = (el: Element, base: number) => {
      let best = base;
      for (const pseudo of ["::after", "::before"]) {
        const style = getComputedStyle(el, pseudo);
        if (style.content === "none" || style.content === "normal") continue;
        if (style.position !== "absolute") continue;
        const height = parseFloat(style.height);
        if (!Number.isNaN(height)) best = Math.max(best, height);
      }
      return best;
    };

    const short = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const slot = el.getAttribute("data-slot");
      const type = el.getAttribute("type");
      const name = (
        el.getAttribute("aria-label") ||
        (el as HTMLElement).innerText ||
        el.getAttribute("title") ||
        el.getAttribute("name") ||
        el.getAttribute("placeholder") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);
      return `${tag}${type ? `[type=${type}]` : ""}${slot ? `[data-slot=${slot}]` : ""} "${name}"`;
    };

    const blockAncestor = (el: Element) => {
      let node = el.parentElement;
      while (node) {
        const display = getComputedStyle(node).display;
        if (!display.startsWith("inline") && display !== "contents") return node;
        node = node.parentElement;
      }
      return null;
    };

    const out: { selector: string; height: number; inline: boolean }[] = [];
    const seen = new Set<Element>();
    for (const el of Array.from(document.querySelectorAll(SELECTOR))) {
      let target: Element = el;
      const type = el.getAttribute("type");
      if (el.tagName === "INPUT" && (type === "checkbox" || type === "radio")) {
        const label =
          el.closest("label") ??
          (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null);
        if (label) target = label;
      }
      if (seen.has(target)) continue;
      seen.add(target);
      if (!isVisible(target)) continue;
      const rect = target.getBoundingClientRect();
      const height = Math.round(pseudoHeight(target, rect.height) * 10) / 10;
      if (height >= min) continue;

      // Exceção inline (WCAG 2.5.8): um <a> que corre no texto (display: inline) e cujo bloco é
      // um parágrafo, um item de lista ou a descrição de um cartão (o <div> de texto do Card),
      // com texto ao redor. Um link-cartão (display block/flex) dentro de um <li> não é exceção.
      let inline = false;
      if (el.tagName === "A" && getComputedStyle(el).display === "inline") {
        const block = blockAncestor(el);
        const textBlock =
          block &&
          (block.tagName === "P" ||
            block.tagName === "LI" ||
            block.getAttribute("data-slot") === "card-description");
        if (textBlock) {
          const around = (block.textContent ?? "").replace(/\s+/g, " ").trim();
          const own = (el.textContent ?? "").replace(/\s+/g, " ").trim();
          inline = around.length > own.length;
        }
      }
      out.push({ selector: short(target), height, inline });
    }
    return out;
  }, MIN);
}

/** Visita as páginas nas duas larguras e devolve o que ficou abaixo de 44 px. */
async function audit(page: Page, paths: string[]): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const size of WIDTHS) {
    await page.setViewportSize(size);
    for (const path of paths) {
      const response = await page.goto(path, { waitUntil: "networkidle" });
      expect(response?.status(), `status de ${path}`).toBeLessThan(400);
      // Espera o streaming do React terminar: o conteúdo que chega depois fica num div[hidden]
      // até entrar no lugar do esqueleto, e lá dentro tudo mede 0 px.
      await page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'));
      await page.waitForTimeout(200);
      let found: Small[];
      try {
        found = await smallTargets(page);
      } catch {
        // A página trocou de endereço sozinha (redirecionamento no cliente): mede de novo.
        await page.waitForLoadState("load");
        await page.waitForTimeout(500);
        found = await smallTargets(page);
      }
      for (const small of found) {
        findings.push({ ...small, page: path, width: size.width });
      }
      // No celular, o menu da academia (folha lateral) também: na primeira página de cada lista.
      if (size.width < 768 && path === paths[0]) {
        const menu = page.getByRole("button", { name: "Abrir menu" });
        if (await menu.isVisible()) {
          await menu.click();
          await page.getByRole("dialog").waitFor();
          await page.waitForTimeout(400);
          for (const small of await smallTargets(page)) {
            findings.push({ ...small, page: `${path} (menu aberto)`, width: size.width });
          }
          await page.keyboard.press("Escape");
        }
      }
    }
  }
  return findings;
}

async function report(findings: Finding[]) {
  const isPending = (f: Finding) =>
    KNOWN_PENDING.some((p) => p.page.test(f.page) && p.selector.test(f.selector));
  const exceptions = findings.filter((f) => f.inline);
  const pending = findings.filter((f) => !f.inline && isPending(f));
  const failures = findings.filter((f) => !f.inline && !isPending(f));
  const line = (f: Finding) => `${f.page} @${f.width}px  ${f.selector}  ${f.height}px`;
  await test.info().attach("tap-targets-exceptions", {
    body:
      [
        ...exceptions.map((f) => `inline: ${line(f)}`),
        ...pending.map((f) => `pendente: ${line(f)}`),
      ].join("\n") || "(nenhuma)",
    contentType: "text/plain",
  });
  expect(failures.map(line), `${failures.length} controle(s) abaixo de ${MIN} px`).toEqual([]);
}

/** Primeiro href da página que casa com o padrão (null se não houver). */
async function findHref(page: Page, from: string, pattern: RegExp): Promise<string | null> {
  await page.goto(from);
  // O Safari dá a página por aberta ainda no "Carregando…": a lista chega em seguida.
  await expect(page.getByRole("main").getByText("Carregando…")).toHaveCount(0);
  const hrefs = await page
    .locator("main a[href]")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.find((h) => pattern.test(h.split("?")[0] ?? "")) ?? null;
}

async function firstHref(page: Page, from: string, pattern: RegExp): Promise<string> {
  const href = await findHref(page, from, pattern);
  expect(href, `link ${pattern} em ${from}`).toBeTruthy();
  return href!;
}

test.describe.configure({ timeout: 900_000 });

test("páginas de entrada e site público", async ({ page }) => {
  const findings = await audit(page, [
    "/",
    "/login",
    "/signup",
    "/forgot-password",
    "/email-link?token_hash=teste&type=email",
    siteUrl(),
    siteUrl(undefined, "privacidade"),
  ]);
  await report(findings);
});

test("app da academia: dono", async ({ page }) => {
  await signIn(page, DEMO.owner, DEMO_PASSWORD);
  const student = await firstHref(page, `${DEMO_BASE}/students`, /\/students\/[0-9a-f-]{36}$/);
  const klass = await firstHref(page, `${DEMO_BASE}/classes`, /\/classes\/[0-9a-f-]{36}$/);
  const alert = await findHref(page, `${DEMO_BASE}/actions`, /\/actions\/[0-9a-f-]{36}$/);
  const metric = await findHref(page, `${DEMO_BASE}/results`, /\/results\/[a-z_-]+$/);
  const findings = await audit(page, [
    DEMO_BASE,
    `${DEMO_BASE}/students`,
    student,
    `${student}/edit`,
    `${DEMO_BASE}/students/new`,
    `${DEMO_BASE}/students/import`,
    `${DEMO_BASE}/students/photos`,
    `${DEMO_BASE}/students/portal`,
    `${DEMO_BASE}/students/import/undo`,
    `${DEMO_BASE}/classes`,
    klass,
    `${klass}/edit`,
    `${DEMO_BASE}/classes/new`,
    `${DEMO_BASE}/classes/no-class-days`,
    `${DEMO_BASE}/week`,
    `${DEMO_BASE}/attendance`,
    `${DEMO_BASE}/graduation`,
    `${DEMO_BASE}/graduation/confirm`,
    `${DEMO_BASE}/graduation/certificates`,
    `${DEMO_BASE}/graduation/rules`,
    `${DEMO_BASE}/finance`,
    `${DEMO_BASE}/finance?status=due_soon`,
    `${DEMO_BASE}/finance/cash?period=month`,
    `${DEMO_BASE}/finance/payments`,
    `${DEMO_BASE}/finance/plans`,
    `${DEMO_BASE}/finance/plans/new`,
    `${DEMO_BASE}/actions`,
    ...(alert ? [alert] : []),
    `${DEMO_BASE}/results`,
    `${DEMO_BASE}/results/before`,
    ...(metric ? [metric] : []),
    `${DEMO_BASE}/championships`,
    `${DEMO_BASE}/championships/new`,
    `${DEMO_BASE}/championships/medals`,
    `${DEMO_BASE}/leads`,
    `${DEMO_BASE}/leads/new`,
    `${DEMO_BASE}/leads/quarantine`,
    `${DEMO_BASE}/team`,
    `${DEMO_BASE}/instructors`,
    `${DEMO_BASE}/settings`,
    `${DEMO_BASE}/settings/site`,
    `${DEMO_BASE}/settings/actions`,
    `${DEMO_BASE}/settings/certificate`,
    `${DEMO_BASE}/settings/subscription`,
    `${DEMO_BASE}/settings/history`,
    `${DEMO_BASE}/settings/export`,
    "/account",
  ]);
  await report(findings);
});

test("app da academia: admin, professor e financeiro", async ({ page }) => {
  const findings: Finding[] = [];
  await signIn(page, DEMO.admin, DEMO_PASSWORD);
  findings.push(...(await audit(page, [DEMO_BASE, `${DEMO_BASE}/students`, `${DEMO_BASE}/team`])));
  await page.context().clearCookies();

  await signIn(page, DEMO.instructor, DEMO_PASSWORD);
  // A chamada: a de hoje, se já foi aberta; senão, a última aula da primeira turma que tiver uma.
  const roll = /\/attendance\/[0-9a-f-]{36}$/;
  let session = await findHref(page, `${DEMO_BASE}/attendance`, roll);
  if (!session) {
    const classes = await page
      .goto(`${DEMO_BASE}/classes`)
      .then(() =>
        page
          .locator("main a[href]")
          .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? "")),
      );
    for (const klass of classes.filter((h) => /\/classes\/[0-9a-f-]{36}$/.test(h))) {
      session = await findHref(page, klass, roll);
      if (session) break;
    }
  }
  expect(session, "nenhuma chamada aberta no seed para medir").toBeTruthy();
  findings.push(
    ...(await audit(page, [
      DEMO_BASE,
      `${DEMO_BASE}/attendance`,
      session!,
      `${DEMO_BASE}/classes`,
      `${DEMO_BASE}/graduation`,
    ])),
  );
  await page.context().clearCookies();

  await signIn(page, DEMO.financial, DEMO_PASSWORD);
  findings.push(...(await audit(page, [DEMO_BASE, `${DEMO_BASE}/finance`])));
  await report(findings);
});

test("portal do aluno e do responsável", async ({ page }) => {
  const findings: Finding[] = [];
  await signIn(page, PORTAL.student, DEMO_PASSWORD);
  findings.push(
    ...(await audit(page, [
      "/portal",
      "/portal/termos-e-privacidade",
      portalUrl(),
      portalUrl(undefined, "frequencia"),
      portalUrl(undefined, "graduacao"),
      portalUrl(undefined, "horarios"),
      portalUrl(undefined, "mensalidades"),
      portalUrl(undefined, "certificados"),
      portalUrl(undefined, "campeonatos"),
    ])),
  );
  await page.context().clearCookies();

  await signIn(page, PORTAL.guardian, DEMO_PASSWORD);
  findings.push(
    ...(await audit(page, [
      portalUrl(undefined, "", SEED_STUDENTS.lia),
      portalUrl(undefined, "mensalidades", SEED_STUDENTS.lia),
    ])),
  );
  await report(findings);
});

test("Mural: equipe e portal", async ({ page }) => {
  // Academia descartável: um recado valendo na Demo mudaria o Início do portal que outros specs medem.
  const academy = await createMuralAcademy(uniqueSuffix());
  const id = await publishAnnouncement(academy, {
    title: "Treino de competição",
    body: "Às 7h.",
    classIds: [academy.classes.competition],
    expiresOn: todayInAcademy(),
  });
  const mural = muralUrl(academy.slug);
  await signIn(page, academy.ownerEmail, PASSWORD);
  const findings = await audit(page, [mural, `${mural}/new`, `${mural}/${id}/edit`]);
  await page.context().clearCookies();

  await signIn(page, academy.students.competition.email, PASSWORD);
  findings.push(
    ...(await audit(page, [portalUrl(academy.slug), portalUrl(academy.slug, "recados")])),
  );
  await report(findings);
});

test("plataforma", async ({ page }) => {
  await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
  const findings = await audit(page, [
    "/platform",
    "/platform/academies",
    "/platform/plans",
    "/platform/billing-settings",
    "/platform/messages",
    "/platform/contract",
    "/platform/championships",
    "/platform/academies/academia-demo/site",
    "/platform/academies/academia-demo/subscription",
    "/app",
  ]);
  await report(findings);
});
