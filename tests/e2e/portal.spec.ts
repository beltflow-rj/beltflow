import { expect, type Page, test } from "./fixtures";

import {
  createOtherAcademy,
  DEMO_ACADEMY_ID,
  letterSuffix,
  type OtherAcademy,
} from "./certificates-helpers";
import { DEMO, expectNotFound, PASSWORD, supabaseAs, waitForHydration } from "./helpers";
import {
  birthDateYearsAgo,
  cleanupPortalStudents,
  confirmTwoStep,
  createGuardian,
  createStudent,
  DEMO_SLUG,
  guardianEditUrl,
  inviteFromSection,
  linkLegalGuardian,
  loginAs,
  otherSession,
  PORTAL,
  PORTAL_TERMS_VERSION,
  portalAccessSection,
  portalPdfUrl,
  portalUrl,
  SEED_STUDENTS,
  seedPortalData,
  sha256,
  signUpAndAccept,
  studentFichaUrl,
  teamPdfUrl,
  uniqueEmail,
} from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 07a — portais do aluno e do responsável (plano, seção 9: P1, P2, P3, P4 e P7).
// P1 e P2 rodam nos dois projetos (desktop e mobile); o resto, só no desktop (o celular tem o
// portal-mobile.spec.ts, P8). Re-executável sem `npm run db:reset` (ver portal-helpers.ts).

/** GET com a sessão da página (cookies do navegador), sem seguir redirecionamento. */
async function getWithSession(page: Page, href: string) {
  return page.request.get(href, { failOnStatusCode: false, maxRedirects: 0 });
}

