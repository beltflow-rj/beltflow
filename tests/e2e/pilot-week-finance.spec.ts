import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";

import { confirmedAccount } from "./billing-helpers";
import { formatDateBR, invoiceRow, loginAs, monthParam } from "./finance-helpers";
import { expect, type Page, test } from "./fixtures";
import {
  addDaysIso,
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  getConfirmationLink,
  PASSWORD,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  acceptByApi,
  addGuardian,
  createInviteAcademy,
  type InviteAcademy,
  inviteByApi,
  ok,
  verifyByApi,
} from "./portal-invites-helpers";
import { psql } from "./site-helpers";

// O que o ensaio da primeira semana do piloto encontrou no financeiro e no portal das famílias: quem parou e ainda
// deve, de quem são as mensalidades a gerar, a troca de plano antes do primeiro mês, a conta nova e o total de quem tem
// mais de um filho. Academia descartável por teste, com dados sintéticos. O mês é o que vem: nele nada depende do dia em
// que o teste roda. Roda no computador e no celular.

const none = null as unknown as string;
const noNumber = null as unknown as number;
const MONTH = addMonths(competenceOf(todayInAcademy()), 1);
const LABEL = formatCompetence(MONTH);

async function school(id: string) {
  const academy = await createInviteAcademy(id);
  const { owner, academyId } = academy;
  const plan = async (name: string, cents: number) =>
    ok(
      await owner.rpc("save_membership_plan", {
        p_academy_id: academyId,
        p_plan_id: none,
        p_name: name,
        p_amount_cents: cents,
        p_description: none,
      }),
    );
  const plans = { monthly: await plan("Mensal", 18000), family: await plan("Família", 12000) };
  return {
    ...academy,
    plans,
    async student(
      name: string,
      planId: string,
      {
        birthDate = "1992-08-14",
        startsOn = MONTH,
      }: { birthDate?: string; startsOn?: string } = {},
    ) {
      const studentId = ok(
        await owner.rpc("create_student", {
          p_academy_id: academyId,
          p_full_name: name,
          p_birth_date: birthDate,
          p_email: none,
          p_phone: none,
          p_status: "experimental",
          p_enrolled_on: todayInAcademy(),
          p_declared_belt: "white",
          p_declared_degree: 0,
          p_notice_version: "e2e-v1",
        }),
      );
      ok(
        await owner.rpc("subscribe_student", {
          p_student_id: studentId,
          p_plan_id: planId,
          p_starts_on: startsOn,
          p_discount_kind: "none",
          p_discount_value: noNumber,
          p_due_day: 15,
          p_notes: none,
        }),
      );
      return studentId;
    },
  };
}
const generate = async ({ owner, academyId }: InviteAcademy, cancelled?: string[]) =>
  ok(
    await owner.rpc("generate_invoices", {
      p_academy_id: academyId,
      p_competence: MONTH,
      ...(cancelled && { p_cancelled_invoice_ids: cancelled }),
    }),
  );
const invoicesOf = async ({ owner }: InviteAcademy, studentId: string) =>
  ok(await owner.from("invoices").select("id, status").eq("student_id", studentId));

const monthUrl = (slug: string, status = "") =>
  `/app/${slug}/finance?month=${monthParam(MONTH)}${status}`;
const phone = (page: Page, isMobile: boolean) =>
  isMobile ? page.setViewportSize({ width: 320, height: 720 }) : Promise.resolve();

