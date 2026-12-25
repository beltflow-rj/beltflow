import { expect, test } from "./fixtures";

import {
  addDaysIso,
  card,
  classIdByName,
  DEMO,
  DEMO_BASE,
  expectTapTarget,
  expectTimeRangesOnOneLineAt,
  expectWithinScreenWidth,
  freeStartTimeVia,
  PASSWORD,
  signIn,
  supabaseAs,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
  openAppMenu,
} from "./helpers";
import { addMember, createRollAcademy } from "./missed-rolls-helpers";
import { createMuralAcademy, muralUrl, publishAnnouncement } from "./mural-helpers";
import { portalUrl } from "./portal-helpers";

// Executado no projeto "mobile" (Pixel 7): nenhuma página pode ter rolagem horizontal.
async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("páginas públicas e autenticadas cabem na tela do celular", async ({ page }) => {
  for (const path of [
    "/",
    "/login",
    "/signup",
    "/forgot-password",
    // Abrir a página não gasta o token nem chama o Supabase.
    "/email-link?token_hash=teste&type=email",
  ]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
  await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
  for (const path of ["/app", "/platform", "/account"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
});

test("telas da academia cabem em 375 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const base = "/app/academia-demo";
  await signIn(page, "demo.dono@beltflow.test", "BeltFlow2026");

  // "Eduarda Gomes (fictício)" é a única do seed com esse nome e é menor, com responsável
  // vinculado: cobre a ficha completa e a edição do responsável.
  await page.goto(`${base}/students?q=eduarda`);
  const studentHref = await page
    .getByRole("main")
    .getByRole("listitem")
    .first()
    .getByRole("link")
    .getAttribute("href");
  expect(studentHref).toMatch(/\/students\/[0-9a-f-]{36}$/);
  await page.goto(studentHref!);
  const guardianHref = await page
    .getByRole("link", { name: /^Editar Responsável/ })
    .first()
    .getAttribute("href");
  expect(guardianHref).toMatch(/\/guardians\/[0-9a-f-]{36}\/edit\?from=/);

  for (const path of [
    base,
    `${base}/students`,
    `${base}/students/new`,
    studentHref!,
    `${studentHref}/edit`,
    guardianHref!,
    `${base}/instructors`,
    `${base}/team`,
    `${base}/settings`,
  ]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
});

test("a Equipe cabe em 320 px: nem botão, nem nome, nem e-mail saem cortados", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const academy = await createRollAcademy(uniqueSuffix());
  await addMember(academy, "instructor");
  const invited = await academy.owner.rpc("create_invitation", {
    p_academy_id: academy.academyId,
    p_email: `professora-convidada-${academy.slug}@beltflow.test`,
    p_role: "instructor",
  });
  expect(invited.error, invited.error?.message).toBeNull();
  await signIn(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/team`);
  await expect(page.getByRole("button", { name: "Salvar" }).first()).toBeVisible();
  // Quem corta é o cartão: a página não rola de lado, e o que passa da borda some sem aviso.
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main :is(p, a, span, button)")]
      .filter((el) => !el.closest(".sr-only"))
      .filter((el) => {
        const edge = el.closest("[data-slot=card]")?.getBoundingClientRect().right ?? innerWidth;
        const hides = getComputedStyle(el).overflowX !== "visible";
        return (
          el.getBoundingClientRect().right > edge || (hides && el.scrollWidth > el.clientWidth + 1)
        );
      })
      .map((el) => el.textContent),
  );
  expect(cut).toEqual([]);
});

test("o Mural cabe em 375 px, na equipe e no portal, com link e palavra compridos", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const academy = await createMuralAcademy(uniqueSuffix());
  const id = await publishAnnouncement(academy, {
    title: "A".repeat(80),
    body: `https://exemplo.test/${"a".repeat(300)}`,
    classIds: [academy.classes.adults, academy.classes.competition],
    expiresOn: todayInAcademy(),
  });
  const mural = muralUrl(academy.slug);
  await signIn(page, academy.ownerEmail, PASSWORD);
  await page.goto(mural);
  await expectNoHorizontalOverflow(page);
  for (const control of [
    page.getByRole("link", { name: "Novo recado" }),
    page.getByRole("button", { name: /^Copiar para o WhatsApp/ }),
    page.getByRole("link", { name: /^Editar/ }),
    page.getByRole("button", { name: /^Tirar do mural/ }),
  ]) {
    await expectWithinScreenWidth(page, control);
  }
  for (const [path, submit] of [
    [`${mural}/new`, "Publicar recado"],
    [`${mural}/${id}/edit`, "Salvar recado"],
  ] as const) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
    await expectWithinScreenWidth(page, page.getByLabel("Vale até"));
    await expectWithinScreenWidth(page, page.getByRole("button", { name: submit }));
  }
  await page.context().clearCookies();
  await signIn(page, academy.students.adults.email, PASSWORD);
  for (const path of [portalUrl(academy.slug), portalUrl(academy.slug, "recados")]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "A".repeat(80) })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test("turmas e chamada cabem em 375 px, com os controles principais à vista", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "demo.dono@beltflow.test", "BeltFlow2026");

  // Visão geral: o cabeçalho compacto (logotipo, conta e menu) e o card "Agenda de hoje", que leva à
  // tela Chamada. O menu abre numa folha, com "Frequência", "Turmas" e o "Sair" (44 px).
  await page.goto(DEMO_BASE);
  await expectNoHorizontalOverflow(page);
  await expectTapTarget(page.getByRole("link", { name: "BeltFlow, página inicial" }));
  await expectTapTarget(page.getByRole("button", { name: "Abrir menu" }));
  await expectTapTarget(page.locator('header a[href="/account"]'));
  await expectWithinScreenWidth(
    page,
    card(page, "Agenda de hoje").getByRole("link", { name: /^Ver todas/ }),
  );
  const nav = await openAppMenu(page);
  for (const name of ["Frequência", "Turmas"]) {
    await expectWithinScreenWidth(page, nav.getByRole("link", { name, exact: true }));
    // Menu com área de toque de 44 px.
    await expectTapTarget(nav.getByRole("link", { name, exact: true }));
  }
  await expectTapTarget(page.getByRole("button", { name: "Sair" }));
  await expectTapTarget(page.getByRole("button", { name: "Fechar menu" }));
  // Esc fecha a folha e devolve o foco ao botão do menu.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Abrir menu" })).toBeFocused();

  // Tela Chamada: dia, navegação, a aula de hoje do Treino livre e a aula extra.
  await page.goto(`${DEMO_BASE}/attendance`);
  await expectNoHorizontalOverflow(page);
  const morning = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: "Treino livre", exact: true }) })
    .filter({ hasText: "07:00–08:00" });
  for (const control of [
    page.getByRole("link", { name: "Ontem", exact: true }),
    page.getByRole("link", { name: "Hoje", exact: true }),
    page.getByLabel("Outro dia"),
    page.getByRole("button", { name: "Ver dia" }),
    // Fechada hoje, o dono ainda corrige: "Ver ou corrigir" (tests-T6).
    morning
      .getByRole("button", { name: /^Abrir chamada/ })
      .or(morning.getByRole("link", { name: /^(Continuar chamada|Ver chamada|Ver ou corrigir)/ })),
    page.getByRole("button", { name: "Abrir aula extra" }),
  ]) {
    await expectWithinScreenWidth(page, control);
  }
  await page.getByRole("link", { name: "Ontem", exact: true }).click();
  await expect(page).toHaveURL(/\/attendance\?date=\d{4}-\d{2}-\d{2}$/);
  await expectNoHorizontalOverflow(page);

  // Turmas: lista, arquivadas e cadastro.
  await page.goto(`${DEMO_BASE}/classes`);
  await expectNoHorizontalOverflow(page);
  await expectWithinScreenWidth(page, page.getByRole("link", { name: "Nova turma" }));
  const classLink = page.getByRole("link", { name: /Treino livre/ });
  await expectWithinScreenWidth(page, classLink);
  const classHref = await classLink.getAttribute("href");
  expect(classHref).toMatch(/\/classes\/[0-9a-f-]{36}$/);

  // Link de texto solto é sublinhado (no toque não existe "passar o mouse").
  await expect(page.getByRole("link", { name: "Ver turmas arquivadas" })).toHaveCSS(
    "text-decoration-line",
    "underline",
  );
  await page.goto(`${DEMO_BASE}/classes?archived=1`);
  await expectNoHorizontalOverflow(page);
  await expectWithinScreenWidth(
    page,
    page.getByRole("link", { name: "Voltar para a lista principal" }),
  );

  await page.goto(`${DEMO_BASE}/classes/new`);
  await expectNoHorizontalOverflow(page);
  for (const control of [
    page.getByLabel("Nome da turma"),
    page.getByLabel("Dia", { exact: true }),
    page.getByLabel("Início", { exact: true }),
    page.getByRole("button", { name: "Adicionar horário" }),
    page.getByRole("button", { name: "Cadastrar turma" }),
  ]) {
    await expectWithinScreenWidth(page, control);
  }

  // Turma: ações, matrícula e últimas aulas; e a edição.
  await page.goto(classHref!);
  await expectNoHorizontalOverflow(page);
  for (const control of [
    page.getByRole("link", { name: "Editar turma" }),
    page.getByRole("button", { name: "Arquivar turma" }),
    page.getByLabel("Buscar aluno"),
    page.getByRole("button", { name: /^Remover da turma: / }).first(),
  ]) {
    await expectWithinScreenWidth(page, control);
  }
  // Primeiro link da LISTA de aulas (canceladas também abrem a chamada). Fora da lista fica o
  // "Ir para a Chamada de hoje": os testes da chamada criam aulas extras canceladas hoje, que podem
  // ocupar todas as linhas mais recentes.
  const rollLink = card(page, "Últimas aulas").getByRole("list").getByRole("link").first();
  await expectWithinScreenWidth(page, rollLink);
  expect(await rollLink.getAttribute("href")).toMatch(/\/attendance\/[0-9a-f-]{36}$/);
  // A chamada aberta abaixo é a aula não cancelada mais recente da turma até hoje (do seed), lida no
  // banco: a lista da tela pode estar tomada por aulas extras canceladas pelos testes da chamada.
  const ownerApi = await supabaseAs(DEMO.owner);
  const { data: lastSession, error: lastError } = await ownerApi
    .from("class_sessions")
    .select("id")
    .eq("class_id", classHref!.split("/").pop()!)
    .neq("status", "cancelled")
    .lte("session_date", todayInAcademy())
    .order("session_date", { ascending: false })
    .order("starts_at", { ascending: false })
    .limit(1)
    .single();
  expect(lastError).toBeNull();
  const rollHref = `${DEMO_BASE}/attendance/${lastSession!.id}`;

  await page.goto(`${classHref}/edit`);
  await expectNoHorizontalOverflow(page);
  await expectWithinScreenWidth(page, page.getByRole("button", { name: "Salvar turma" }));

  // Chamada de uma aula: o dono corrige a qualquer tempo, então os botões aparecem.
  await page.goto(rollHref!);
  await expectNoHorizontalOverflow(page);
  const firstRow = page
    .getByRole("region", { name: "Alunos da turma" })
    .getByRole("listitem")
    .first();
  for (const name of ["Presente", "Falta", "Justificada"]) {
    const button = firstRow.getByRole("button", { name, exact: true });
    await expectWithinScreenWidth(page, button);
    await expectTapTarget(button);
  }
  await expectWithinScreenWidth(page, page.getByRole("button", { name: "Incluir avulso" }));
  await expectWithinScreenWidth(page, page.getByRole("button", { name: "Trocar professor" }));

  // Ficha do aluno com as seções Turmas e Frequência (matrícula 0001, adulto com aulas).
  await page.goto(`${DEMO_BASE}/students?q=0001`);
  const student = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: "Matrícula 0001" })
    .getByRole("link")
    .first();
  const studentHref = await student.getAttribute("href");
  expect(studentHref).toMatch(/\/students\/[0-9a-f-]{36}$/);
  await page.goto(studentHref!);
  await expectNoHorizontalOverflow(page);
  await expectWithinScreenWidth(page, page.getByLabel("Matricular em turma"));
  await expectWithinScreenWidth(page, card(page, "Frequência").getByText(/^\d{1,3}%$/));
});

