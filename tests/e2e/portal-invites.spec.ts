import { expect, type Page, test } from "./fixtures";

import { confirmedAccount } from "./billing-helpers";
import {
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  expectWithinScreenWidth,
  PASSWORD,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import {
  acceptInvite,
  birthDateYearsAgo,
  loginAs,
  otherSession,
  signUpAndAccept,
} from "./portal-helpers";
import {
  acceptByApi,
  addGuardian,
  addStudent,
  classPill,
  createInviteAcademy,
  createOn,
  cutText,
  expectInsideCard,
  expireInvitation,
  holdNextAnswer,
  importStudents,
  type InviteAcademy,
  invitationsOf,
  inviteByApi,
  invitesUrl,
  looseLink,
  manyAdults,
  ok,
  personCard,
  press,
  readyLink,
  verifiedChildren,
  verifyByApi,
  verifyOn,
} from "./portal-invites-helpers";

// Sprint 16 — Alunos → Convidar para o portal: conferir, convidar e mandar, turma por turma. Academias descartáveis e
// dados sintéticos. As regras de cada cartão: tests/unit/portal-people.test.ts; a ordem conferir → convidar no banco:
// supabase/tests/database/69_portal_invite_order.sql.

const KID = birthDateYearsAgo(9);
const question = (who: string, email: string) =>
  `Você conferiu pessoalmente quem é esta pessoa, a relação com ${who} e o e-mail ${email}?`;
const group = (page: Page, name: string) =>
  page.getByRole("region", { name: new RegExp(`^${name}`) });

test.setTimeout(180_000);

test("confere, convida, e a mãe entra com uma conta nova já vendo os filhos", async ({
  page,
  browser,
}, testInfo) => {
  const id = uniqueSuffix();
  const academy = await createInviteAcademy(id);
  const { kids, adults } = academy.classes;
  const email = `patricia-${id}@beltflow.test`;
  const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
  const nina = await addStudent(academy, "Nina Almeida", { birthDate: KID, classes: [adults] });
  const patricia = await addGuardian(
    academy,
    "Patrícia Almeida",
    { email, phone: "21999990000" },
    { [theo]: "mother", [nina]: "mother" },
  );
  await addStudent(academy, "Álvaro Lima", {
    email: `alvaro-${id}@beltflow.test`,
    classes: [kids],
  });
  await addStudent(academy, "Zélia Prado", { email: `zelia-${id}@beltflow.test`, classes: [kids] });

  // Quem confere e convida é a administradora, pelo caminho da lista de alunos.
  await loginAs(page, academy.adminEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/students`);
  await page.getByRole("link", { name: "Convidar para o portal" }).click();
  await page.waitForURL((url) => url.searchParams.get("class") === adults);
  await page
    .getByRole("navigation", { name: "Turmas" })
    .getByRole("link", { name: "Infantil Conferir 1, convidar 2" })
    .click();
  await page.waitForURL((url) => url.searchParams.get("class") === kids);
  // Quatro alunos, três pessoas: a mãe dos dois conta uma vez, mesmo com um filho em cada turma.
  await expect(
    page.getByText("Na academia toda: 3 pessoas. Falta conferir 1 e convidar 2."),
  ).toBeVisible();

  const card = personCard(page, "Patrícia Almeida");
  // O Theo treina nesta turma: vem antes da irmã, que é de outra.
  await expect(card).toContainText("Mãe de Theo Almeida e Nina Almeida");
  await expect(card).toContainText("Falta conferir");
  await expect(card.getByRole("button", { name: /^Criar convite/ })).toHaveCount(0);
  await verifyOn(card, /^Confirmar vínculo/, question("Theo Almeida e Nina Almeida", email));
  await expect(card.getByText("Vínculo confirmado. Já dá para criar o convite.")).toBeVisible();
  expect(await verifiedChildren(academy.owner, patricia)).toEqual(["Nina Almeida", "Theo Almeida"]);

  const { message, token } = await createOn(card);
  expect(message).toContain(
    `Oi! A ${academy.name} usa o BeltFlow. Por ele, você acompanha a frequência, a graduação e as mensalidades do seu filho ou da sua filha.`,
  );
  expect(message).toContain("com o e-mail p***@beltflow.test");
  expect(message).not.toMatch(/Theo|Nina|Patrícia/);
  // O número do cadastro, com o texto inteiro; nada abre sozinho.
  await expect(card.getByRole("link", { name: /^Abrir WhatsApp/ })).toHaveAttribute(
    "href",
    `https://wa.me/5521999990000?text=${encodeURIComponent(message)}`,
  );
  expect(page.context().pages()).toHaveLength(1);
  // O cartão ficou no grupo em que estava, com o foco; só as contagens andaram.
  await expect(readyLink(card)).toBeFocused();
  const checking = group(page, "Falta conferir");
  await expect(checking.getByRole("heading")).toHaveText("Falta conferir 0");
  await expect(checking.getByRole("listitem")).toContainText("O link aparece só agora");
  await expect(group(page, "Falta convidar").getByRole("heading")).toHaveText("Falta convidar 2");
  await expect(
    page.getByText("3 pessoas. 1 com convite aberto. Falta convidar 2.").first(),
  ).toBeVisible();

  // A mãe, em outro aparelho, com uma conta que ainda não existe.
  const phone = await otherSession(browser, testInfo);
  try {
    const mother = await phone.newPage();
    await signUpAndAccept(mother, token, "Patrícia Almeida", email, { expectPortalStudent: false });
    await expect(mother.getByRole("heading", { name: "Escolha quem acompanhar" })).toBeVisible();
    await expect(mother.getByRole("link", { name: /Theo Almeida/ })).toBeVisible();
    await expect(mother.getByRole("link", { name: /Nina Almeida/ })).toBeVisible();
    await expect(mother.getByText("ainda precisa confirmar o seu vínculo")).toHaveCount(0);
  } finally {
    await phone.close();
  }

  await page.reload();
  await expect(page.getByText("3 pessoas. 1 já entrou. Falta convidar 2.").first()).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.getByText("Já entraram").click();
  await expect(page.getByText("Patrícia Almeida")).toBeVisible();
});

test("mãe de um e pai de outro: uma pergunta por criança, e o filho da outra família não abre", async ({
  page,
  browser,
}, testInfo) => {
  const id = uniqueSuffix();
  const academy = await createInviteAcademy(id);
  const { kids } = academy.classes;
  // Duas famílias com o mesmo e-mail na planilha: as crianças entram ativas, com um responsável só.
  const email = `familia-${id}@beltflow.test`;
  const row = (child: string, guardian: string, relationship: string | null, shared = email) => ({
    full_name: child,
    birth_date: KID,
    class_ids: [kids],
    guardian_full_name: guardian,
    guardian_email: shared,
    guardian_relationship: relationship,
  });
  const noColumn = `sem-parentesco-${id}@beltflow.test`;
  const twoMothers = `duas-maes-${id}@beltflow.test`;
  const [, davi, , , , rafael] = await importStudents(academy, [
    row("Theo Almeida", "Carla Almeida", "mother"),
    row("Davi Lima", "Jorge Lima", "father"),
    row("Bia Prado", "Vera Prado", null, noColumn),
    row("Caio Reis", "Otávio Reis", null, noColumn),
    row("Lucas da Silva Alves", "Marta Alves", "mother", twoMothers),
    row("Rafael da Costa Nunes", "Sandra Nunes", "mother", twoMothers),
  ]);
  const guardians = ok(
    await academy.owner
      .from("guardians")
      .select("id, full_name")
      .eq("academy_id", academy.academyId)
      .order("full_name"),
  );
  expect(guardians.map((g) => g.full_name)).toEqual(["Carla Almeida", "Marta Alves", "Vera Prado"]);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(invitesUrl(academy.slug, kids));
  const card = personCard(page, "Carla Almeida");
  await expect(card).toContainText("Pai de Davi Lima");
  await expect(card).toContainText("Mãe de Theo Almeida");
  await expect(card).toContainText("pode ser outra família com o mesmo e-mail");
  await expect(card.getByRole("button", { name: /^Confirmar vínculo/ })).toHaveCount(2);
  await verifyOn(card, /com Theo Almeida, de/, question("Theo Almeida (mãe)", email));
  await expect(
    card.getByText("Vínculo com Theo Almeida confirmado. Falta conferir Davi Lima."),
  ).toBeVisible();
  expect(await verifiedChildren(academy.owner, guardians[0]!.id)).toEqual(["Theo Almeida"]);
  // Com um por conferir, esta tela não convida.
  await expect(card.getByRole("button", { name: /^Criar convite/ })).toHaveCount(0);

  // Planilha sem a coluna Parentesco: o banco grava "responsável legal" nos dois, e isso não faz deles irmãos.
  const vague = personCard(page, "Vera Prado");
  await expect(vague).toContainText("O cadastro não diz o parentesco com estas crianças");
  await expect(vague.getByRole("button", { name: /^Confirmar vínculo/ })).toHaveCount(2);
  await verifyOn(vague, /com Bia Prado, de/, question("Bia Prado (responsável legal)", noColumn));
  await expect(vague.getByText("Falta conferir Caio Reis.")).toBeVisible();
  expect(await verifiedChildren(academy.owner, guardians[2]!.id)).toEqual(["Bia Prado"]);

  // Duas mães: o parentesco é o mesmo, e o que separa as famílias é o sobrenome. Quem responde "não" tem por onde ir.
  const mothers = personCard(page, "Marta Alves");
  await expect(mothers).toContainText("As crianças não têm o mesmo sobrenome");
  await verifyOn(mothers, /com Lucas/, question("Lucas da Silva Alves (mãe)", twoMothers));
  await expect(mothers.getByText("Falta conferir Rafael da Costa Nunes.")).toBeVisible();
  expect(await verifiedChildren(academy.owner, guardians[1]!.id)).toEqual(["Lucas da Silva Alves"]);
  await expect(
    mothers.getByRole("link", { name: "Ficha de Rafael da Costa Nunes" }),
  ).toHaveAttribute("href", `/app/${academy.slug}/students/${rafael}#responsaveis`);

  // Não é da família: na ficha da criança entra o responsável certo, este sai, e aí o convite aparece.
  await addGuardian(academy, "Jorge Lima", { phone: "21944443333" }, { [davi!]: "father" });
  await card.getByRole("link", { name: "Ficha de Davi Lima" }).click();
  await page.waitForURL(new RegExp(`/students/${davi}#responsaveis$`));
  const unlink = page.getByRole("button", { name: "Desvincular Carla Almeida" });
  await waitForHydration(unlink);
  await unlink.click();
  await page.getByRole("button", { name: "Confirmar desvinculação" }).click();
  await expect(unlink).toHaveCount(0);
  await page.goto(invitesUrl(academy.slug, kids));
  await expect(personCard(page, "Jorge Lima")).toContainText("Pai de Davi Lima");
  await expect(card).not.toContainText("Davi Lima");
  const { token } = await createOn(card);
  // Sem telefone no cadastro: só copiar, e a tela diz por quê.
  await expect(card.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
  await expect(card).toContainText("Sem telefone no cadastro");

  const phone = await otherSession(browser, testInfo);
  try {
    const mother = await phone.newPage();
    await signUpAndAccept(mother, token, "Carla Almeida", email, { expectPortalStudent: false });
    await mother.waitForURL((url) => url.pathname === `/portal/${academy.slug}`);
    await expect(mother.getByText("Theo Almeida").first()).toBeVisible();
    await expect(mother.getByText("Davi Lima")).toHaveCount(0);
  } finally {
    await phone.close();
  }
});

test.describe("regras da tela", () => {
  test.skip(({ isMobile }) => isMobile, "As regras rodam uma vez, no computador.");

  test("o que mudou com a tela aberta: outro e-mail, outro convite, e o link que se troca", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const { owner } = academy;
    const [before, after] = [`antigo-${id}@beltflow.test`, `novo-${id}@beltflow.test`];
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    const guardian = await addGuardian(
      academy,
      "Patrícia Almeida",
      { email: before },
      { [theo]: "mother" },
    );
    const rita = await addStudent(academy, "Rita Lima", {
      email: `rita-${id}@beltflow.test`,
      phone: "21988887777",
      classes: [adults],
    });
    await loginAs(page, academy.ownerEmail, PASSWORD);

    await page.goto(invitesUrl(academy.slug, kids));
    const patricia = personCard(page, "Patrícia Almeida");
    await waitForHydration(patricia.getByRole("button", { name: /^Confirmar vínculo/ }));
    const changed = await owner.rpc("update_guardian", {
      p_guardian_id: guardian,
      p_full_name: "Patrícia Almeida",
      p_email: after,
      p_phone: null as unknown as string,
    });
    expect(changed.error, changed.error?.message).toBeNull();
    await verifyOn(patricia, /^Confirmar vínculo/, question("Theo Almeida", before));
    await expect(patricia.getByRole("alert")).toContainText(`Agora é ${after}. Confira de novo.`);
    expect(await verifiedChildren(owner, guardian)).toEqual([]);
    // A pergunta fechou, e a de agora traz o e-mail novo.
    await verifyOn(patricia, /^Confirmar vínculo/, question("Theo Almeida", after));
    await expect(patricia.getByText("Vínculo confirmado.")).toBeVisible();
    expect(await verifiedChildren(owner, guardian)).toEqual(["Theo Almeida"]);

    await page.goto(invitesUrl(academy.slug, adults));
    const card = personCard(page, "Rita Lima");
    await waitForHydration(card.getByRole("button", { name: /^Criar convite/ }));
    const theirs = await inviteByApi(academy, "student", rita);
    await press(card, /^Criar convite/);
    await expect(card.getByRole("alert")).toContainText(
      "Já existe um convite aberto para Rita Lima",
    );
    const [, month, day] = todayInAcademy().split("-");
    await expect(card).toContainText(
      new RegExp(`Criado em ${day}/${month}, vale até \\d\\d/\\d\\d, \\d\\d:\\d\\d`),
    );
    expect(await invitationsOf(owner, rita)).toEqual([true]);

    // O link se perdeu: outro no lugar, e o de antes deixa de funcionar.
    await press(card, /^Criar outro link/);
    await expect(card.getByText("O de antes deixa de funcionar.")).toBeVisible();
    await card.getByRole("button", { name: "Sim, criar outro" }).click();
    await expect(readyLink(card)).toBeVisible();
    await expect(readyLink(card)).not.toContainText(theirs);
    await expect(card.getByRole("link", { name: /^Abrir WhatsApp/ })).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/5521988887777\?text=Oi/,
    );
    expect(await invitationsOf(owner, rita)).toEqual([false, true]);
    const [preview] = ok(await owner.rpc("get_portal_invitation_preview", { p_token: theirs }));
    expect(preview!.status).toBe("revoked");

    // "Não quer mensagens" no cadastro: o link vai em mãos.
    const optOut = await owner.rpc("set_contact_opt_out", {
      p_subject_type: "student",
      p_subject_id: rita,
      p_value: true,
    });
    expect(optOut.error, optOut.error?.message).toBeNull();
    await page.reload();
    await press(card, /^Criar outro link/);
    await card.getByRole("button", { name: "Sim, criar outro" }).click();
    await expect(readyLink(card)).toContainText(
      "Pediu para não receber mensagens. Combine com a pessoa por onde mandar o link.",
    );
    await expect(card.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);

    // Vencido, ele volta para "Falta convidar", e outro sai com um toque.
    expireInvitation(academy.academyId, rita);
    await page.reload();
    await expect(group(page, "Falta convidar")).toContainText("Convite vencido");
    await createOn(card);
    expect(await invitationsOf(owner, rita)).toEqual([false, false, false, true]);

    // Com o convite aberto, o formulário avisa o que a troca do e-mail desfaz.
    await page.goto(`/app/${academy.slug}/students/${rita}/edit`);
    await expect(
      page.getByText("Trocar o e-mail tira esta pessoa do portal: será preciso convidar de novo."),
    ).toBeVisible();
  });

  test("na semana de conferir: quem falta fica à parte, na ordem da criança, e o engano tem volta", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const { owner } = academy;
    const mail = (name: string) => `${name}-${id}@beltflow.test`;
    const kid = (name: string, classId = kids) =>
      addStudent(academy, name, { birthDate: KID, classes: [classId] });
    const zoe = await kid("Zoe Zanin");
    const beto = await kid("Beto Zanin");
    const theo = await kid("Theo Almeida");
    const ana = await kid("Ana Almeida", adults);
    const lia = await kid("Lia Prado");
    await kid("Otto Sem Ninguém");
    const amalia = await addGuardian(
      academy,
      "Amália Zanin",
      { email: mail("amalia") },
      { [zoe]: "mother", [beto]: "mother" },
    );
    // O irmão saiu da academia: o cartão não o mostra, e o vínculo conferido com ele continua no banco.
    await verifyByApi(academy, amalia, [beto]);
    const left = await owner.rpc("change_student_status", {
      p_student_id: beto,
      p_to: "cancelled",
      p_reason: "Saiu",
    });
    expect(left.error, left.error?.message).toBeNull();
    const patricia = await addGuardian(
      academy,
      "Patrícia Almeida",
      { email: mail("patricia") },
      { [theo]: "mother", [ana]: "mother" },
    );
    const vera = await addGuardian(
      academy,
      "Vera Prado",
      { email: mail("vera") },
      { [lia]: "mother" },
    );
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(invitesUrl(academy.slug, kids));
    const names = async (title: string) => {
      // Depois de abrir ou recarregar, a lista chega um instante depois da página.
      await expect(group(page, title)).toBeVisible();
      return group(page, title)
        .getByRole("listitem")
        .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label")));
    };
    // Lia, Theo e Zoe. A Ana é de outra turma, e a mãe do Theo não vai para o alto por causa dela.
    expect(await names("Falta conferir")).toEqual([
      "Vera Prado",
      "Patrícia Almeida",
      "Amália Zanin",
    ]);
    expect(await names("Precisa de acerto")).toEqual(["Otto Sem Ninguém"]);
    await expect(classPill(page, "Infantil")).toContainText("Conferir 3");

    // Irmãos da mesma família vão numa pergunta, que também diz o que fazer se um deles não for dela.
    const mother = personCard(page, "Patrícia Almeida");
    await press(mother, /^Confirmar vínculo/);
    await expect(mother).toContainText(
      "Se alguma não for desta pessoa, acerte o responsável na ficha dela.",
    );
    await expect(mother.getByRole("link", { name: "Ficha de Ana Almeida" })).toBeVisible();
    await mother.getByRole("button", { name: "Cancelar" }).click();

    // Conferida, ela fica onde estava, e as contagens andam. Na volta, está em Falta convidar.
    const card = personCard(page, "Amália Zanin");
    await verifyOn(card, /^Confirmar vínculo/, question("Zoe Zanin", mail("amalia")));
    await expect(card).toContainText("Conferido, sem convite");
    expect(await names("Falta conferir")).toContain("Amália Zanin");
    await expect(group(page, "Falta conferir").getByRole("heading")).toHaveText("Falta conferir 2");
    await expect(classPill(page, "Infantil")).toContainText("Conferir 2, convidar 1");
    await page.reload();
    expect(await names("Falta conferir")).toEqual(["Vera Prado", "Patrícia Almeida"]);
    expect(await names("Falta convidar")).toEqual(["Amália Zanin"]);

    // Era outra pessoa na porta: a conferência volta atrás, e o convite que saiu deixa de valer.
    const { token } = await createOn(card);
    await press(card, /^Conferiu por engano\?/);
    await expect(
      card.getByText(
        "Desfazer a conferência? O vínculo com Beto Zanin e Zoe Zanin volta para “Falta conferir”, e o convite aberto deixa de valer.",
      ),
    ).toBeVisible();
    await card.getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(card.getByText("Conferência desfeita.")).toBeVisible();
    await expect(card).toContainText("O link criado aqui já não funciona");
    await expect(card.getByRole("button", { name: /^Confirmar vínculo/ })).toBeVisible();
    await expect(card.getByRole("button", { name: /^Conferiu por engano/ })).toHaveCount(0);
    expect(await verifiedChildren(owner, amalia)).toEqual([]);
    expect(await invitationsOf(owner, amalia)).toEqual([false]);
    const [preview] = ok(await owner.rpc("get_portal_invitation_preview", { p_token: token }));
    expect(preview!.status).toBe("revoked");
    await page.reload();
    expect(await names("Falta conferir")).toContain("Amália Zanin");

    // Em Editar responsável, a mesma volta, para todas as crianças dela. O link criado ali cai junto, e sai da tela.
    await verifyByApi(academy, patricia, [theo, ana]);
    await page.goto(`/app/${academy.slug}/guardians/${patricia}/edit`);
    const access = page.locator("#portal");
    await press(access, "Convidar");
    await expect(access.getByRole("button", { name: "Copiar link" })).toBeVisible();
    const links = page.locator("#vinculos");
    await press(links, /^Conferiu por engano\?/);
    await expect(
      links.getByText(
        "O vínculo com Ana Almeida e Theo Almeida volta para “Não conferido”, e o convite aberto deixa de valer.",
      ),
    ).toBeVisible();
    await links.getByRole("button", { name: "Sim, desfazer" }).click();
    // A resposta fica onde estava o botão, com o foco.
    await expect(links.getByText("Conferência desfeita.")).toBeInViewport();
    await expect(page.locator(":focus")).toContainText("Conferência desfeita.");
    await expect(links.getByText("Não conferido")).toHaveCount(2);
    await expect(access.getByText(/Convite criado|invite\/portal/)).toHaveCount(0);
    await expect(access.getByRole("button", { name: "Convidar" })).toBeVisible();
    expect(await invitationsOf(owner, patricia)).toEqual([false]);
    expect(await verifiedChildren(owner, patricia)).toEqual([]);

    // Quem entra com a pergunta aberta não perde o acesso por aqui: para isso há "Revogar acesso".
    await verifyByApi(academy, vera, [lia]);
    const accepted = await inviteByApi(academy, "guardian", vera);
    await page.goto(invitesUrl(academy.slug, kids));
    const late = personCard(page, "Vera Prado");
    await press(late, /^Conferiu por engano\?/);
    await confirmedAccount(mail("vera"), "Vera Prado");
    await acceptByApi(mail("vera"), accepted);
    await late.getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(late.getByRole("alert")).toContainText(
      "Esta pessoa já entrou no portal, e nada foi feito.",
    );
    expect(await verifiedChildren(owner, vera)).toEqual(["Lia Prado"]);
    await page.goto(`/app/${academy.slug}/guardians/${vera}/edit`);
    await expect(page.getByRole("button", { name: "Revogar acesso" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Conferiu por engano/ })).toHaveCount(0);
  });

  test("duas pessoas na mesma turma: o cartão tocado não muda de coluna, e a pergunta velha não desfaz nada", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids } = academy.classes;
    const { owner } = academy;
    const family = async (child: string, mother: string) => {
      const student = await addStudent(academy, child, { birthDate: KID, classes: [kids] });
      const email = `${mother.split(" ")[0]!.toLowerCase()}-${id}@beltflow.test`;
      return [await addGuardian(academy, mother, { email }, { [student]: "mother" }), student];
    };
    const [alda, ana] = await family("Ana Um", "Alda Um");
    const [berta, bia] = await family("Bia Dois", "Berta Dois");
    await family("Caio Três", "Cida Três");
    const [dora] = await family("Davi Quatro", "Dora Quatro");
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(invitesUrl(academy.slug, kids));
    const order = () =>
      page
        .getByRole("listitem")
        .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")).filter(Boolean));
    const before = ["Alda Um", "Berta Dois", "Cida Três", "Dora Quatro"];

    // Com a pergunta da Dora aberta, a outra pessoa confere a primeira da lista e convida a segunda.
    const card = personCard(page, "Dora Quatro");
    await press(card, /^Confirmar vínculo/);
    expect(await order()).toEqual(before);
    await verifyByApi(academy, alda!, [ana!]);
    await verifyByApi(academy, berta!, [bia!]);
    await inviteByApi(academy, "guardian", berta!);
    const column = (await card.boundingBox())!.x;
    await card.getByRole("button", { name: "Sim, conferi" }).click();
    await expect(card.getByText("Vínculo confirmado.")).toBeVisible();
    await expect(personCard(page, "Berta Dois")).toContainText("Criado em");
    expect(await order()).toEqual(before);
    expect((await card.boundingBox())!.x).toBe(column);
    await expect(group(page, "Falta conferir").getByRole("heading")).toHaveText("Falta conferir 1");

    // A pergunta não falava do convite que a outra pessoa acabou de criar: nada é feito, e a de agora fala.
    await press(card, /^Conferiu por engano\?/);
    await expect(
      card.getByText("O vínculo com Davi Quatro volta para “Falta conferir”."),
    ).toBeVisible();
    await inviteByApi(academy, "guardian", dora!);
    await card.getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(card.getByRole("alert")).toContainText(
      "O cadastro desta pessoa mudou depois que você abriu a tela, e nada foi feito.",
    );
    expect(await invitationsOf(owner, dora!)).toEqual([true]);
    expect(await verifiedChildren(owner, dora!)).toEqual(["Davi Quatro"]);
    await press(card, /^Conferiu por engano\?/);
    await expect(card.getByText(", e o convite aberto deixa de valer.")).toBeVisible();
    await card.getByRole("button", { name: "Sim, desfazer" }).click();
    await expect(card.getByText("O convite que estava aberto não vale mais.")).toBeVisible();
    expect(await invitationsOf(owner, dora!)).toEqual([false]);
    expect(await verifiedChildren(owner, dora!)).toEqual([]);
  });

  test("o e-mail errado com o convite aberto se corrige pelo cartão, e o link novo vai para o certo", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const { owner } = academy;
    const mail = (name: string) => `${name}-${id}@beltflow.test`;
    const hugo = await addStudent(academy, "Hugo Paiva", {
      email: mail("ugo"),
      classes: [adults],
    });
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    const carla = await addGuardian(
      academy,
      "Carla Almeida",
      { email: mail("karla") },
      { [theo]: "mother" },
    );
    await verifyByApi(academy, carla, [theo]);
    await inviteByApi(academy, "student", hugo);
    await inviteByApi(academy, "guardian", carla);
    await loginAs(page, academy.ownerEmail, PASSWORD);

    const saveEmail = async (email: string, button: string) => {
      const field = page.getByLabel(/^E-mail/);
      await waitForHydration(field);
      await field.fill(email);
      await page.getByRole("button", { name: button }).click();
    };
    // O adulto: o e-mail está à vista, e corrigir vem antes de trocar o link, que repetiria o erro.
    await page.goto(invitesUrl(academy.slug, adults));
    const adult = personCard(page, "Hugo Paiva");
    await expect(adult).toContainText(mail("ugo"));
    await expect(adult.locator("a, button")).toHaveText([
      /^O e-mail está errado\? Corrigir/,
      "Criar outro link",
    ]);
    await adult.getByRole("link", { name: /^O e-mail está errado\? Corrigir/ }).click();
    await page.waitForURL(new RegExp(`/students/${hugo}/edit$`));
    await saveEmail(mail("hugo"), "Salvar aluno");
    await page.waitForURL(new RegExp(`/students/${hugo}$`));
    expect(await invitationsOf(owner, hugo)).toEqual([false]);
    await page.goto(invitesUrl(academy.slug, adults));
    await expect(adult).toContainText(mail("hugo"));
    expect((await createOn(adult)).message).toContain("com o e-mail h***@");

    // O responsável já conferido: o e-mail novo volta para o mesmo cartão, que pede a conferência outra vez.
    await page.goto(invitesUrl(academy.slug, kids));
    const guardian = personCard(page, "Carla Almeida");
    await expect(guardian).toContainText(mail("karla"));
    await guardian.getByRole("link", { name: /^O e-mail está errado\? Corrigir/ }).click();
    await page.waitForURL(new RegExp(`/guardians/${carla}/edit`));
    await saveEmail(mail("carla"), "Salvar responsável");
    await page.waitForURL((url) => url.hash === `#guardian-${carla}`);
    await expect(guardian).toContainText(mail("carla"));
    await expect(guardian.getByRole("button", { name: /^Confirmar vínculo/ })).toBeVisible();
  });

  test("a mesma pessoa com um e-mail em cada ficha: o formulário e os dois cartões avisam", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const shared = `marcos-${id}@beltflow.test`;
    const other = `marcos-novo-${id}@beltflow.test`;
    const contact = { email: shared, phone: "21988887777" };
    const student = await addStudent(academy, "Marcos Vidal", { ...contact, classes: [adults] });
    const enzo = await addStudent(academy, "Enzo Vidal", { birthDate: KID, classes: [kids] });
    const guardian = await addGuardian(academy, "Marcos Vidal", contact, { [enzo]: "father" });
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Com o mesmo e-mail nas duas fichas, trocar numa só separa a conta: cada formulário avisa.
    await page.goto(`/app/${academy.slug}/guardians/${guardian}/edit`);
    await expect(
      page.getByText("Esta pessoa também é aluno na academia, com este mesmo e-mail"),
    ).toBeVisible();
    await page.goto(`/app/${academy.slug}/students/${student}/edit`);
    await expect(
      page.getByText(
        "Esta pessoa também é responsável na academia, com este mesmo e-mail: troque nas duas fichas, para uma conta só ver os dois.",
      ),
    ).toBeVisible();
    const field = page.getByLabel(/^E-mail/);
    await waitForHydration(field);
    await field.fill(other);
    await page.getByRole("button", { name: "Salvar aluno" }).click();
    await page.waitForURL(new RegExp(`/students/${student}$`));

    for (const [tab, role, email] of [
      [adults, "responsável", shared],
      [kids, "aluno", other],
    ] as const) {
      const url = invitesUrl(academy.slug, tab);
      await page.goto(url);
      await expect(personCard(page, "Marcos Vidal")).toContainText(
        `Parece ser a mesma pessoa que Marcos Vidal (${role}), que está com o e-mail ${email}. Para uma conta só ver os dois, o e-mail precisa ser o mesmo nas duas fichas.`,
      );
      expect(await (await page.request.get(url)).text()).not.toMatch(/8888-?7777/);
    }
  });

  test("requisição presa: aos 20 segundos o cartão manda recarregar, e aí se vê o que foi salvo", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids } = academy.classes;
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    const email = `patricia-${id}@beltflow.test`;
    await addGuardian(academy, "Patrícia Almeida", { email }, { [theo]: "mother" });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(invitesUrl(academy.slug, kids));
    const card = personCard(page, "Patrícia Almeida");
    // Wi-Fi ligado, sem internet: o servidor grava, e a resposta não chega.
    await holdNextAnswer(page);
    await verifyOn(card, /^Confirmar vínculo/, question("Theo Almeida", email));
    await expect(card.getByRole("button", { name: "Registrando…" })).toBeVisible();
    const notice = card.getByText("O servidor ainda não respondeu.");
    await expect(notice).toHaveCount(0);
    await expect(notice).toBeVisible({ timeout: 25_000 });
    await card.getByRole("button", { name: "Recarregar a página" }).click();
    await expect(card).toContainText("Conferido, sem convite");
    await expect(notice).toHaveCount(0);
  });

  test("o link criado não se perde quando o cartão sai da tela", async ({ page }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const { owner } = academy;
    const adult = (name: string, mail: string, classes: string[]) =>
      addStudent(academy, name, {
        email: `${mail}-${id}@beltflow.test`,
        phone: "21988887777",
        classes,
      });
    const rita = await adult("Rita Lima", "rita", [adults]);
    const paulo = await adult("Paulo Reis", "paulo", [adults]);
    const sergio = await adult("Sérgio Prado", "sergio", []);
    const vera = await adult("Vera Prado", "vera", []);
    const enroll = async (classId: string, studentId: string) => {
      ok(await owner.rpc("enroll_student", { p_class_id: classId, p_student_id: studentId }));
    };
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Tocou em outra turma antes de a resposta chegar: o cartão se foi, e o convite nasceu.
    await page.goto(invitesUrl(academy.slug, adults));
    const release = await holdNextAnswer(page);
    await press(personCard(page, "Rita Lima"), /^Criar convite/);
    await classPill(page, "Sem turma").click();
    release();
    await page.waitForURL((url) => url.searchParams.get("class") === "none");
    await expect(personCard(page, "Vera Prado")).toBeVisible();
    await expect(looseLink(page, "Rita Lima")).toBeVisible();
    await expect(
      looseLink(page, "Rita Lima").getByRole("link", { name: "Abrir WhatsApp para Rita Lima" }),
    ).toHaveAttribute("href", /^https:\/\/wa\.me\/5521988887777\?text=Oi/);
    expect(await invitationsOf(owner, rita)).toEqual([true]);
    // De volta à turma dela, ele está no cartão.
    await classPill(page, "Adulto Noite").click();
    await expect(readyLink(personCard(page, "Rita Lima"))).toBeVisible();
    await expect(looseLink(page, "Rita Lima")).toHaveCount(0);

    // Mudaram o Paulo de turma com a tela aberta: a lista volta sem o cartão dele, e o foco vem para o link.
    const out = await owner.rpc("unenroll_student", { p_class_id: adults, p_student_id: paulo });
    expect(out.error, out.error?.message).toBeNull();
    await enroll(kids, paulo);
    await press(personCard(page, "Paulo Reis"), /^Criar convite/);
    await expect(looseLink(page, "Paulo Reis")).toBeFocused();
    await expect(personCard(page, "Paulo Reis")).toHaveCount(0);
    expect(await invitationsOf(owner, paulo)).toEqual([true]);

    // "Sem turma" esvaziou porque matricularam as duas pessoas: a tela não troca de turma sozinha.
    await page.goto(invitesUrl(academy.slug, "none"));
    await createOn(personCard(page, "Sérgio Prado"));
    await enroll(adults, sergio);
    await enroll(adults, vera);
    await press(personCard(page, "Vera Prado"), /^Criar convite/);
    await expect(looseLink(page, "Vera Prado")).toBeVisible();
    await expect(looseLink(page, "Sérgio Prado")).toBeVisible();
    await expect(page.getByText("Ninguém sem turma.")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("class")).toBe("none");

    // Na troca de turma, o que já foi mandado fica para trás, e o que ninguém usou vai junto.
    await looseLink(page, "Sérgio Prado").getByRole("button", { name: "Copiar mensagem" }).click();
    await expect(looseLink(page, "Sérgio Prado")).toBeVisible();
    await classPill(page, "Infantil").click();
    await page.waitForURL((url) => url.searchParams.get("class") === kids);
    await expect(looseLink(page, "Vera Prado")).toBeVisible();
    await expect(looseLink(page, "Sérgio Prado")).toHaveCount(0);
  });

  test("o link que deixou de valer sai da tela, e o que continua valendo fica", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids } = academy.classes;
    const { owner } = academy;
    const kid = (name: string) => addStudent(academy, name, { birthDate: KID, classes: [kids] });
    const theo = await kid("Theo Almeida");
    const davi = await kid("Davi Lima");
    const lia = await kid("Lia Prado");
    const mail = (name: string) => `${name}-${id}@beltflow.test`;
    const carla = await addGuardian(
      academy,
      "Carla Almeida",
      { email: mail("carla") },
      { [theo]: "mother", [davi]: "mother" },
    );
    await addGuardian(academy, "Jorge Lima", { phone: "21944443333" }, { [davi]: "father" });
    const joana = await addGuardian(
      academy,
      "Joana Prado",
      { email: mail("joana") },
      { [lia]: "mother" },
    );
    await verifyByApi(academy, carla, [theo, davi]);
    await verifyByApi(academy, joana, [lia]);
    await addStudent(academy, "Zélia Reis", { email: mail("zelia"), classes: [kids] });

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(invitesUrl(academy.slug, kids));
    const [mother, other] = [personCard(page, "Carla Almeida"), personCard(page, "Joana Prado")];
    const dead = (await createOn(mother)).token;
    const alive = (await createOn(other)).token;

    // Pela ficha, alguém percebe que o Davi não é dela: desvincular derruba o convite. E a Joana ganha outra filha.
    const unlink = await owner.rpc("unlink_guardian", { p_student_id: davi, p_guardian_id: carla });
    expect(unlink.error, unlink.error?.message).toBeNull();
    const nina = await kid("Nina Prado");
    const link = await owner.rpc("link_guardian", {
      p_student_id: nina,
      p_guardian_id: joana,
      p_relationship: "mother",
      p_is_legal: true,
    });
    expect(link.error, link.error?.message).toBeNull();
    const status = async (token: string) =>
      ok(await owner.rpc("get_portal_invitation_preview", { p_token: token }))[0]!.status;
    expect([await status(dead), await status(alive)]).toEqual(["revoked", "pending"]);

    // A lista volta refeita com o convite da próxima pessoa.
    await createOn(personCard(page, "Zélia Reis"));
    await expect(mother).toContainText("O link criado aqui já não funciona");
    await expect(page.getByText(dead)).toHaveCount(0);
    await expect(readyLink(other)).toContainText(alive);
    await verifyOn(other, /^Confirmar vínculo/, question("Nina Prado", mail("joana")));
    await expect(
      other.getByText("Vínculo confirmado. O convite que já estava aberto continua valendo."),
    ).toBeVisible();
    await expect(readyLink(other)).toContainText(alive);

    const { token } = await createOn(mother);
    expect(await status(token)).toBe("pending");
    await expect(mother).not.toContainText("já não funciona");
  });

  test("no limite da hora, nada é criado, nenhum convite cai, e a tela diz quando volta", async ({
    page,
  }) => {
    test.setTimeout(420_000);
    // A conta zera na hora cheia: perto dela, o teste começa depois.
    const left = 3_600_000 - (Date.now() % 3_600_000);
    if (left < 150_000) await page.waitForTimeout(left + 2_000);

    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const rita = await addStudent(academy, "Rita Lima", {
      email: `rita-${id}@beltflow.test`,
      classes: [adults],
    });
    const paulo = await addStudent(academy, "Paulo Reis", {
      email: `paulo-${id}@beltflow.test`,
      classes: [adults],
    });
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    const email = `mae-${id}@beltflow.test`;
    const guardian = await addGuardian(
      academy,
      "Patrícia Almeida",
      { email },
      { [theo]: "mother" },
    );
    await inviteByApi(academy, "student", rita);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(invitesUrl(academy.slug, adults));
    // O da administradora, na criação da academia, e o da Rita. O do dono é da BeltFlow e não conta.
    const back = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }).format((Math.floor(Date.now() / 3_600_000) + 1) * 3_600_000);
    await expect(
      page.getByText(new RegExp(`^Ainda dá para criar 28 convites até as? ${back}\\.$`)),
    ).toBeVisible();
    for (let i = 0; i < 28; i++)
      ok(
        await academy.owner.rpc("create_invitation", {
          p_academy_id: academy.academyId,
          p_email: `equipe-${i}-${id}@beltflow.test`,
          p_role: "instructor",
        }),
      );

    // A tela ainda acha que há vaga: quem recusa é o banco, e nada muda.
    const limit = new RegExp(
      `A academia já criou 30 convites nesta hora, o limite\\. Dá para criar mais a partir das? ${back}\\.`,
    );
    await press(personCard(page, "Paulo Reis"), /^Criar convite/);
    await expect(personCard(page, "Paulo Reis").getByRole("alert")).toContainText(limit);
    expect(await invitationsOf(academy.owner, paulo)).toEqual([]);
    await expect(page.getByRole("note")).toContainText("Confirmar vínculo continua funcionando.");

    const card = personCard(page, "Rita Lima");
    await press(card, /^Criar outro link/);
    await card.getByRole("button", { name: "Sim, criar outro" }).click();
    await expect(card.getByRole("alert")).toContainText("O link de antes continua valendo.");
    await expect(card.getByRole("alert")).toContainText(limit);
    expect(await invitationsOf(academy.owner, rita)).toEqual([true]);

    await page.goto(invitesUrl(academy.slug, kids));
    const patricia = personCard(page, "Patrícia Almeida");
    await verifyOn(patricia, /^Confirmar vínculo/, question("Theo Almeida", email));
    await expect(patricia.getByText("Vínculo confirmado.")).toBeVisible();
    expect(await verifiedChildren(academy.owner, guardian)).toEqual(["Theo Almeida"]);
  });

  test("o que impede o convite tem conserto, e o e-mail preenchido volta para o mesmo cartão", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    await addStudent(academy, "Davi Lima", { birthDate: KID, classes: [kids] });
    const lia = await addStudent(academy, "Lia Dona", { birthDate: KID, classes: [kids] });
    const joana = await addGuardian(
      academy,
      "Joana Almeida",
      { phone: "21977776666" },
      { [theo]: "mother" },
    );
    await addGuardian(academy, "Mestre Dono", { email: academy.ownerEmail }, { [lia]: "father" });
    const same = { email: `casal-${id}@beltflow.test`, classes: [adults] };
    await addStudent(academy, "Rita Lima", same);
    await addStudent(academy, "Paulo Lima", same);
    // O mestre também treina e se convidou pela ficha. E a Bia saiu com a conta ligada e voltou numa ficha nova.
    const master = { email: academy.ownerEmail, classes: [adults] };
    await inviteByApi(academy, "student", await addStudent(academy, "Mestre Dono", master));
    const returning = { email: `bia-${id}@beltflow.test`, classes: [adults] };
    const oldBia = await addStudent(academy, "Bia Costa", returning);
    const accepted = await inviteByApi(academy, "student", oldBia);
    await confirmedAccount(returning.email, "Bia Costa");
    await acceptByApi(returning.email, accepted);
    const left = await academy.owner.rpc("change_student_status", {
      p_student_id: oldBia,
      p_to: "cancelled",
      p_reason: "Saiu",
    });
    expect(left.error, left.error?.message).toBeNull();
    await addStudent(academy, "Bia Costa Souza", returning);
    const [otto, sergio] = await importStudents(academy, [
      { full_name: "Otto Reis", birth_date: KID, class_ids: [kids] },
      { full_name: "Sérgio Prado", birth_date: "1990-05-10", email: `sergio-${id}@beltflow.test` },
    ]);
    const stopped = await academy.owner.rpc("change_student_status", {
      p_student_id: sergio!,
      p_to: "inactive",
      p_reason: "Parou de treinar",
    });
    expect(stopped.error, stopped.error?.message).toBeNull();
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // A planilha traz inativa a criança sem responsável: ela aparece, com o que falta. Quem parou de treinar, não.
    await page.goto(invitesUrl(academy.slug, "none"));
    await expect(personCard(page, "Otto Reis")).toContainText("Falta o responsável legal");
    await expect(page.getByText("Sérgio Prado")).toHaveCount(0);
    // Vincular não a ativa: o cartão continua até alguém mudar o status, e só então aparece a mãe.
    await addGuardian(
      academy,
      "Marta Reis",
      { email: `marta-${id}@beltflow.test` },
      { [otto!]: "mother" },
    );
    await page.reload();
    await expect(personCard(page, "Otto Reis")).toContainText("Falta ativar o aluno");
    await expect(page.getByText("Marta Reis")).toHaveCount(0);
    await personCard(page, "Otto Reis").getByRole("link", { name: "Abrir a ficha" }).click();
    await page.waitForURL((url) => url.pathname.endsWith(otto!) && url.hash === "#status");
    const activated = await academy.owner.rpc("change_student_status", {
      p_student_id: otto!,
      p_to: "active",
      p_reason: "Tem responsável",
    });
    expect(activated.error, activated.error?.message).toBeNull();
    await page.goto(invitesUrl(academy.slug, "none"));
    await expect(personCard(page, "Marta Reis")).toContainText("Falta conferir");
    await expect(personCard(page, "Otto Reis")).toHaveCount(0);

    await page.goto(invitesUrl(academy.slug, adults));
    await expect(personCard(page, "Mestre Dono")).toContainText(
      "Você mesmo criou este convite, e ele não funciona para você.",
    );
    // A conta da Bia ficou na ficha antiga: o cartão leva até ela, e com o acesso revogado o convite novo vale.
    const bia = personCard(page, "Bia Costa Souza");
    await expect(bia).toContainText("Mesmo e-mail de Bia Costa (ficha cancelada)");
    await bia.getByRole("link", { name: "Abrir a ficha antiga" }).click();
    await page.waitForURL((url) => url.pathname.endsWith(oldBia) && url.hash === "#portal");
    await press(page.locator("#portal"), "Revogar acesso");
    await page.getByRole("button", { name: "Confirmar revogação" }).click();
    await expect(page.getByText("Acesso revogado.")).toBeVisible();
    await page.goto(invitesUrl(academy.slug, adults));
    await acceptByApi(returning.email, (await createOn(bia)).token);

    await page.goto(invitesUrl(academy.slug, adults));
    await expect(personCard(page, "Rita Lima")).toContainText("Mesmo e-mail de Paulo Lima");
    await expect(personCard(page, "Paulo Lima")).toContainText("Mesmo e-mail de Rita Lima");
    await expect(
      personCard(page, "Rita Lima").getByRole("link", { name: /^Corrigir o e-mail/ }),
    ).toBeVisible();

    await page.goto(invitesUrl(academy.slug, kids));
    await expect(personCard(page, "Davi Lima").getByRole("link")).toHaveText(/^Abrir a ficha/);
    // Ninguém confere o próprio vínculo.
    await expect(personCard(page, "Mestre Dono")).toContainText(
      "Outra pessoa, dono ou administrador, precisa conferir e convidar.",
    );
    await expect(personCard(page, "Mestre Dono").getByRole("button")).toHaveCount(0);
    await expect(
      personCard(page, "Mestre Dono").getByRole("link", {
        name: /^Não é você\? Corrigir o e-mail/,
      }),
    ).toHaveAttribute("href", /\/guardians\/[0-9a-f-]{36}\/edit\?from=/);

    const card = personCard(page, "Joana Almeida");
    await expect(card).toContainText("Sem e-mail");
    await card.getByRole("link", { name: /^Preencher o e-mail/ }).click();
    await page.waitForURL(new RegExp(`/guardians/${joana}/edit`));
    await expect(page.getByRole("link", { name: "Convidar para o portal" })).toBeVisible();
    await expect(page.getByText(/Trocar o e-mail/)).toHaveCount(0);
    const email = `joana-${id}@beltflow.test`;
    const field = page.getByLabel("E-mail");
    await waitForHydration(field);
    await field.fill(email);
    await page.getByRole("button", { name: "Salvar responsável" }).click();
    await page.waitForURL(
      (url) => url.searchParams.get("class") === kids && url.hash === `#guardian-${joana}`,
    );
    await expect(card).toContainText("Falta conferir");
    await expect(card).toContainText(email);
    await expect(card).toBeInViewport();

    // Conferida e convidada, o formulário avisa o que a troca do e-mail desfaz.
    await verifyOn(card, /^Confirmar vínculo/, question("Theo Almeida", email));
    await createOn(card);
    await page.goto(`/app/${academy.slug}/guardians/${joana}/edit`);
    await expect(
      page.getByText(
        "Trocar o e-mail tira esta pessoa do portal: será preciso convidar de novo e conferir o vínculo outra vez.",
      ),
    ).toBeVisible();
  });

  test("quem entrou e espera está na Visão geral e no alto da tela, até alguém conferir", async ({
    page,
    browser,
  }, testInfo) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const theo = await addStudent(academy, "Theo Almeida", { birthDate: KID, classes: [kids] });
    const email = `patricia-${id}@beltflow.test`;
    const guardian = await addGuardian(
      academy,
      "Patrícia Almeida",
      { email },
      { [theo]: "mother" },
    );
    await addStudent(academy, "Rita Lima", {
      email: `rita-${id}@beltflow.test`,
      classes: [adults],
    });
    // Pela ficha continua dando para convidar antes de conferir.
    const token = await inviteByApi(academy, "guardian", guardian);
    const phone = await otherSession(browser, testInfo);
    try {
      const mother = await phone.newPage();
      await signUpAndAccept(mother, token, "Patrícia Almeida", email, {
        expectPortalStudent: false,
      });
      const wait = mother.getByRole("heading", {
        name: "A academia ainda precisa confirmar o seu vínculo",
      });
      await expect(wait).toBeVisible();

      await loginAs(page, academy.ownerEmail, PASSWORD);
      await page.goto(`/app/${academy.slug}`);
      await expect(
        page.getByText("1 responsável já entrou no portal e espera você conferir o vínculo."),
      ).toBeVisible();
      await page.getByRole("link", { name: "Conferir agora" }).click();
      // Abre na primeira turma com algo por fazer, que não é a do filho dela.
      await page.waitForURL((url) => url.searchParams.get("class") === adults);
      const card = group(page, "Entraram e esperam você").getByRole("listitem");
      await expect(card).toHaveCount(1);
      // Com o e-mail corrigido, ela deixa de esperar, e o cartão vai para a turma do filho: é para lá que se volta.
      await press(card, /^Confirmar vínculo/);
      await expect(card.getByRole("link", { name: /^O e-mail está errado/ })).toHaveAttribute(
        "href",
        new RegExp(`class%3D${kids}$`),
      );
      await card.getByRole("button", { name: "Cancelar" }).click();
      await verifyOn(card, /^Confirmar vínculo/, question("Theo Almeida", email));
      const done = page.getByText(
        "Vínculo confirmado. Patrícia Almeida já vê Theo Almeida no portal.",
      );
      await expect(done).toBeVisible();
      await expect(group(page, "Entraram e esperam você")).toHaveCount(0);
      await expect(page.locator(":focus")).toContainText("Vínculo confirmado.");

      await page.goto(`/app/${academy.slug}`);
      await expect(page.getByRole("heading", { level: 1, name: "Visão geral" })).toBeVisible();
      await expect(page.getByText("já entrou no portal")).toHaveCount(0);
      await mother.goto("/portal");
      await mother.waitForURL((url) => url.pathname === `/portal/${academy.slug}`);
      await expect(wait).toHaveCount(0);
    } finally {
      await phone.close();
    }
  });

  test("com mais de 200 convites abertos, os filtros de Alunos continuam abrindo", async ({
    page,
  }) => {
    const academy = await createInviteAcademy(uniqueSuffix());
    manyAdults(academy.academyId, { invited: 230, others: 3 });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const count = (state: string) => page.goto(`/app/${academy.slug}/students?portal=${state}`);
    // Antes, o endereço da leitura levava o id de cada convidado, e a tela não abria.
    await count("pending");
    await expect(page.getByText("230 alunos, acesso ao portal: convite pendente")).toBeVisible();
    await count("none");
    await expect(page.getByText("3 alunos, acesso ao portal: sem acesso")).toBeVisible();
  });

  test("só dono e administrador; na lista, sem acesso é adulto; suspensa, só o aviso", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids, adults } = academy.classes;
    const birthDate = birthDateYearsAgo(9);
    const theo = await addStudent(academy, "Theo Almeida", {
      birthDate,
      phone: "21966665555",
      classes: [kids],
    });
    const rita = await addStudent(academy, "Rita Lima", {
      email: `rita-${id}@beltflow.test`,
      classes: [adults],
    });
    const patricia = await addGuardian(
      academy,
      "Patrícia Almeida",
      { email: `patricia-${id}@beltflow.test`, phone: "21955554444" },
      { [theo]: "mother" },
    );
    const url = invitesUrl(academy.slug, kids);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    // Nem telefone nem nascimento no que chega ao navegador.
    const html = await (await page.request.get(url)).text();
    expect(html).toContain("Patrícia Almeida");
    expect(html).not.toMatch(/5555-?4444|6666-?5555/);
    expect(html).not.toContain(birthDate);

    await page.goto(`/app/${academy.slug}/students?portal=none`);
    await expect(
      page.getByText("Criança não tem conta: quem entra é o responsável."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Rita Lima/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Theo Almeida/ })).toHaveCount(0);

    await page.goto(`/app/${academy.slug}/classes/${kids}`);
    await page.getByRole("link", { name: "Convidar para o portal" }).click();
    await page.waitForURL((u) => u.searchParams.get("class") === kids);
    await expect(personCard(page, "Patrícia Almeida")).toBeVisible();

    // A mesma conta, com outro papel, e uma conta que não é da academia: 404 de verdade.
    const [admin] = ok(
      await academy.owner
        .from("academy_memberships")
        .select("id")
        .eq("academy_id", academy.academyId)
        .eq("role", "admin"),
    );
    await loginAs(page, academy.adminEmail, PASSWORD);
    expect((await page.goto(url))!.status()).toBe(200);
    for (const role of ["instructor", "financial"] as const) {
      const { error } = await academy.owner.rpc("change_member_role", {
        p_membership_id: admin!.id,
        p_role: role,
      });
      expect(error, error?.message).toBeNull();
      expect((await page.goto(url))!.status(), role).toBe(404);
      await expectNotFound(page);
      await page.goto(`/app/${academy.slug}/students`);
      await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Convidar para o portal" })).toHaveCount(0);
    }
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    expect((await page.goto(url))!.status()).toBe(404);

    // Suspensa com a tela já aberta: o banco ainda deixa revogar, e não deixa criar nem conferir. O link de antes não cai,
    // e a conferência não se desfaz.
    await inviteByApi(academy, "student", rita);
    await verifyByApi(academy, patricia, [theo]);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    const other = await page.context().newPage();
    await other.goto(url);
    const verified = personCard(other, "Patrícia Almeida");
    await press(verified, /^Conferiu por engano\?/);
    await page.goto(invitesUrl(academy.slug, adults));
    const open = personCard(page, "Rita Lima");
    await press(open, /^Criar outro link/);
    await suspendAcademy(academy.academyId);
    try {
      await verified.getByRole("button", { name: "Sim, desfazer" }).click();
      await expect(verified.getByRole("alert")).toContainText("A academia está suspensa");
      expect(await verifiedChildren(academy.owner, patricia)).toEqual(["Theo Almeida"]);
      await other.close();

      await open.getByRole("button", { name: "Sim, criar outro" }).click();
      await expect(open.getByRole("alert")).toContainText("A academia está suspensa");
      await expect(open.getByRole("alert")).toContainText("O link de antes continua valendo.");
      expect(await invitationsOf(academy.owner, rita)).toEqual([true]);

      await page.goto(url);
      await expect(
        page.getByRole("main").getByText("Academia suspensa: nada pode ser salvo."),
      ).toBeVisible();
      await expect(page.getByText("Patrícia Almeida")).toHaveCount(0);
      await page.goto(`/app/${academy.slug}/students`);
      await expect(page.getByRole("link", { name: "Convidar para o portal" })).toHaveCount(0);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});