test("quem parou aparece com o que deve; cancelada a mensalidade, a tela leva ao plano com o mesmo motivo", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const name = (first: string) => `${first} Semana ${id}`;
  const academy = await school(id);
  const { owner, slug, plans } = academy;
  const vini = await academy.student(name("Vinícius"), plans.monthly);
  await academy.student(name("Ana"), plans.monthly);
  await generate(academy);
  await academy.student(name("Jonas"), plans.monthly);
  for (const to of ["active", "on_leave"] as const)
    expect(
      (await owner.rpc("change_student_status", { p_student_id: vini, p_to: to, p_reason: none }))
        .error,
    ).toBeNull();

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(monthUrl(slug));
  const stopped = page.getByRole("group", { name: "Quem parou e ainda deve (1)" });
  await expect(stopped).toContainText(`${name("Vinícius")} aluno afastado, falta R$ 180,00`);
  await expectTapTarget(stopped.getByRole("link"));
  await expect(invoiceRow(page, name("Vinícius"))).toContainText("aluno afastado");
  // Só falta o Jonas, e a tela diz o nome.
  await expect(page.getByRole("region", { name: `Gerar mensalidades de ${LABEL}` })).toContainText(
    `Só quem ainda não tem a mensalidade deste mês:${name("Jonas")}`,
  );
  await expect(
    page.getByText("Conta pelo mês da mensalidade, e não pelo dia em que o dinheiro entrou."),
  ).toBeVisible();
  await expectNoHorizontalScroll(page);

  // No filtro, a linha sai da lista junto com a resposta: a oferta fica no alto dela.
  await page.goto(monthUrl(slug, "&status=pending"));
  const cancel = invoiceRow(page, name("Vinícius")).getByRole("button", {
    name: /^Cancelar mensalidade/,
  });
  await waitForHydration(cancel);
  await cancel.click();
  const sheet = page.getByRole("dialog", { name: "Cancelar mensalidade" });
  await sheet.getByLabel("Motivo").fill("Mudou de cidade");
  await sheet.getByRole("button", { name: "Cancelar mensalidade" }).click();
  await expect(invoiceRow(page, name("Vinícius"))).toHaveCount(0);
  await expect(stopped).toHaveCount(0);
  const stop = page.getByRole("link", { name: "Parar as próximas mensalidades" });
  await expect(stop).toBeVisible();
  await expect(
    page.getByText("o plano dele continua aberto, e as próximas ainda saem."),
  ).toBeVisible();
  await expectTapTarget(stop);
  await expectNoHorizontalScroll(page);
  // Nada além da mensalidade mudou até aqui.
  const open = async () =>
    ok(
      await owner
        .from("student_subscriptions")
        .select("void_reason")
        .eq("student_id", vini)
        .is("voided_at", null),
    );
  expect(await open()).toHaveLength(1);

  await stop.click();
  const form = card(page, "Mensalidades").getByRole("form", { name: "Anular ligação: Mensal" });
  await expect(form.getByLabel("Motivo da anulação")).toHaveValue("Mudou de cidade");
  await expect(form.getByLabel("Motivo da anulação")).toBeInViewport();
  await expectNoHorizontalScroll(page);
  await form.getByLabel("Motivo da anulação").fill("Mudou de cidade em dezembro");
  await form.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(card(page, "Mensalidades").getByText("Ligação anulada.")).toBeVisible();
  expect(await open()).toEqual([]);
});