test("horários não quebram no travessão em nenhuma largura de celular, de 320 a 430 px (Chamadas em aberto e Turmas)", async ({
  page,
}) => {
  // Uma aula extra de ontem, aberta: aparece em "Chamadas em aberto" na tela Chamada de hoje.
  const owner = await supabaseAs(DEMO.owner);
  const classId = await classIdByName(owner, "Treino livre");
  const yesterday = addDaysIso(todayInAcademy(), -1);
  const time = await freeStartTimeVia(owner, classId, yesterday);
  const opened = await owner.rpc("open_session", {
    p_class_id: classId,
    p_schedule_id: null as unknown as string,
    p_session_date: yesterday,
    p_start_time: time,
    p_duration_minutes: 60,
  });
  expect(opened.error).toBeNull();
  try {
    await signIn(page, "demo.dono@beltflow.test", "BeltFlow2026");
    // A quebra depende da largura (o aviso da chamada quebrava só entre 332 e 368 px): a página
    // passa por todas as larguras de 320 a 430 px, de 2 em 2, sem recarregar
    // (ux-E2E-HORARIOS-SO-320-375).
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${DEMO_BASE}/attendance`);
    const open = page
      .getByRole("region", { name: "Chamadas em aberto" })
      .getByRole("listitem")
      .filter({ hasText: time });
    await expect(open).toBeVisible();
    expect(await expectTimeRangesOnOneLineAt(page, open)).toBeGreaterThan(0);
    for (const width of [320, 430]) {
      await page.setViewportSize({ width, height: 812 });
      await expectNoHorizontalOverflow(page);
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${DEMO_BASE}/classes`);
    // O Safari dá a página por aberta ainda no "Carregando…".
    await expect(page.getByRole("main").getByText("Carregando…")).toHaveCount(0);
    expect(await expectTimeRangesOnOneLineAt(page, page.getByRole("main"))).toBeGreaterThan(0);
    for (const width of [320, 430]) {
      await page.setViewportSize({ width, height: 812 });
      await expectNoHorizontalOverflow(page);
    }
  } finally {
    // A aula de teste sai das "Chamadas em aberto" dos próximos dias.
    const { error } = await owner.rpc("cancel_session", {
      p_session_id: opened.data!,
      p_reason: "Aula de teste do E2E",
    });
    expect(error).toBeNull();
  }
});