async function expectPortal404(page: Page, href: string) {
  await page.goto(href);
  await expectNotFound(page);
  // Dentro do portal, a saída é o portal, nunca o painel da equipe.
  await expect(page.getByRole("link", { name: "Voltar ao portal" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar ao painel" })).toHaveCount(0);
}

/** O responsável está vendo este filho: o "Acompanhando:" do topo aponta para ele. */
async function expectFollowing(page: Page, fullName: string) {
  const switcher = page.getByRole("navigation", { name: "Escolher aluno" });
  const current = switcher.locator('a[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveAttribute("title", fullName);
}

// ---------------------------------------------------------------------------------------------
// P1 — acesso próprio
// ---------------------------------------------------------------------------------------------

test.describe("P1 — o aluno vê só os próprios dados", () => {
  let other: OtherAcademy;
  let otherStudentId: string;

  test.beforeAll(async () => {
    other = await createOtherAcademy(`portal-${letterSuffix()}`);
    const owner = await other.owner();
    const { data, error } = await owner
      .from("students")
      .select("id")
      .eq("academy_id", other.academyId)
      .limit(1)
      .single();
    expect(error, error?.message).toBeNull();
    otherStudentId = data!.id;
  });

  test("depois de entrar, a Bia cai no Início dela, com a faixa, a mensalidade e os certificados dela", async ({
    page,
  }) => {
    const seed = await seedPortalData();
    await loginAs(page, PORTAL.student);
    // Só tem o portal (nenhum vínculo de equipe): o login leva direto ao Início da academia.
    await page.waitForURL((url) => url.pathname === portalUrl());

    await expect(page.getByRole("heading", { level: 1, name: "Oss, Bia!" })).toBeVisible();
    await expect(page.getByText("A sua faixa hoje:")).toBeVisible();
    await expect(page.getByText("Roxa", { exact: true })).toBeVisible();
    // Mensalidade mais próxima (a de dezembro do seed, em aberto) e nada de botão de pagar.
    await expect(page.getByRole("heading", { name: "Mensalidade", exact: true })).toBeVisible();
    await expect(page.getByText("O pagamento é feito direto com a academia.")).toBeVisible();
    await expect(page.getByRole("button", { name: /pagar/i })).toHaveCount(0);
    // Um Beltinho só no Início (Sprint 10c, A5): o da Faixa, no destaque; o cartão da mensalidade
    // em aberto não traz mais o Beltinho em Guarda.
    await expect(page.locator('[data-slot="beltinho"]')).toHaveCount(1);
    await expect(page.locator('img[src*="beltinho-guarda"]')).toHaveCount(0);
    // Uma conta só de aluno: sem seletor de filhos.
    await expect(page.getByRole("navigation", { name: "Escolher aluno" })).toHaveCount(0);
    // Nada de outros alunos.
    for (const name of ["Lia Ramos", "Davi Ramos", "Rui Quase Dezoito", "Leo Bissexto"]) {
      await expect(page.getByText(name)).toHaveCount(0);
    }

    // Certificados: só o ativo dela; o cancelado e o do Bruno não aparecem.
    await page
      .getByRole("navigation", { name: "Portal" })
      .getByRole("link", { name: "Certificados" })
      .click();
    await page.waitForURL((url) => url.pathname === portalUrl(DEMO_SLUG, "certificados"));
    await expect(
      page.getByRole("heading", { name: `Certificado nº ${seed.biaActive.number}` }),
    ).toBeVisible();
    await expect(page.getByText(`Certificado nº ${seed.biaRevoked.number}`)).toHaveCount(0);
    await expect(page.getByText(`Certificado nº ${seed.brunoActive.number}`)).toHaveCount(0);

    // As outras abas abrem com o título certo (dados da própria conta).
    for (const [segment, title] of [
      ["graduacao", "Graduação"],
      ["frequencia", "Frequência"],
      ["mensalidades", "Mensalidades"],
      ["horarios", "Horários"],
    ] as const) {
      await page.goto(portalUrl(DEMO_SLUG, segment));
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    }
    // O próprio id no ?aluno= também vale.
    await page.goto(portalUrl(DEMO_SLUG, "", seed.bia));
    await expect(page.getByRole("heading", { level: 1, name: "Oss, Bia!" })).toBeVisible();
  });

  test("id de outro aluno, de outra academia e slug de outra academia dão 404", async ({
    page,
  }) => {
    const seed = await seedPortalData();
    await loginAs(page, PORTAL.student);

    // Outro aluno da mesma academia (um adulto, uma criança, o filho de outro responsável).
    for (const id of [seed.bruno, SEED_STUDENTS.lia, SEED_STUDENTS.leo, SEED_STUDENTS.caio]) {
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", id));
      await expectPortal404(page, portalUrl(DEMO_SLUG, "mensalidades", id));
    }
    // Aluno de outra academia, pelo slug da Demo.
    await expectPortal404(page, portalUrl(DEMO_SLUG, "", otherStudentId));
    // Slug de outra academia (com e sem o próprio id), e um slug que não existe.
    await expectPortal404(page, portalUrl(other.slug));
    await expectPortal404(page, portalUrl(other.slug, "certificados", seed.bia));
    await expectPortal404(page, portalUrl(other.slug, "", otherStudentId));
    await expectPortal404(page, portalUrl(`nao-existe-${letterSuffix()}`));
    // Lixo no ?aluno=.
    await expectPortal404(page, `${portalUrl()}?aluno=nao-e-um-uuid`);

    // PDF por UUID conhecido: o certificado de outro aluno e o de outra academia.
    for (const href of [
      portalPdfUrl(seed.brunoActive.id),
      portalPdfUrl(other.certificateId),
      portalPdfUrl(other.certificateId, other.slug),
      portalPdfUrl(seed.biaActive.id, other.slug),
    ]) {
      expect((await getWithSession(page, href)).status(), href).toBe(404);
    }

    // A conta do portal não abre a área da equipe (o 404 de lá é o da equipe).
    await page.goto(`/app/${DEMO_SLUG}`);
    await expectNotFound(page);
  });

  test("sem sessão, o portal manda para o login e volta depois", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto(portalUrl(DEMO_SLUG, "certificados"));
    await page.waitForURL((url) => url.pathname === "/login");
    expect(new URL(page.url()).searchParams.get("next")).toBe(portalUrl(DEMO_SLUG, "certificados"));
    // O PDF também não sai sem sessão.
    const seed = await seedPortalData();
    expect((await getWithSession(page, portalPdfUrl(seed.biaActive.id))).status()).not.toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
// P2 — vínculo do responsável (contas do seed)
// ---------------------------------------------------------------------------------------------

test.describe("P2 — o responsável vê só os filhos menores com vínculo conferido", () => {
  test("o conferido vê a Lia e o Davi, troca entre os dois e mais ninguém", async ({ page }) => {
    const seed = await seedPortalData();
    await loginAs(page, PORTAL.guardian);
    // Dois filhos: o login leva à escolha.
    await page.waitForURL((url) => url.pathname === "/portal");
    await expect(page.getByRole("heading", { name: "Escolha quem acompanhar" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Lia Ramos \(fictício\)/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Davi Ramos \(fictício\)/ })).toBeVisible();
    for (const name of ["Rui Quase Dezoito", "Caio Dezoito", "Leo Bissexto", "Bia Ex-azul"]) {
      await expect(page.getByText(name)).toHaveCount(0);
    }

    await page.getByRole("link", { name: /Davi Ramos \(fictício\)/ }).click();
    await page.waitForURL(
      (url) => url.pathname === portalUrl() && url.searchParams.get("aluno") === SEED_STUDENTS.davi,
    );
    await expectFollowing(page, "Davi Ramos (fictício)");
    await expect(page.getByText("Acompanhando:")).toBeVisible();
    await expect(page.getByText("A faixa de Davi hoje:")).toBeVisible();

    // O seletor dos filhos troca de aluno e mantém a aba.
    const switcher = page.getByRole("navigation", { name: "Escolher aluno" });
    await expect(switcher.getByRole("link")).toHaveCount(2);
    await page.goto(portalUrl(DEMO_SLUG, "frequencia", SEED_STUDENTS.davi));
    const lia = switcher.getByRole("link", { name: /Lia Ramos/ });
    await waitForHydration(lia);
    await lia.click();
    await page.waitForURL(
      (url) =>
        url.pathname === portalUrl(DEMO_SLUG, "frequencia") &&
        url.searchParams.get("aluno") === SEED_STUDENTS.lia,
    );
    await expect(page.getByText("A presença de Lia Ramos (fictício) nos treinos")).toBeVisible();

    // Quem não é filho conferido e menor: 404, em qualquer aba.
    for (const id of [SEED_STUDENTS.rui, SEED_STUDENTS.caio, SEED_STUDENTS.leo, seed.bia]) {
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", id));
      await expectPortal404(page, portalUrl(DEMO_SLUG, "certificados", id));
    }
  });

  test("o não conferido não vê nada: só o aviso de que a academia precisa confirmar", async ({
    page,
  }) => {
    await loginAs(page, PORTAL.unverified);
    await page.waitForURL((url) => url.pathname === "/portal");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "A academia ainda precisa confirmar o seu vínculo",
      }),
    ).toBeVisible();
    await expect(page.getByText("Leo Bissexto")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Portal" })).toHaveCount(0);

    await expectPortal404(page, portalUrl());
    await expectPortal404(page, portalUrl(DEMO_SLUG, "", SEED_STUDENTS.leo));
    await expectPortal404(page, portalUrl(DEMO_SLUG, "mensalidades", SEED_STUDENTS.leo));
  });
});

// ---------------------------------------------------------------------------------------------
// P3 — menor não ganha conta
// ---------------------------------------------------------------------------------------------

test.describe("P3 — menor não recebe convite", () => {
  test.skip(({ isMobile }) => isMobile, "Telas da equipe: roda no desktop.");

  // O seed calcula as idades no dia em que roda: no dia seguinte o Rui já teria 18 anos completos.
  test.beforeAll(() => {
    psql(
      `update public.students s set birth_date = (t.today - interval '18 years')::date + t.days
         from (select (now() at time zone 'America/Sao_Paulo')::date as today, id, days
                 from (values ('${SEED_STUDENTS.rui}'::uuid, 1), ('${SEED_STUDENTS.caio}'::uuid, 0)) v (id, days)) t
        where s.id = t.id`,
    );
  });

  test("a ficha do menor não oferece o convite e o banco recusa; com 18 anos completos, oferece", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    await loginAs(page, DEMO.owner);

    // Lia (9 anos) e Rui (17 anos e 364 dias): a frase dos menores e nenhum "Convidar".
    for (const id of [SEED_STUDENTS.lia, SEED_STUDENTS.rui]) {
      await page.goto(studentFichaUrl(id));
      const section = portalAccessSection(page);
      await expect(section).toBeVisible();
      await expect(
        section.getByText("Menores não têm conta: quem acompanha é o responsável."),
      ).toBeVisible();
      await expect(section.getByRole("button", { name: "Convidar" })).toHaveCount(0);

      // Mesmo pela API (como o app chama), o banco recusa.
      const refused = await owner.rpc("create_portal_invitation", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_kind: "student",
        p_target_id: id,
      });
      expect(refused.error?.message).toBe("portal_minor_no_account");
    }

    // Caio, 18 anos completos hoje (com o convite do seed vencido): a ficha oferece o convite.
    await page.goto(studentFichaUrl(SEED_STUDENTS.caio));
    const caio = portalAccessSection(page);
    await expect(caio.getByText("Convite vencido")).toBeVisible();
    await expect(caio.getByText("Menores não têm conta")).toHaveCount(0);
    await expect(caio.getByRole("button", { name: "Convidar" })).toBeVisible();
    // O convite vencido já não funciona: só "Convidar" de novo, sem "Revogar convite".
    await expect(caio.getByRole("button", { name: "Revogar convite" })).toHaveCount(0);

    // Na lista, o convite vencido não conta como "Convite pendente": o Caio fica em "Sem acesso".
    const list = (portal: string) =>
      `/app/${DEMO_SLUG}/students?portal=${portal}&q=${encodeURIComponent("Caio Dezoito")}`;
    await page.goto(list("pending"));
    await expect(page.getByRole("link", { name: /Caio Dezoito/ })).toHaveCount(0);
    await page.goto(list("none"));
    await expect(page.getByRole("link", { name: /Caio Dezoito/ }).first()).toBeVisible();
  });
});

// ---------------------------------------------------------------------------------------------
// P4 — convite, aceite e revogação; P2 com a situação criada pela tela da equipe
// ---------------------------------------------------------------------------------------------

test.describe("P4 — convite do portal: aceite, uso único e revogação", () => {
  test.skip(({ isMobile }) => isMobile, "Fluxo completo com contas novas: roda no desktop.");

  test.afterEach(async () => {
    await cleanupPortalStudents();
  });

  test("aluno adulto: a equipe convida na ficha, ele cria a conta, aceita, entra; o link não serve de novo; revogar corta na hora", async ({
    page,
    browser,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const suffix = letterSuffix();
    const email = uniqueEmail("portal-aluno");
    const name = `Rita Portal ${suffix}`;
    const studentId = await createStudent(owner, {
      name,
      birthDate: birthDateYearsAgo(30),
      email,
    });

    // 1. A equipe (dono) convida pela ficha.
    const team = await otherSession(browser, testInfo);
    const teamPage = await team.newPage();
    try {
      await loginAs(teamPage, DEMO.owner);
      await teamPage.goto(studentFichaUrl(studentId));
      await expect(portalAccessSection(teamPage).getByText("Sem acesso")).toBeVisible();
      const token = await inviteFromSection(teamPage);
      await teamPage.reload();
      await expect(portalAccessSection(teamPage).getByText("Convite pendente")).toBeVisible();

      // 2. A pessoa abre o link, cria a conta, vê os termos, aceita e entra no portal.
      await signUpAndAccept(page, token, name, email);
      await expect(page.getByRole("heading", { level: 1, name: "Oss, Rita!" })).toBeVisible();
      // O aviso do aceite aparece uma vez: o `?bem-vindo=1` sai da URL e não volta ao recarregar.
      await expect(
        page.getByRole("status").filter({ hasText: "Pronto, acesso liberado." }),
      ).toBeVisible();
      await expect.poll(() => new URL(page.url()).searchParams.has("bem-vindo")).toBe(false);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Oss, Rita!" })).toBeVisible();
      await expect(page.getByText("Pronto, acesso liberado.")).toHaveCount(0);
      const { data: invitation } = await owner
        .from("portal_invitations")
        .select("accepted_at, accepted_terms_version")
        .eq("student_id", studentId)
        .single();
      expect(invitation?.accepted_at).not.toBeNull();
      expect(invitation?.accepted_terms_version).toBe(PORTAL_TERMS_VERSION);

      // 3. O mesmo link de novo: a tela leva ao portal. No banco, repetir com a mesma conta devolve a
      // academia sem gravar nada (a resposta do primeiro aceite pode ter se perdido); outra conta é
      // recusada.
      await page.goto(`/invite/portal/${token}`);
      await expect(
        page.getByText("Este convite já foi aceito. Entre no portal pela sua conta."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Aceitar convite" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Ir para o portal" })).toHaveAttribute(
        "href",
        "/portal",
      );
      const self = await supabaseAs(email, PASSWORD);
      const again = await self.rpc("accept_portal_invitation", {
        p_token: token,
        p_terms_version: PORTAL_TERMS_VERSION,
      });
      expect(again.error, again.error?.message).toBeNull();
      expect(again.data).toBe(DEMO_SLUG);
      const { data: afterAgain } = await owner
        .from("portal_invitations")
        .select("accepted_at, accepted_terms_version")
        .eq("student_id", studentId)
        .single();
      expect(afterAgain).toEqual({
        accepted_at: invitation!.accepted_at,
        accepted_terms_version: invitation!.accepted_terms_version,
      });
      const stranger = await supabaseAs(PORTAL.unverified);
      const strangerTry = await stranger.rpc("accept_portal_invitation", {
        p_token: token,
        p_terms_version: PORTAL_TERMS_VERSION,
      });
      expect(strangerTry.error?.message).toBe("portal_invitation_closed");

      // 4. A equipe vê o acesso ativo e revoga.
      await teamPage.reload();
      const section = portalAccessSection(teamPage);
      await expect(section.getByText("Acesso ativo")).toBeVisible();
      await confirmTwoStep(section, "Revogar acesso", "Confirmar revogação");
      await expect(
        section.getByText("Acesso revogado. A conta não entra mais no portal."),
      ).toBeVisible();

      // 5. O acesso cai na hora: a próxima página do portal já é 404.
      await expectPortal404(page, portalUrl());
      await expectPortal404(page, portalUrl(DEMO_SLUG, "certificados"));
      // E "Voltar ao portal" leva a um aviso neutro (não ao mesmo 404 nem ao texto do responsável à
      // espera).
      await page.getByRole("link", { name: "Voltar ao portal" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Esta conta não tem acesso ao portal agora" }),
      ).toBeVisible();
      await expect(page.getByText("A academia ainda precisa confirmar o seu vínculo")).toHaveCount(
        0,
      );
    } finally {
      await team.close();
    }
  });

  test("responsável: aceita o convite, espera a conferência, a equipe confirma o vínculo na tela e ele passa a ver só os menores; revogar corta na hora", async ({
    page,
    browser,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const suffix = letterSuffix();
    const email = uniqueEmail("portal-resp");
    const guardianName = `Marta Responsavel ${suffix}`;
    const guardianId = await createGuardian(owner, guardianName, email);
    const kid = `Nina Crianca ${suffix}`;
    const almost = `Otto QuaseAdulto ${suffix}`;
    const adult = `Paulo Dezoito ${suffix}`;
    const kidId = await createStudent(owner, {
      name: kid,
      birthDate: birthDateYearsAgo(10),
      status: "experimental",
    });
    const almostId = await createStudent(owner, {
      name: almost,
      birthDate: birthDateYearsAgo(18, 1),
      status: "experimental",
    });
    const adultId = await createStudent(owner, {
      name: adult,
      birthDate: birthDateYearsAgo(18),
    });
    for (const id of [kidId, almostId, adultId]) await linkLegalGuardian(owner, id, guardianId);

    const team = await otherSession(browser, testInfo);
    const teamPage = await team.newPage();
    try {
      // 1. Convite pela edição do responsável.
      await loginAs(teamPage, DEMO.owner);
      await teamPage.goto(guardianEditUrl(guardianId));
      const token = await inviteFromSection(teamPage);

      // 2. Aceite. Sem vínculo conferido, nada do aluno: só o aviso.
      await signUpAndAccept(page, token, guardianName, email, { expectPortalStudent: false });
      await page.waitForURL((url) => url.pathname.startsWith("/portal"));
      // O aceite leva à entrada do portal (E2E-07A-01, teste logo abaixo); de novo, por garantia.
      await page.goto("/portal");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "A academia ainda precisa confirmar o seu vínculo",
        }),
      ).toBeVisible();
      for (const n of [kid, almost, adult]) await expect(page.getByText(n)).toHaveCount(0);
      await expectPortal404(page, portalUrl());
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", kidId));

      // 3. A equipe confere os três vínculos pela tela ("Confirmar vínculo", com a pergunta).
      await teamPage.reload();
      for (const n of [kid, almost, adult]) {
        const links = teamPage.locator("#vinculos");
        await confirmTwoStep(links, `Confirmar vínculo com ${n}`, "Sim, conferi");
        await expect(links.getByText("Vínculo confirmado.")).toBeVisible();
        await expect(links.getByRole("button", { name: `Confirmar vínculo com ${n}` })).toHaveCount(
          0,
        );
      }

      // 4. Agora vê a criança e o de 17 anos e 364 dias; o de 18 completos, não.
      await page.goto("/portal");
      await expect(page.getByRole("heading", { name: "Escolha quem acompanhar" })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(kid) })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(almost) })).toBeVisible();
      await expect(page.getByText(adult)).toHaveCount(0);
      await page.goto(portalUrl(DEMO_SLUG, "", kidId));
      await expectFollowing(page, kid);
      await page.goto(portalUrl(DEMO_SLUG, "", almostId));
      await expectFollowing(page, almost);
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", adultId));

      // 5. Revogar o acesso do responsável corta na hora.
      await teamPage.goto(guardianEditUrl(guardianId));
      const section = portalAccessSection(teamPage);
      await expect(section.getByText("Acesso ativo")).toBeVisible();
      await confirmTwoStep(section, "Revogar acesso", "Confirmar revogação");
      await expect(
        section.getByText("Acesso revogado. A conta não entra mais no portal."),
      ).toBeVisible();
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", kidId));
      await expectPortal404(page, portalUrl(DEMO_SLUG, "", almostId));
    } finally {
      await team.close();
    }
  });

  // E2E-07A-01 (corrigido): o responsável que aceita o convite ANTES da conferência do vínculo ia
  // para /portal/<slug> e caía num 404. Agora o aceite leva sempre à entrada do portal (/portal),
  // que mostra o aviso "A academia ainda precisa confirmar o seu vínculo".
  test("responsável sem vínculo conferido: logo depois do aceite, vê o aviso e não um 404", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const suffix = letterSuffix();
    const email = uniqueEmail("portal-resp-aviso");
    const guardianName = `Vera Responsavel ${suffix}`;
    const guardianId = await createGuardian(owner, guardianName, email);
    const kidId = await createStudent(owner, {
      name: `Ivo Crianca ${suffix}`,
      birthDate: birthDateYearsAgo(8),
      status: "experimental",
    });
    await linkLegalGuardian(owner, kidId, guardianId);
    const created = await owner.rpc("create_portal_invitation", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_kind: "guardian",
      p_target_id: guardianId,
    });
    expect(created.error, created.error?.message).toBeNull();
    const token = created.data![0]!.token;

    await signUpAndAccept(page, token, guardianName, email, { expectPortalStudent: false });
    await page.waitForURL((url) => url.pathname.startsWith("/portal"));
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toHaveCount(0);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "A academia ainda precisa confirmar o seu vínculo",
      }),
    ).toBeVisible();
  });

  test("convite revogado e link inválido são recusados na tela", async ({
    page,
    browser,
  }, testInfo) => {
    const owner = await supabaseAs(DEMO.owner);
    const email = uniqueEmail("portal-revogado");
    const studentId = await createStudent(owner, {
      name: `Sara Revogada ${letterSuffix()}`,
      birthDate: birthDateYearsAgo(25),
      email,
    });
    const team = await otherSession(browser, testInfo);
    const teamPage = await team.newPage();
    try {
      await loginAs(teamPage, DEMO.owner);
      await teamPage.goto(studentFichaUrl(studentId));
      const token = await inviteFromSection(teamPage);
      await teamPage.reload();
      const section = portalAccessSection(teamPage);
      await confirmTwoStep(section, "Revogar convite", "Confirmar revogação");
      await expect(section.getByText("Convite revogado. O link não funciona mais.")).toBeVisible();
      await expect(section.getByText("Sem acesso")).toBeVisible();

      // Qualquer conta que abra o link revogado vê o aviso, sem o botão de aceitar.
      await loginAs(page, PORTAL.unverified);
      await page.goto(`/invite/portal/${token}`);
      await expect(
        page.getByText(
          "Este link não vale mais. Se a academia mandou outro depois, use a mensagem mais nova. Se não mandou, peça um novo.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Aceitar convite" })).toHaveCount(0);
      await page.goto("/invite/portal/curto-demais");
      await expect(page.getByText("Link de convite inválido.")).toBeVisible();
      await expect(page.getByText("Peça um novo link à academia.")).toBeVisible();
    } finally {
      await team.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// P7 — certificado pelo portal
// ---------------------------------------------------------------------------------------------

test.describe("P7 — o PDF do portal é o mesmo da equipe", () => {
  test.skip(({ isMobile }) => isMobile, "Comparação de bytes: roda uma vez, no desktop.");

  test("mesmo sha256 da rota da equipe; cancelado e de outro aluno dão 404", async ({
    page,
    browser,
  }, testInfo) => {
    const seed = await seedPortalData();

    // A equipe (dono) baixa pela rota dela.
    const team = await otherSession(browser, testInfo);
    const teamPage = await team.newPage();
    let teamHash: string;
    try {
      await loginAs(teamPage, DEMO.owner);
      const teamPdf = await getWithSession(teamPage, teamPdfUrl(seed.biaActive.id));
      expect(teamPdf.status()).toBe(200);
      teamHash = sha256(await teamPdf.body());
    } finally {
      await team.close();
    }

    // A Bia baixa pelo link da aba Certificados do portal.
    await loginAs(page, PORTAL.student);
    await page.goto(portalUrl(DEMO_SLUG, "certificados"));
    const link = page.getByRole("link", {
      name: `Baixar PDF do certificado nº ${seed.biaActive.number} (abre em nova aba)`,
    });
    await expect(link).toHaveAttribute("href", portalPdfUrl(seed.biaActive.id));
    await expect(link).toHaveAttribute("target", "_blank");
    const portalPdf = await getWithSession(page, (await link.getAttribute("href"))!);
    expect(portalPdf.status()).toBe(200);
    const headers = portalPdf.headers();
    expect(headers["content-type"]).toBe("application/pdf");
    expect(headers["cache-control"]).toBe("no-store");
    const bytes = await portalPdf.body();
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(sha256(bytes)).toBe(teamHash);

    // Cancelado (o dela) e de outro aluno: 404. A conta do portal não usa a rota da equipe.
    expect((await getWithSession(page, portalPdfUrl(seed.biaRevoked.id))).status()).toBe(404);
    expect((await getWithSession(page, portalPdfUrl(seed.brunoActive.id))).status()).toBe(404);
    expect((await getWithSession(page, teamPdfUrl(seed.biaActive.id))).status()).not.toBe(200);

    // O responsável conferido também não baixa o certificado da Bia (não é filho dele).
    await loginAs(page, PORTAL.guardian);
    expect((await getWithSession(page, portalPdfUrl(seed.biaActive.id))).status()).toBe(404);
  });
});