test("trocar de plano antes do primeiro mês: dois passos, e o plano novo vale desde o mesmo dia", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await school(id);
  const { owner, slug, plans } = academy;
  const lorena = await academy.student(`Lorena Semana ${id}`, plans.monthly);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${slug}/students/${lorena}`);
  const section = card(page, "Mensalidades");
  const change = section.getByRole("button", { name: "Trocar de plano" });
  await waitForHydration(change);
  await change.click();
  const form = section.getByRole("form", { name: "Trocar de plano" });
  await expect(form).toContainText("Passo 1 de 2: anule a ligação com o plano Mensal.");
  await expect(form.getByLabel("Começa em")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await form.getByRole("button", { name: "Anular e escolher o plano novo" }).click();

  await expect(form).toContainText("Passo 2 de 2: escolha o plano novo.");
  await expect(form.getByLabel("Plano", { exact: true })).toBeFocused();
  await expect(form.getByLabel("Plano", { exact: true })).toHaveValue("");
  await expect(form.getByLabel("Começa em")).toHaveValue(MONTH);
  await expectNoHorizontalScroll(page);
  await form.getByLabel("Plano", { exact: true }).selectOption({ label: "Família (R$ 120,00)" });
  await form.getByRole("button", { name: "Ligar ao plano" }).click();
  await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
  const links = ok(
    await owner
      .from("student_subscriptions")
      .select("plan_id, starts_on, due_day")
      .eq("student_id", lorena)
      .is("voided_at", null),
  );
  expect(links).toEqual([{ plan_id: plans.family, starts_on: MONTH, due_day: 15 }]);

  // Gerado o mês, a data sugerida é a do seguinte, e o banco a aceita.
  await generate(academy);
  await page.reload();
  await waitForHydration(change);
  await change.click();
  const next = addMonths(MONTH, 1);
  await expect(form.getByLabel("Começa em")).toHaveValue(next);
  await expect(form).toContainText(
    `A data sugerida é ${formatDateBR(next)}, porque ${LABEL} já tem`,
  );
  // Uma data do mês já gerado: a recusa diz como não cobrar o mês errado.
  await form.getByLabel("Plano", { exact: true }).selectOption({ label: "Mensal (R$ 180,00)" });
  await form.getByLabel("Começa em").fill(MONTH);
  await form.getByRole("button", { name: "Salvar troca de plano" }).click();
  await expect(form).toContainText("não mude a data: anule a ligação errada e ligue de novo.");
  await form.getByLabel("Começa em").fill(next);
  await form.getByRole("button", { name: "Salvar troca de plano" }).click();
  await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
});

test("a troca que parou no meio: ao recarregar, o plano antigo não vem escolhido, e a tela diz qual era", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await school(id);
  const { slug, plans } = academy;
  const nilo = await academy.student(`Nilo Semana ${id}`, plans.monthly);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${slug}/students/${nilo}`);
  const section = card(page, "Mensalidades");
  const change = section.getByRole("button", { name: "Trocar de plano" });
  await waitForHydration(change);
  await change.click();
  await section.getByRole("button", { name: "Anular e escolher o plano novo" }).click();
  await expect(section.getByText("Passo 2 de 2: escolha o plano novo.")).toBeVisible();

  await page.reload();
  const link = section.getByRole("button", { name: "Ligar a um plano" });
  await waitForHydration(link);
  await link.click();
  const form = section.getByRole("form", { name: "Ligar a um plano" });
  await expect(form).toContainText(
    `A troca de plano parou no meio: a ligação com o plano Mensal foi anulada, e o aluno está sem plano. Escolha o plano novo. O início, ${formatDateBR(MONTH)}, e o vencimento (dia 15) são os de antes.`,
  );
  await expect(form.getByLabel("Plano", { exact: true })).toHaveValue("");
  await expect(form.getByLabel("Começa em")).toHaveValue(MONTH);
  await expectNoHorizontalScroll(page);
});