test("quem é de duas academias vê, em cada uma, só as pessoas dela", async ({ page, isMobile }) => {
  test.skip(isMobile, "A regra roda uma vez, no computador.");
  const id = uniqueSuffix();
  const here = await createInviteAcademy(id);
  const there = await createInviteAcademy(`${id}b`);
  const invite = ok(
    await there.owner.rpc("create_invitation", {
      p_academy_id: there.academyId,
      p_email: here.ownerEmail,
      p_role: "admin",
    }),
  );
  ok(await here.owner.rpc("accept_invitation", { p_token: invite }));
  await addStudent(here, "Rita Lima", { email: `rita-${id}@beltflow.test` });
  // Na outra, uma mãe que já entrou e espera a conferência.
  const email = `vera-${id}@beltflow.test`;
  const davi = await addStudent(there, "Davi Vizinho", { birthDate: KID });
  const vera = await addGuardian(there, "Vera Vizinha", { email }, { [davi]: "mother" });
  const token = await inviteByApi(there, "guardian", vera);
  await confirmedAccount(email, "Vera Vizinha");
  await acceptByApi(email, token);

  await loginAs(page, here.ownerEmail, PASSWORD);
  const notice = page.getByText("1 responsável já entrou no portal");
  await page.goto(`/app/${here.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Visão geral" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.goto(invitesUrl(here.slug));
  await expect(personCard(page, "Rita Lima")).toBeVisible();
  await expect(page.getByText("1 pessoa. Falta convidar 1.")).toBeVisible();
  await expect(page.getByText(/Vizinh/)).toHaveCount(0);

  await page.goto(`/app/${there.slug}`);
  await expect(notice).toBeVisible();
  await page.goto(invitesUrl(there.slug));
  await expect(group(page, "Entraram e esperam você")).toContainText("Vera Vizinha");
  await expect(page.getByText("Rita Lima")).toHaveCount(0);
});

test.describe("do lado da família", () => {
  /** O responsável de crianças novas, com o vínculo de `verified` conferido e um convite aberto. */
  async function invited(
    academy: InviteAcademy,
    name: string,
    email: string,
    { verified, waiting = [] }: { verified: string[]; waiting?: string[] },
  ) {
    const ids: string[] = [];
    for (const child of [...verified, ...waiting])
      ids.push(await addStudent(academy, child, { birthDate: KID }));
    const links = Object.fromEntries(ids.map((id) => [id, "mother" as const]));
    const guardian = await addGuardian(academy, name, { email }, links);
    await verifyByApi(academy, guardian, ids.slice(0, verified.length));
    return { guardian, token: await inviteByApi(academy, "guardian", guardian) };
  }

  test("outra conta no aparelho: sai, entra com a certa e volta; o link trocado manda para o mais novo", async ({
    page,
    isMobile,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    // As mesmas duas letras e o mesmo provedor: a máscara é igual, e quem sabe que a conta é outra é o banco.
    const [right, wrong] = [`marina.costa-${id}@beltflow.test`, `marcos.costa-${id}@beltflow.test`];
    const { guardian, token: old } = await invited(academy, "Marina Costa", right, {
      verified: ["Theo Costa"],
      waiting: ["Caio Reis"],
    });
    const [first] = ok(
      await academy.owner.from("portal_invitations").select("id").eq("guardian_id", guardian),
    );
    const revoked = await academy.owner.rpc("revoke_portal_invitation", {
      p_invitation_id: first!.id,
    });
    expect(revoked.error, revoked.error?.message).toBeNull();
    const token = await inviteByApi(academy, "guardian", guardian);
    await confirmedAccount(wrong, "Marcos Costa");
    await confirmedAccount(right, "Marina Costa");

    if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
    // Com a conta errada desde o começo, a tela diz antes, e não oferece aceitar (Sprint 19b).
    await loginAs(page, wrong, PASSWORD);
    await page.goto(`/invite/portal/${token}`);
    await expect(page.getByText("Este convite é para outro e-mail")).toBeVisible();
    await expect(page.getByRole("button", { name: "Aceitar convite" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Sair e entrar com o e-mail do convite" }),
    ).toHaveCount(1);

    // A tela aberta com a conta certa, e a outra que entrou depois, noutra aba: aí quem recusa é o aceite.
    await loginAs(page, right, PASSWORD);
    await page.goto(`/invite/portal/${token}`);
    const exit = page.getByRole("button", { name: "Sair e entrar com outra conta" });
    await expect(page.getByText("Este convite é para outro e-mail")).toHaveCount(0);
    await expect(exit).toHaveCount(1);
    const tab = await page.context().newPage();
    await loginAs(tab, wrong, PASSWORD);
    await tab.close();
    // De volta à primeira aba, como a pessoa faz.
    await page.bringToFront();
    await expectTapTarget(exit);
    // Sem sinal, o aviso cabe no cartão, que corta o que sobra, e chama o botão pelo nome dele.
    await waitForHydration(exit);
    await page.context().setOffline(true);
    await exit.click();
    const offline = page.getByRole("alert").filter({ hasText: "Sem conexão" });
    await expect(offline).toHaveText(
      "Sem conexão: não foi possível sair. Conecte-se e toque em “Sair e entrar com outra conta” de novo.",
    );
    await expectInsideCard(page, offline);
    await page.context().setOffline(false);
    await acceptInvite(page);
    const refusal = page.getByRole("alert").filter({ hasText: "foi feito para outro e-mail" });
    // O toBeFocused também exige a janela ativa, e aqui houve outra aba: no Safari do GitHub ele falhou duas
    // vezes sem dizer onde estava o foco. O que o app decide é o elemento; se for outro, a falha diz qual.
    await expect
      .poll(() =>
        refusal.evaluate((box) => {
          const active = document.activeElement;
          if (active === box) return "a recusa";
          const name = active?.textContent?.trim().slice(0, 60);
          return `${active?.localName} "${name}", janela ${document.hasFocus()}, ${document.visibilityState}`;
        }),
      )
      .toBe("a recusa");
    // O botão fica junto da recusa, e não lá em cima, antes dos termos.
    await expect(exit).toHaveCount(2);
    const button = exit.last();
    await expectTapTarget(button);
    const [message, below] = [(await refusal.boundingBox())!, (await button.boundingBox())!];
    expect(below.y - (message.y + message.height)).toBeLessThan(40);
    // Ele não alarga o cartão.
    expect(await cutText(page)).toEqual([]);
    await button.click();
    await page.waitForURL((url) => url.pathname === "/login");
    await expect(page.getByText("para aceitar o convite.")).toBeVisible();
    await waitForHydration(page.getByLabel("E-mail"));
    await page.getByLabel("E-mail").fill(right);
    await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => url.pathname === `/invite/portal/${token}`);

    // A mensagem mais velha da conversa: o link foi trocado, e a nova já está no WhatsApp dela.
    await page.goto(`/invite/portal/${old}`);
    await expect(
      page.getByText(
        "Este link não vale mais. Se a academia mandou outro depois, use a mensagem mais nova. Se não mandou, peça um novo.",
      ),
    ).toBeVisible();
    await expect(page.getByText(`Você está conectado como ${right}.`)).toBeVisible();
    await expect(exit).toHaveCount(1);
    // Ela ainda não entrou: o portal só diria que a conta não tem acesso.
    const enter = page.getByRole("link", { name: "Ir para o portal" });
    await expect(enter).toHaveCount(0);

    // Já vê um filho: o que falta conferir é outro aluno, e não o vínculo dela.
    await page.goto(`/invite/portal/${token}`);
    await acceptInvite(page);
    await expect(page.getByText("Pronto, acesso liberado.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Theo Costa/ })).toBeVisible();
    await expect(
      page.getByText(
        "Há mais um aluno ligado ao seu cadastro, esperando a academia conferir. Se você não espera ver mais ninguém, avise a academia.",
      ),
    ).toBeVisible();
    await expect(page.getByText("ainda precisa confirmar o seu vínculo")).toHaveCount(0);
    await expect(page.getByText("Caio Reis")).toHaveCount(0);
    await page.goto(`/invite/portal/${old}`);
    await expect(enter).toBeVisible();
  });

  test("a avó sem a marca de responsável legal aceita, e a tela não promete confirmação", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const email = `avo-${id}@beltflow.test`;
    const { guardian, token } = await invited(academy, "Alda Rocha", email, { verified: [] });
    const neto = await addStudent(academy, "Neto Rocha", { birthDate: KID });
    const link = await academy.owner.rpc("link_guardian", {
      p_student_id: neto,
      p_guardian_id: guardian,
      p_relationship: "grandparent",
      p_is_legal: false,
    });
    expect(link.error, link.error?.message).toBeNull();
    await verifyByApi(academy, guardian, [neto]);
    await confirmedAccount(email, "Alda Rocha");
    await loginAs(page, email, PASSWORD);
    await page.goto(`/invite/portal/${token}`);
    await acceptInvite(page);
    await expect(page.getByText("Convite aceito.", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Esta conta não tem acesso ao portal agora" }),
    ).toBeVisible();
    await expect(page.getByText(/Falta só|confirmar o vínculo/)).toHaveCount(0);
  });

  test("um e-mail comprido, sem hífen, cabe em 320 px: no convite do portal, no da equipe e na conta", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Medidas de tela: só no celular.");
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    // 60 letras, com o começo que a máscara mostra, para a tela inteira aparecer.
    const email = `${`mariaaparecidadossantosalbuquerque${id}`.padEnd(46, "a").slice(0, 46)}@beltflow.test`;
    expect(email).toHaveLength(60);
    const { token } = await invited(academy, "Maria Aparecida", email, {
      verified: ["Theo Costa"],
    });
    const team = ok(
      await academy.owner.rpc("create_invitation", {
        p_academy_id: academy.academyId,
        p_email: email,
        p_role: "instructor",
      }),
    );
    await confirmedAccount(email, "Maria Aparecida");
    await page.setViewportSize({ width: 320, height: 640 });
    await loginAs(page, email, PASSWORD);
    for (const path of [`/invite/portal/${token}`, `/invite/${team}`, "/account"]) {
      await page.goto(path);
      await expect(page.getByText(email)).toBeVisible();
      expect(await cutText(page), path).toEqual([]);
      await expectNoHorizontalScroll(page);
    }
    for (const path of [`/invite/portal/${token}`, `/invite/${team}`]) {
      await page.goto(path);
      for (const control of [
        page.getByRole("button", { name: "Sair e entrar com outra conta" }),
        page.getByRole("button", { name: "Aceitar convite" }),
      ])
        await expectWithinScreenWidth(page, control);
    }

    // Com a conta de outra pessoa, o aviso traz um botão comprido, que também não pode alargar a tela.
    await loginAs(page, academy.adminEmail, PASSWORD);
    for (const path of [`/invite/portal/${token}`, `/invite/${team}`]) {
      await page.goto(path);
      await expect(page.getByText("Este convite é para outro e-mail.")).toBeVisible();
      expect(await cutText(page), path).toEqual([]);
      // Sem sinal, o aviso também não passa da beira.
      const exit = page.getByRole("button", { name: "Sair e entrar com o e-mail do convite" });
      await waitForHydration(exit);
      await page.context().setOffline(true);
      await exit.click();
      await expectInsideCard(page, page.getByRole("alert").filter({ hasText: "Sem conexão" }));
      await page.context().setOffline(false);
    }
  });
});

test.describe("no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "Medidas de tela: só no celular.");

  test("cabe em 375 e em 320 px, com nome comprido, e o botão toma a largura do cartão", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createInviteAcademy(id);
    const { kids } = academy.classes;
    const long = "Maria Aparecida dos Santos Albuquerque Cavalcanti";
    const theo = await addStudent(academy, `Theodoro ${long}`, { birthDate: KID, classes: [kids] });
    const davi = await addStudent(academy, "Davi Lima", { birthDate: KID, classes: [kids] });
    await addGuardian(
      academy,
      long,
      { email: `${"comprido".repeat(6)}-${id}@beltflow.test` },
      { [theo]: "mother", [davi]: "legal_guardian" },
    );
    const rita = await addStudent(academy, "Rita Lima", {
      email: `rita-${id}@beltflow.test`,
      phone: "21988887777",
      classes: [kids],
    });
    await addStudent(academy, "Paulo Reis", { email: `paulo-${id}@beltflow.test` });
    await inviteByApi(academy, "student", rita);
    await loginAs(page, academy.ownerEmail, PASSWORD);

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto(invitesUrl(academy.slug, kids));
      const card = personCard(page, long);
      const cardWidth = (await card.boundingBox())!.width;
      expect(cardWidth).toBeLessThanOrEqual(width);
      await expectNoHorizontalScroll(page);
      for (const control of [
        page.getByRole("link", { name: "Alunos", exact: true }).last(),
        card.getByRole("link", { name: "Ficha de Davi Lima" }),
        card.getByRole("button", { name: /com Davi Lima, de/ }),
        personCard(page, "Rita Lima").getByRole("button", { name: /^Criar outro link/ }),
      ]) {
        await expectWithinScreenWidth(page, control);
        await expectTapTarget(control);
      }
      const main = card.getByRole("button", { name: /com Davi Lima, de/ });
      // O cartão tem 16 px de respiro de cada lado.
      expect((await main.boundingBox())!.width).toBeGreaterThanOrEqual(cardWidth - 34);
      await press(card, /com Davi Lima, de/);
      await expectNoHorizontalScroll(page);
      await expectTapTarget(card.getByRole("button", { name: "Sim, conferi" }));
      await expectTapTarget(card.getByRole("link", { name: /^O e-mail está errado/ }));

      const open = personCard(page, "Rita Lima");
      await press(open, /^Criar outro link/);
      await open.getByRole("button", { name: "Sim, criar outro" }).click();
      const whatsapp = open.getByRole("link", { name: /^Abrir WhatsApp/ });
      await expectWithinScreenWidth(page, whatsapp);
      await expectTapTarget(whatsapp);
      await expectTapTarget(open.getByRole("button", { name: "Copiar mensagem" }));
      await expectNoHorizontalScroll(page);
    }
  });
});
