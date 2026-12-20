import { expect, type Page, test } from "@playwright/test";

import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  getConfirmationLink,
  PASSWORD,
  SUPER_ADMIN,
  signIn,
  supabaseAnon,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";

// Sprint 06b — histórico de alterações (plano, seção 7, C9; contrato 06b, seção 4). O dono vê e
// filtra; admin, professor e financeiro recebem 404; nada sensível aparece; "Carregar mais"
// funciona; outra academia fica isolada; no celular, os filtros abrem numa folha. Re-executável
// sem `npm run db:reset`: cada teste cria o próprio aluno ou plano com um sufixo único e os
// arquiva no fim.

const HISTORY = `${DEMO_BASE}/settings/history`;
const DEMO_ACADEMY_ID = "d0000000-0000-4000-8000-000000000001";

/** Entra com outra pessoa (sem depender do botão "Sair", que no celular fica no menu). */
async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

/** As linhas da linha do tempo (uma por alteração). */
function rows(page: Page) {
  return page.locator("li[data-entry-id]");
}

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "no celular, só o teste da folha de filtros");

  test("o dono abre pelas Configurações, vê a alteração e filtra por tipo e por pessoa", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const planName = `Plano Histórico ${suffix}`;
    const owner = await supabaseAs(DEMO.owner);
    const created = await owner.rpc("save_membership_plan", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_plan_id: null as unknown as string,
      p_name: planName,
      p_amount_cents: 12345,
      p_description: `Descrição secreta ${suffix}`,
    });
    expect(created.error, created.error?.message).toBeNull();
    try {
      await loginAs(page, DEMO.owner);
      await page.goto(`${DEMO_BASE}/settings`);
      await page.getByRole("link", { name: "Ver histórico" }).click();
      await expect(page).toHaveURL(HISTORY);
      await expect(page.getByRole("heading", { name: "Histórico de alterações" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Hoje" })).toBeVisible();

      const line = rows(page).filter({ hasText: planName });
      await expect(line).toHaveCount(1);
      await expect(line).toContainText(`criou um plano: ${planName}`);
      await expect(line).toContainText("Valor: R$ 123,45");
      await expect(line).toContainText("Descrição: preenchido");
      await expect(page.locator("main")).not.toContainText(`Descrição secreta ${suffix}`);

      // Tipo "Pagamentos": o plano continua; "Alunos e responsáveis": some.
      // O tipo fica em pílulas (links): um toque filtra.
      const filters = page.getByRole("navigation", { name: "Filtrar o histórico" });
      await waitForHydration(filters.getByRole("button", { name: "Filtrar" }));
      await filters.getByRole("link", { name: "Pagamentos", exact: true }).click();
      await expect(page).toHaveURL(/kind=payments/);
      await expect(filters.getByRole("link", { name: "Pagamentos", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(rows(page).filter({ hasText: planName })).toHaveCount(1);
      await expect(filters).toContainText("Pagamentos");

      await filters.getByRole("link", { name: "Alunos e responsáveis", exact: true }).click();
      await expect(page).toHaveURL(/kind=students/);
      await expect(rows(page).filter({ hasText: planName })).toHaveCount(0);

      // Pessoa: só o que a professora do seed fez (o plano foi do dono).
      await filters.getByRole("link", { name: "Todos os tipos", exact: true }).click();
      await expect(page).not.toHaveURL(/kind=/);
      await waitForHydration(filters.getByRole("button", { name: "Filtrar" }));
      await filters.getByLabel("Pessoa").selectOption({ label: "Professora Convidada (teste)" });
      await filters.getByRole("button", { name: "Filtrar" }).click();
      await expect(page).toHaveURL(/person=/);
      await expect(rows(page).filter({ hasText: planName })).toHaveCount(0);
      await expect(rows(page).first()).toContainText("Professora Convidada (teste)");
      expect(
        await rows(page).evaluateAll(
          (items) =>
            items.filter((item) => !item.textContent?.includes("Professora Convidada")).length,
        ),
      ).toBe(0);

      await page.getByRole("link", { name: "Limpar filtros" }).click();
      await expect(page).toHaveURL(HISTORY);
      await expect(rows(page).filter({ hasText: planName })).toHaveCount(1);
    } finally {
      const archived = await owner.rpc("set_plan_archived", {
        p_plan_id: created.data!,
        p_archived: true,
      });
      expect(archived.error, archived.error?.message).toBeNull();
    }
  });

  test("nada sensível aparece: e-mail, telefone, data de nascimento e o nome antigo", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const email = `segredo.${suffix}@exemplo.test`;
    const phone = "21987654321";
    const oldName = `Nome Antigo Secreto ${suffix}`;
    const newName = `Aluno Histórico ${suffix}`;
    const owner = await supabaseAs(DEMO.owner);
    const created = await owner.rpc("create_student", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_full_name: oldName,
      p_birth_date: "1991-04-05",
      p_email: email,
      p_phone: phone,
      p_status: "active",
      p_enrolled_on: null as unknown as string,
      p_declared_belt: null as unknown as "white",
      p_declared_degree: null as unknown as number,
      p_notice_version: "v1",
    });
    expect(created.error, created.error?.message).toBeNull();
    const studentId = created.data!;
    try {
      const renamed = await owner.rpc("update_student", {
        p_student_id: studentId,
        p_full_name: newName,
        p_birth_date: "1991-04-05",
        p_email: email,
        p_phone: phone,
        p_enrolled_on: null as unknown as string,
        p_declared_belt: null as unknown as "white",
        p_declared_degree: null as unknown as number,
      });
      expect(renamed.error, renamed.error?.message).toBeNull();

      await loginAs(page, DEMO.owner);
      await page.goto(`${HISTORY}?kind=students`);
      const lines = rows(page).filter({ hasText: newName });
      await expect(lines.filter({ hasText: "cadastrou um aluno" })).toHaveCount(1);
      await expect(lines.filter({ hasText: "alterou um aluno" })).toContainText("Nome: alterado");
      await expect(lines.filter({ hasText: "cadastrou um aluno" })).toContainText(
        "E-mail: preenchido",
      );
      const text = await page.locator("main").innerText();
      for (const secret of [email, phone, "(21) 98765-4321", oldName, "05/04/1991", "1991-04-05"])
        expect(text, secret).not.toContain(secret);

      // A API também não entrega o audit_logs cru, nem ao dono.
      const direct = await owner.from("audit_logs").select("id").limit(1);
      expect(direct.error?.code).toBe("42501");
      expect(direct.data).toBeNull();
    } finally {
      const archived = await owner.rpc("set_student_archived", {
        p_student_id: studentId,
        p_archived: true,
      });
      expect(archived.error, archived.error?.message).toBeNull();
    }
  });

  test('"Carregar mais" traz a página seguinte, sem repetir linhas', async ({ page }) => {
    await loginAs(page, DEMO.owner);
    await page.goto(HISTORY);
    await expect(rows(page)).toHaveCount(50);
    const ids = () => rows(page).evaluateAll((items) => items.map((i) => i.dataset.entryId));
    const before = await ids();
    const more = page.getByRole("button", { name: "Carregar mais" });
    await waitForHydration(more);
    await more.click();
    await expect.poll(() => rows(page).count()).toBeGreaterThan(50);
    const after = await ids();
    expect(after.slice(0, 50)).toEqual(before);
    expect(new Set(after).size).toBe(after.length);
    // Mais novo primeiro: os ids da página seguinte são menores que os da primeira.
    expect(Math.max(...after.slice(50).map(Number))).toBeLessThan(Math.min(...before.map(Number)));
  });

  for (const [role, email] of [
    ["administrador", DEMO.admin],
    ["professor", DEMO.instructor],
    ["financeiro", DEMO.financial],
  ] as const) {
    test(`${role} recebe 404 e não vê o link`, async ({ page }) => {
      await loginAs(page, email);
      await page.goto(HISTORY);
      await expectNotFound(page);
      if (email === DEMO.admin) {
        await page.goto(`${DEMO_BASE}/settings`);
        await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Ver histórico" })).toHaveCount(0);
      }
      // Nem pela API: a RPC recusa.
      const client = await supabaseAs(email);
      const feed = await client.rpc("audit_feed", { p_academy_id: DEMO_ACADEMY_ID });
      expect(feed.error?.message).toBe("forbidden");
    });
  }

  test("outra academia fica isolada: o dono de lá não vê o histórico da Demo, nem o contrário", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const slug = `historico-e2e-${id}`;
    const ownerEmail = `mestre-historico-${id}@beltflow.test`;
    const admin = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const created = await admin.rpc("create_academy", {
      p_name: `Academia Histórico E2E ${id}`,
      p_slug: slug,
      p_owner_email: ownerEmail,
    });
    expect(created.error, created.error?.message).toBeNull();
    const signUp = await supabaseAnon().auth.signUp({
      email: ownerEmail,
      password: PASSWORD,
      options: { data: { full_name: `Mestre Histórico ${id}` } },
    });
    expect(signUp.error, signUp.error?.message).toBeNull();
    const confirmation = await fetch(await getConfirmationLink(ownerEmail), { redirect: "manual" });
    expect(confirmation.status).toBeLessThan(400);
    const other = await supabaseAs(ownerEmail, PASSWORD);
    const accepted = await other.rpc("accept_invitation", {
      p_token: created.data![0]!.invitation_token,
    });
    expect(accepted.error, accepted.error?.message).toBeNull();

    // O dono da outra academia: vê o próprio histórico, e nada da Demo.
    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(`/app/${slug}/settings/history`);
    await expect(page.getByRole("heading", { name: "Histórico de alterações" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("Academia Demo");
    await page.goto(HISTORY);
    await expectNotFound(page);
    const feed = await other.rpc("audit_feed", { p_academy_id: DEMO_ACADEMY_ID });
    expect(feed.error?.message).toBe("forbidden");

    // O dono da Demo também não abre o da outra academia.
    await loginAs(page, DEMO.owner);
    await page.goto(`/app/${slug}/settings/history`);
    await expectNotFound(page);
  });
});

test.describe("celular", () => {
  test.skip(({ isMobile }) => !isMobile, "a folha de filtros é do celular");

  test("os filtros abrem numa folha de baixo", async ({ page }) => {
    await loginAs(page, DEMO.owner);
    await page.goto(HISTORY);
    const open = page.getByRole("button", { name: /^Filtros:/ });
    await waitForHydration(open);
    await expect(page.getByRole("button", { name: "Filtrar", exact: true })).toBeHidden();
    await open.click();
    const sheet = page.getByRole("dialog", { name: "Filtrar o histórico" });
    await expect(sheet).toBeVisible();
    // O tipo, na folha, também é em pílulas (rádios com o rótulo como pílula).
    await sheet.getByText("Graduações e certificados", { exact: true }).click();
    await expect(sheet.getByRole("radio", { name: "Graduações e certificados" })).toBeChecked();
    await sheet.getByRole("button", { name: "Ver alterações" }).click();
    await expect(page).toHaveURL(/kind=graduation/);
    await expect(page.getByRole("button", { name: /Graduações e certificados/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