test("a mãe de dois: a conta nova manda abrir o e-mail, o link serve de novo, e o portal soma os filhos", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await school(id);
  const birthDate = addDaysIso(todayInAcademy(), -3000);
  const kids: string[] = [];
  for (const first of ["Lara", "Theo"])
    kids.push(await academy.student(`${first} Semana ${id}`, academy.plans.family, { birthDate }));
  const email = `mae-semana-${id}@beltflow.test`;
  const mother = await addGuardian(
    academy,
    `Carla Semana ${id}`,
    { email },
    Object.fromEntries(kids.map((kid) => [kid, "mother" as const])),
  );
  await verifyByApi(academy, mother, kids);
  await generate(academy);
  // A da Lara foi refeita: no banco são duas, a cancelada e a que vale.
  const [first] = await invoicesOf(academy, kids[0]!);
  expect(
    (await academy.owner.rpc("cancel_invoice", { p_invoice_id: first!.id, p_reason: "Refeita" }))
      .error,
  ).toBeNull();
  await generate(academy, [first!.id]);
  expect(await invoicesOf(academy, kids[0]!)).toHaveLength(2);
  const token = await inviteByApi(academy, "guardian", mother);

  const invite = `/invite/portal/${token}`;
  await page.goto(`/signup?next=${encodeURIComponent(invite)}`);
  await page.getByLabel("Nome completo").fill("Carla Fictícia");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirmar senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  const title = page.getByRole("heading", { name: "Agora, abra o seu e-mail" });
  await expect(title).toBeInViewport();
  await expect(page.getByRole("status")).toContainText(`Se ${email} ainda não tem conta`);
  await expect(page.getByRole("status")).toContainText("ele vale 1 hora");
  await expectNoHorizontalScroll(page);
  // Corrigir o e-mail volta ao formulário, com o convite.
  await page.getByRole("button", { name: "Corrigir o e-mail" }).click();
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();

  const sent = new URL(await getConfirmationLink(email));
  const link = `/auth/confirm${sent.search}`;
  await page.goto(link);
  await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await page.waitForURL((url) => url.pathname === invite);
  // Na segunda vez o link já foi usado, e ela continua conectada: a tela diz em que conta, e ela segue.
  await page.goto(link);
  await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await expect(
    page.getByRole("heading", { name: "Este link já foi usado ou venceu" }),
  ).toBeVisible();
  await expect(page.getByText(`Você está na conta ${email}.`)).toBeVisible();
  await expectTapTarget(page.getByRole("button", { name: "Sair" }));
  await expectTapTarget(page.getByRole("link", { name: "Continuar" }));
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Continuar" }).click();
  await page.waitForURL((url) => url.pathname === invite);
  await acceptByApi(email, token);

  const total = "Em aberto dos seus filhos: R$ 240,00. Nada venceu ainda.";
  await page.goto(`/portal/${academy.slug}`);
  await expect(page.getByText(total)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.goto(`/portal/${academy.slug}/mensalidades?aluno=${kids[0]}`);
  await expect(page.getByText(total)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: LABEL })).toHaveCount(1);
  await expect(page.getByText("Cancelada")).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // Este filho em dia e o irmão em aberto: o total vem com o telefone da academia, uma vez só.
  psql(
    `update public.academy_settings set phone = '2126223040' where academy_id = '${academy.academyId}'`,
  );
  ok(
    await academy.owner.rpc("record_payment", {
      p_invoice_id: (await invoicesOf(academy, kids[0]!)).find((i) => i.status === "open")!.id,
      p_amount_cents: 12000,
      p_paid_on: todayInAcademy(),
      p_method: "pix",
      p_reference: none,
      p_request_id: crypto.randomUUID(),
    }),
  );
  const left = "Em aberto dos seus filhos: R$ 120,00. Nada venceu ainda.";
  for (const path of ["", "/mensalidades"]) {
    await page.goto(`/portal/${academy.slug}${path}?aluno=${kids[0]}`);
    await expect(page.getByText(left)).toBeVisible();
    const call = page.getByRole("link", { name: /^Ligar para a academia/ });
    await expect(call).toHaveCount(1);
    await expectTapTarget(call);
    await expectNoHorizontalScroll(page);
  }
});

test("a mãe de um filho só não vê a soma", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await school(id);
  const birthDate = addDaysIso(todayInAcademy(), -3000);
  const kid = await academy.student(`Nina Semana ${id}`, academy.plans.family, { birthDate });
  const email = `mae-uma-${id}@beltflow.test`;
  const mother = await addGuardian(academy, `Rita Semana ${id}`, { email }, { [kid]: "mother" });
  await verifyByApi(academy, mother, [kid]);
  await generate(academy);
  await confirmedAccount(email, "Rita Fictícia");
  await acceptByApi(email, await inviteByApi(academy, "guardian", mother));
  await loginAs(page, email, PASSWORD);
  await page.goto(`/portal/${academy.slug}/mensalidades`);
  await expect(page.getByRole("heading", { level: 2, name: LABEL })).toHaveCount(1);
  await expect(page.getByText("dos seus filhos")).toHaveCount(0);
});
