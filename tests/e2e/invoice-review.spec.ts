import { addMonths, competenceOf, formatCompetence, lastDayOf } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import type { StudentStatus } from "@/lib/students/domain";

import { confirmedAccount } from "./billing-helpers";
import {
  type Client,
  createStudent,
  definition,
  formatDateBR,
  invoiceRow,
  loginAs,
  monthParam,
} from "./finance-helpers";
import { expect, type Page, test } from "./fixtures";
import {
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  PASSWORD,
  supabaseAs,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createPilotAcademy, reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";

// Sprint 15, parte C — a conferência antes de gerar as mensalidades: o total e os vencimentos são os que o
// banco grava, e quem costuma passar em branco (afastado cobrado, ativo sem plano) aparece com nome e link.
// Academia descartável por teste, com dados sintéticos. O mês é o que vem: nele o vencimento não depende do
// dia em que o teste roda. A tela de quem confere roda também no celular; as regras, só no computador.

const none = null as unknown as string;
const noNumber = null as unknown as number;

const TODAY = todayInAcademy();
const THIS_MONTH = competenceOf(TODAY);
const THIS_LABEL = formatCompetence(THIS_MONTH);
const LAST_MONTH = addMonths(THIS_MONTH, -1);
/** O mês a gerar, e o último dia em que um plano pode terminar para ficar fora dele. */
const MONTH = addMonths(THIS_MONTH, 1);
const LABEL = formatCompetence(MONTH);
const EVE = lastDayOf(THIS_MONTH);

type Link = {
  cents: number;
  startsOn?: string;
  dueDay?: number;
  discount?: { kind: "percent" | "fixed" | "scholarship"; value?: number };
  endsOn?: string;
  voided?: boolean;
};

type Answer<T> = { data: T; error: { message: string } | null };
/** A resposta da API sem erro; com erro, o teste para nele. */
function done({ error }: Answer<unknown>) {
  expect(error, error?.message).toBeNull();
}
/** O dado da resposta da API. */
function ok<T>(answer: Answer<T>): NonNullable<T> {
  done(answer);
  return answer.data!;
}

/** Academia nova, com um atalho para cadastrar aluno com situação e plano, tudo pela API, como o dono. */
async function financeAcademy(id: string) {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  return { ...academy, owner, add: studentsOf(owner, academy.academyId) };
}

function studentsOf(owner: Client, academyId: string) {
  const plans = new Map<number, string>();
  const planOf = async (cents: number) => {
    if (!plans.has(cents)) {
      const saved = await owner.rpc("save_membership_plan", {
        p_academy_id: academyId,
        p_plan_id: none,
        p_name: `Plano de ${formatBRL(cents)}`,
        p_amount_cents: cents,
        p_description: none,
      });
      plans.set(cents, ok(saved));
    }
    return plans.get(cents)!;
  };
  return async (name: string, link?: Link, status: StudentStatus = "active"): Promise<string> => {
    const { id } = await createStudent(owner, name, { academyId, track: false });
    if (link) {
      const subscription = ok(
        await owner.rpc("subscribe_student", {
          p_student_id: id,
          p_plan_id: await planOf(link.cents),
          p_starts_on: link.startsOn ?? TODAY,
          p_discount_kind: link.discount?.kind ?? "none",
          p_discount_value: link.discount?.value ?? noNumber,
          p_due_day: link.dueDay ?? noNumber,
          p_notes: none,
        }),
      );
      if (link.endsOn)
        done(
          await owner.rpc("end_subscription", {
            p_subscription_id: subscription,
            p_ends_on: link.endsOn,
          }),
        );
      if (link.voided)
        done(
          await owner.rpc("void_subscription", {
            p_subscription_id: subscription,
            p_reason: "Ligação errada (teste)",
          }),
        );
    }
    if (status !== "active")
      done(
        await owner.rpc("change_student_status", {
          p_student_id: id,
          p_to: status,
          p_reason: none,
        }),
      );
    return id;
  };
}

const financeUrl = (slug: string, competence = MONTH) =>
  `/app/${slug}/finance?month=${monthParam(competence)}`;
const studentUrl = (slug: string, id: string) => `/app/${slug}/students/${id}`;

/** O cartão "Gerar mensalidades de {mês}" e o que ele mostra. */
function generateCard(page: Page, label = LABEL) {
  const region = page.getByRole("region", { name: `Gerar mensalidades de ${label}` });
  const group = (title: string) => region.getByRole("group", { name: new RegExp(`^${title} \\(`) });
  return {
    region,
    total: definition(region, "Total"),
    dueDates: definition(region, "Vencimentos?"),
    left: group("Inativos e cancelados que serão cobrados"),
    onLeave: group("Afastados que serão cobrados"),
    withoutPlan: group("Ativos sem plano"),
    trigger: region.getByRole("button", { name: `Gerar mensalidades de ${label}` }),
  };
}

/** Até 4 vencimentos, escritos como a tela escreve: "10/01" ou "2 em 05/01 e 1 em 10/01". */
function dueText(dueOn: string[]): string {
  const counts = new Map<string, number>();
  for (const day of dueOn.toSorted()) counts.set(day, (counts.get(day) ?? 0) + 1);
  const days = [...counts].map(([day, n]) => [formatDateBR(day).slice(0, 5), n] as const);
  if (days.length === 1) return days[0]![0];
  return new Intl.ListFormat("pt-BR").format(days.map(([day, n]) => `${n} em ${day}`));
}

/** Gera as mensalidades do mês pela API, como o dono. */
const generate = async (owner: Client, academyId: string, competence: string) =>
  done(await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence: competence }));

/** As mensalidades do mês no banco. */
async function invoicesOf(owner: Client, academyId: string, competence = MONTH) {
  return ok(
    await owner
      .from("invoices")
      .select("id, student_id, amount_cents, due_on, status")
      .eq("academy_id", academyId)
      .eq("competence", competence),
  );
}

test("o total e os vencimentos da tela são os que o banco grava, e quem passa em branco tem nome e link", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Conferência ${id}`;
  // 15% de R$ 149,90 dá 22,485: o banco arredonda para 22,49.
  await add(name("Ana"), {
    cents: 14990,
    dueDay: 5,
    discount: { kind: "percent", value: 15 },
  });
  await add(name("Bia"), { cents: 14990, dueDay: 5, discount: { kind: "fixed", value: 2550 } });
  await add(name("Caio"), { cents: 12050, discount: { kind: "scholarship" } });
  const joao = await add(name("João"), { cents: 12050, dueDay: 10 }, "on_leave");
  // Sem plano no mês: nunca ligou, a ligação foi anulada, ou o plano termina antes.
  const eva = await add(name("Eva"));
  await add(name("Iara"), { cents: 14990, voided: true });
  await add(name("Zeca"), { cents: 14990, endsOn: EVE });
  // Têm plano, ou não são ativos: não entram na lista.
  await add(name("Fábio"), { cents: 14990, startsOn: addMonths(MONTH, 1) });
  await add(name("Gil"), undefined, "experimental");
  await add(name("Hugo"), undefined, "on_leave");
  await add(name("Ivo"), undefined, "inactive");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(financeUrl(academy.slug));
  const { region, total, dueDates, onLeave, withoutPlan, trigger } = generateCard(page);
  await expect(region.getByText("3 mensalidades serão geradas.")).toBeVisible();
  const cents = 14990 - 2249 + (14990 - 2550) + 12050;
  await expect(total).toHaveText(formatBRL(cents));
  const [year, month] = MONTH.split("-");
  await expect(dueDates).toHaveText(
    dueText([`${year}-${month}-05`, `${year}-${month}-05`, `${year}-${month}-10`]),
  );

  await expect(onLeave.getByRole("link")).toHaveText([name("João")]);
  await expect(onLeave).toContainText(
    `encerre o plano na ficha, com o último dia até ${formatDateBR(EVE)}.`,
  );
  await expect(onLeave.getByRole("link")).toHaveAttribute(
    "href",
    `${studentUrl(academy.slug, joao)}#mensalidades`,
  );
  await expect(withoutPlan.getByRole("link")).toHaveText([name("Eva"), name("Iara"), name("Zeca")]);
  if (isMobile) {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      await expectNoHorizontalScroll(page);
      for (const link of await region.getByRole("link").all()) await expectTapTarget(link);
    }
  }

  // Confirma sabendo quantas e quanto, e o banco grava exatamente isso.
  await waitForHydration(trigger);
  await trigger.click();
  const question = `Confirma a geração de 3 mensalidades de ${LABEL}, no total de ${formatBRL(cents)}?`;
  await expect(region.getByText(question)).toBeVisible();
  // O foco já está em confirmar: quem usa leitor de tela ouve a pergunta junto.
  const confirm = region.getByRole("button", { name: "Confirmar geração" });
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAccessibleDescription(question);
  const shownDueDates = await dueDates.textContent();
  await confirm.click();
  await expect(region.getByRole("status")).toHaveText(`3 mensalidades geradas para ${LABEL}.`);
  const invoices = await invoicesOf(owner, academy.academyId);
  expect(invoices.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(cents);
  expect(dueText(invoices.map((i) => i.due_on))).toBe(shownDueDates);

  // Quem está sem plano continua à vista: no resultado e, depois, na forma curta do cartão.
  await expect(withoutPlan.getByRole("link")).toHaveCount(3);
  await expect(onLeave).toHaveCount(0);
  await page.reload();
  await expect(region.getByText(`Nada a gerar em ${LABEL} agora.`)).toBeVisible();
  await expect(region.getByRole("button")).toHaveCount(0);
  await expect(withoutPlan.getByRole("link")).toHaveCount(3);

  // A Eva treina de graça: com um plano e a bolsa, ela sai da lista e não é cobrada.
  await withoutPlan.getByRole("link", { name: name("Eva") }).click();
  await expect(page).toHaveURL(new RegExp(`/students/${eva}#mensalidades$`));
  const section = card(page, "Mensalidades");
  const link = section.getByRole("button", { name: "Ligar a um plano" });
  await waitForHydration(link);
  await link.click();
  const form = section.getByRole("form", { name: "Ligar a um plano" });
  await form.getByLabel("Plano", { exact: true }).selectOption({ index: 1 });
  await form.getByLabel("Desconto", { exact: true }).selectOption({ label: "Bolsa" });
  await form.getByRole("button", { name: "Ligar ao plano" }).click();
  await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
  await page.goto(financeUrl(academy.slug));
  await expect(withoutPlan.getByRole("link")).toHaveText([name("Iara"), name("Zeca")]);
  expect(await invoicesOf(owner, academy.academyId)).toHaveLength(3);

  // No mês de hoje o plano do Zeca ainda vale: ele é cobrado, e não está sem plano. Aqui o vencimento
  // que já passou vira hoje + 7: a tela e o banco fazem a mesma conta, seja qual for o dia do teste.
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  const now = generateCard(page, formatCompetence(THIS_MONTH));
  await expect(now.withoutPlan.getByRole("link")).toHaveText([name("Iara")]);
  await expect(now.total).toHaveText(formatBRL(cents + 14990));
  const shownNow = await now.dueDates.textContent();
  await waitForHydration(now.trigger);
  await now.trigger.click();
  await now.region.getByRole("button", { name: "Confirmar geração" }).click();
  await expect(now.region.getByRole("status")).toContainText("4 mensalidades geradas");
  const current = await invoicesOf(owner, academy.academyId, THIS_MONTH);
  expect(current.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(cents + 14990);
  expect(dueText(current.map((i) => i.due_on))).toBe(shownNow);
  expect(current.map((i) => i.due_on).filter((day) => day <= TODAY)).toEqual([]);
});

test("quem tranca: o status avisa, a ficha avisa, e a saída que elas mostram tira o aluno da conta", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Trancou ${id}`;
  // O João já paga. O Rui veio na planilha, e o plano dele só começa no mês que vem.
  const joao = await add(name("João"), { cents: 15000, startsOn: THIS_MONTH });
  await generate(owner, academy.academyId, THIS_MONTH);
  const rui = await add(name("Rui"), { cents: 12000, startsOn: MONTH });
  const free = await add(name("Bolsista"), { cents: 12000, discount: { kind: "scholarship" } });
  const section = card(page, "Mensalidades");
  const status = card(page, "Status");
  const PLAN_GOES_ON = "O plano continua: as mensalidades seguem saindo.";
  const LEAVE_WARNING =
    "Aluno afastado com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
  await loginAs(page, academy.ownerEmail, PASSWORD);

  const goOnLeave = async (studentId: string, notice: string | null) => {
    await page.goto(studentUrl(academy.slug, studentId));
    const select = status.getByLabel("Novo status");
    await waitForHydration(select);
    await expect(status.getByText("as mensalidades seguem saindo")).toHaveCount(0);
    await select.selectOption({ label: "Afastado" });
    if (notice) await expect(status.getByText(notice)).toBeVisible();
    else await expect(status.getByText("as mensalidades seguem saindo")).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // Outra escolha não tem o que avisar.
    await select.selectOption({ label: "Inativo" });
    await expect(status.getByText("as mensalidades seguem saindo")).toHaveCount(0);
    await select.selectOption({ label: "Afastado" });
    // Sem resposta do servidor, o campo volta com a escolha, e o aviso continua junto dela.
    const path = `**${studentUrl(academy.slug, studentId)}`;
    await page.route(path, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await status.getByRole("button", { name: "Mudar status" }).click();
    await expect(status.getByRole("alert")).toBeVisible();
    await page.unroute(path);
    await expect(select).toHaveValue("on_leave");
    if (notice) await expect(status.getByText(notice)).toBeVisible();
    await status.getByRole("button", { name: "Mudar status" }).click();
    await expect(status.getByText("Status atualizado.")).toBeVisible();
    await expect(status.getByText("as mensalidades seguem saindo")).toHaveCount(0);
  };
  await goOnLeave(
    joao,
    `${PLAN_GOES_ON} Se ele não vai pagar, encerre o plano em Mensalidades, na ficha.`,
  );
  await expect(
    section.getByText(`${LEAVE_WARNING} Se ele não vai pagar, encerre o plano abaixo.`),
  ).toBeVisible();
  await goOnLeave(
    rui,
    `${PLAN_GOES_ON} Se ele não vai pagar, use “Anular ligação” em Mensalidades, na ficha.`,
  );
  await expect(
    section.getByText(`${LEAVE_WARNING} Se ele não vai pagar, use “Anular ligação” abaixo.`),
  ).toBeVisible();
  // Bolsista afastado: não há o que cobrar, e nada a avisar.
  await goOnLeave(free, null);
  await expect(section.getByText("com plano aberto")).toHaveCount(0);

  // Os dois são cobrados, e o cartão diz como parar em cada caso.
  await page.goto(financeUrl(academy.slug));
  const { region, onLeave } = generateCard(page);
  await expect(region.getByText("2 mensalidades serão geradas.")).toBeVisible();
  await expect(onLeave.getByRole("link")).toHaveText([name("João"), name("Rui")]);
  await expect(onLeave).toContainText(
    `Se o plano começa em ${LABEL} ou depois, use “Anular ligação”.`,
  );

  // João: encerrar com o último dia que a tela disse.
  const lastDay = /último dia até (\d{2})\/(\d{2})\/(\d{4})\./.exec(
    (await onLeave.textContent()) ?? "",
  )!;
  await onLeave.getByRole("link", { name: name("João") }).click();
  const end = section.getByRole("button", { name: "Encerrar plano" });
  await waitForHydration(end);
  await end.click();
  const endForm = section.getByRole("form", { name: "Encerrar plano" });
  await endForm.getByLabel("Último dia do plano").fill(`${lastDay[3]}-${lastDay[2]}-${lastDay[1]}`);
  await endForm.getByRole("button", { name: "Confirmar encerramento" }).click();
  await expect(section.getByRole("status")).toHaveText("Plano do aluno encerrado.");
  await page.goto(financeUrl(academy.slug));
  await expect(region.getByText("1 mensalidade será gerada.")).toBeVisible();
  await expect(onLeave.getByRole("link")).toHaveText([name("Rui")]);

  // Rui: anular a ligação que ainda não começou. Só com ele na lista, encerrar nem é mencionado.
  await expect(onLeave).toContainText(
    "use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta.",
  );
  await expect(onLeave).not.toContainText("encerre o plano");
  await onLeave.getByRole("link", { name: name("Rui") }).click();
  const undo = section.getByRole("button", { name: /^Anular ligação/ });
  await waitForHydration(undo);
  await undo.click();
  const undoForm = section.getByRole("form", { name: /^Anular ligação/ });
  await undoForm.getByLabel("Motivo da anulação").fill("Trancou antes de começar");
  await undoForm.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(section.getByRole("status")).toHaveText("Ligação anulada.");
  await page.goto(financeUrl(academy.slug));
  await expect(region.getByText(`Nada a gerar em ${LABEL} agora.`)).toBeVisible();
  await expect(onLeave).toHaveCount(0);
  // Afastado sem plano não é "ativo sem plano".
  await expect(region.getByRole("link")).toHaveCount(0);
});

test("cada caso de quem tranca: o status, a ficha e o cartão dizem a mesma saída, ela está na tela e funciona", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Saída ${id}`;
  const lastMonthEnd = lastDayOf(LAST_MONTH);
  const endOfPlan = `${MONTH.slice(0, 8)}15`;
  // Davi: o plano só começa no mês que vem, que já foi gerado. Lia: plano com fim marcado para o mês que vem.
  const davi = await add(name("Davi"), { cents: 15000, startsOn: MONTH });
  await generate(owner, academy.academyId, MONTH);
  const lia = await add(name("Lia"), { cents: 15000, startsOn: LAST_MONTH, endsOn: endOfPlan });
  await generate(owner, academy.academyId, THIS_MONTH);
  // Nina: o plano começou no dia 1º, e ninguém gerou o mês dela. Zeca: encerrado hoje, antes de gerar o mês.
  const nina = await add(name("Nina"), { cents: 15000, startsOn: THIS_MONTH });
  const zeca = await add(
    name("Zeca"),
    { cents: 15000, startsOn: LAST_MONTH, endsOn: TODAY },
    "inactive",
  );
  const section = card(page, "Mensalidades");
  const status = card(page, "Status");
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Mudar status e a ficha.
  const OPEN =
    "com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
  const GOES_ON = "O plano continua: as mensalidades seguem saindo.";
  const cancelFirst = `cancele a mensalidade de ${LABEL}, em Financeiro, e depois`;
  const until = (label: string, day: string) =>
    `O mês do último dia é cobrado inteiro: para não cobrar ${label}, escolha um dia até ${formatDateBR(day)}.`;
  for (const [studentId, before, after] of [
    [
      davi,
      `${GOES_ON} Se ele não vai pagar, ${cancelFirst} use “Anular ligação” em Mensalidades, na ficha.`,
      `Aluno afastado ${OPEN} Se ele não vai pagar, ${cancelFirst} use “Anular ligação” abaixo.`,
    ],
    [
      nina,
      `${GOES_ON} Se ele não vai pagar, use “Anular ligação” em Mensalidades, na ficha.`,
      `Aluno afastado ${OPEN} Se ele não vai pagar, use “Anular ligação” abaixo.`,
    ],
    [
      lia,
      `O último dia do plano é ${formatDateBR(endOfPlan)}, e as mensalidades seguem saindo até ${LABEL}. Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, na ficha. ${until(LABEL, EVE)}`,
      `Aluno afastado com plano até ${formatDateBR(endOfPlan)}. As mensalidades continuam sendo geradas até ${LABEL}. Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores. ${until(LABEL, EVE)}`,
    ],
  ] as const) {
    await page.goto(studentUrl(academy.slug, studentId));
    const select = status.getByLabel("Novo status");
    await waitForHydration(select);
    await select.selectOption({ label: "Afastado" });
    await expect(status.getByText(before)).toBeVisible();
    await status.getByRole("button", { name: "Mudar status" }).click();
    await expect(section.getByText(after)).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
  await page.goto(studentUrl(academy.slug, zeca));
  await expect(
    section.getByText(
      `Aluno inativo com plano até ${formatDateBR(TODAY)}. As mensalidades continuam sendo geradas até ${THIS_LABEL}. Se ele não vai mais pagar, use “Corrigir último dia” em Planos anteriores. ${until(THIS_LABEL, lastMonthEnd)}`,
    ),
  ).toBeVisible();

  // Os cartões dos dois meses.
  const now = generateCard(page, THIS_LABEL);
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await expect(now.onLeave.getByRole("link")).toHaveText([name("Nina")]);
  await expect(now.onLeave).toContainText("use “Anular ligação” na ficha: encerrar o plano não");
  await expect(now.left.getByRole("link")).toHaveText([name("Zeca")]);
  await expect(now.left).toContainText(
    `O aluno saiu, mas o plano ainda vale em ${THIS_LABEL}: o mês do último dia é cobrado inteiro. Se ele não vai mais pagar, use “Corrigir último dia” na ficha, em Planos anteriores, com um dia até ${formatDateBR(lastMonthEnd)}.`,
  );
  await expectNoHorizontalScroll(page);
  const next = generateCard(page);
  await page.goto(financeUrl(academy.slug));
  await expect(next.onLeave.getByRole("link")).toHaveText([name("Lia"), name("Nina")]);
  await expect(next.onLeave).toContainText(
    `encerre o plano na ficha, com o último dia até ${formatDateBR(EVE)}. Se o plano já tem último dia, use “Corrigir último dia” na ficha, em Planos anteriores, com um dia até ${formatDateBR(EVE)}.`,
  );

  // Cada um segue o que leu. Do Davi, primeiro a mensalidade: sem isso o botão nem está na ficha.
  const undoButton = section.getByRole("button", { name: /^Anular ligação/ });
  const undoLink = async (studentId: string) => {
    await page.goto(studentUrl(academy.slug, studentId));
    await waitForHydration(undoButton);
    await undoButton.click();
    const form = section.getByRole("form", { name: /^Anular ligação/ });
    await form.getByLabel("Motivo da anulação").fill("Trancou (teste)");
    await form.getByRole("button", { name: "Confirmar anulação" }).click();
    await expect(section.getByText("Ligação anulada.")).toBeVisible();
  };
  const correctLastDay = async (studentId: string, day: string) => {
    await page.goto(studentUrl(academy.slug, studentId));
    await section.getByText("Planos anteriores (1)").click();
    const fix = section.getByRole("button", { name: /^Corrigir último dia/ });
    await waitForHydration(fix);
    await fix.click();
    const form = section.getByRole("form", { name: /^Corrigir último dia/ });
    await form.getByLabel("Último dia do plano").fill(day);
    await form.getByRole("button", { name: "Salvar último dia" }).click();
    await expect(section.getByText(`Último dia corrigido: ${formatDateBR(day)}.`)).toBeVisible();
    await expect(section.getByText("com plano até")).toHaveCount(0);
  };
  await page.goto(studentUrl(academy.slug, davi));
  await expect(undoButton).toHaveCount(0);
  await section.getByRole("link", { name: `Abrir ${LABEL}` }).click();
  const cancel = invoiceRow(page, name("Davi")).getByRole("button", {
    name: /^Cancelar mensalidade/,
  });
  await waitForHydration(cancel);
  await cancel.click();
  const dialog = page.getByRole("dialog", { name: "Cancelar mensalidade" });
  await dialog.getByLabel("Motivo").fill("Trancou (teste)");
  await dialog.getByRole("button", { name: "Cancelar mensalidade" }).click();
  await expect(invoiceRow(page, name("Davi"))).toContainText("Cancelada");
  await undoLink(davi);
  await undoLink(nina);
  await correctLastDay(lia, EVE);
  await correctLastDay(zeca, lastMonthEnd);
  for (const [competence, { region }] of [
    [THIS_MONTH, now],
    [MONTH, next],
  ] as const) {
    await page.goto(financeUrl(academy.slug, competence));
    await expect(region.getByText(/^Nada a gerar em /)).toBeVisible();
    await expect(region.getByRole("link")).toHaveCount(0);
    await expect(region.getByRole("button")).toHaveCount(0);
  }
});

test("celular lento: a escolha feita antes de a página terminar de carregar também avisa", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const { add, ...academy } = await financeAcademy(id);
  const joao = await add(`João Lento ${id}`, { cents: 15000 });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  // O HTML chega, e o JavaScript só depois do toque.
  let release = () => {};
  const scripts = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto(studentUrl(academy.slug, joao), { waitUntil: "commit" });
  const status = card(page, "Status");
  const select = status.getByLabel("Novo status");
  await select.selectOption({ label: "Afastado" });
  await expect(status.getByText("as mensalidades seguem saindo")).toHaveCount(0);
  release();
  await waitForHydration(select);
  await expect(select).toHaveValue("on_leave");
  await expect(status.getByText("as mensalidades seguem saindo")).toBeVisible();
});

test("mais de dez nomes: os outros abrem no toque, e o cartão cabe em 320 px", async ({ page }) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, ...academy } = await financeAcademy(id);
  const long = `Maria Eduarda de Albuquerque Vasconcelos ${id}`;
  await add(long, { cents: 15000 }, "on_leave");
  await add(`Otávio Saiu ${id}`, { cents: 15000 }, "inactive");
  const people = Array.from({ length: 12 }, (_, i) =>
    i === 11
      ? `Nome${"semespaco".repeat(6)} ${id}`
      : `Aluno ${String(i + 1).padStart(2, "0")} da Silva Sauro ${id}`,
  );
  for (const person of people) await add(person);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(financeUrl(academy.slug));
    const { region, left, onLeave, withoutPlan } = generateCard(page);
    await expect(left.getByRole("link")).toHaveText([`Otávio Saiu ${id}`]);
    await expect(onLeave.getByRole("link")).toHaveText([long]);
    await expect(withoutPlan).toContainText("Ativos sem plano (12)");
    const visible = withoutPlan.getByRole("link").filter({ visible: true });
    await expect(visible).toHaveCount(10);
    const more = withoutPlan.getByText("Mais 2 alunos", { exact: true });
    await expectTapTarget(more);
    await more.click();
    await expect(visible).toHaveText(people);
    await expectNoHorizontalScroll(page);
    for (const link of await region.getByRole("link").all()) await expectTapTarget(link);
  }
});

test.describe("as regras", () => {
  test.skip(({ isMobile }) => isMobile, "Regra do servidor: basta no computador.");

  test("cada papel: financeiro confere, administrador e professor não recebem os nomes", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, owner, ...academy } = await financeAcademy(id);
    const joao = await add(`João Papel ${id}`, { cents: 15000 });
    await generate(owner, academy.academyId, THIS_MONTH);
    const eva = await add(`Eva Papel ${id}`);
    const invite = async (role: "instructor" | "financial") => {
      const email = `${role}-conferencia-${id}@beltflow.test`;
      const token = ok(
        await owner.rpc("create_invitation", {
          p_academy_id: academy.academyId,
          p_email: email,
          p_role: role,
        }),
      );
      await confirmedAccount(email, `Pessoa ${role} ${id}`);
      const member = await supabaseAs(email, PASSWORD);
      done(await member.rpc("accept_invitation", { p_token: token }));
      return email;
    };
    const financial = await invite("financial");
    const instructor = await invite("instructor");
    const chooseOnLeave = async (studentId: string) => {
      await page.goto(studentUrl(academy.slug, studentId));
      const select = card(page, "Status").getByLabel("Novo status");
      await waitForHydration(select);
      await select.selectOption({ label: "Afastado" });
    };

    await loginAs(page, financial, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    await expect(generateCard(page).withoutPlan.getByRole("link")).toHaveText([`Eva Papel ${id}`]);

    // O administrador só consulta o Financeiro: a conferência é de quem gera, e quem encerra é outro.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    expect(await page.content()).not.toContain(`Eva Papel ${id}`);
    await chooseOnLeave(joao);
    await expect(
      page.getByText(
        "O plano continua: as mensalidades seguem saindo. Se ele não vai pagar, peça ao dono ou ao financeiro para encerrar o plano.",
      ),
    ).toBeVisible();

    // O professor lê o mesmo texto para quem tem e para quem não tem plano: ele não vê dinheiro.
    await loginAs(page, instructor, PASSWORD);
    for (const studentId of [joao, eva]) {
      await chooseOnLeave(studentId);
      await expect(
        page.getByText(
          "Se ele tem plano, as mensalidades seguem saindo. Avise o dono ou o financeiro.",
        ),
      ).toBeVisible();
      expect(await page.content()).not.toMatch(/R\$|O plano continua|Plano de/);
    }
  });

  test("Gerar de novo: o total da confirmação é a soma do que sai ali", async ({ page }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, owner, ...academy } = await financeAcademy(id);
    const ana = await add(`Ana Denovo ${id}`, {
      cents: 9990,
      discount: { kind: "percent", value: 33 },
    });
    await generate(owner, academy.academyId, MONTH);
    const [first] = await invoicesOf(owner, academy.academyId);
    done(
      await owner.rpc("cancel_invoice", {
        p_invoice_id: first!.id,
        p_reason: "Trancou (teste)",
      }),
    );
    done(
      await owner.rpc("change_student_status", {
        p_student_id: ana,
        p_to: "on_leave",
        p_reason: none,
      }),
    );
    await add(`Bia Denovo ${id}`, { cents: 12050 });

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    const { region, total } = generateCard(page);
    // Ela volta a ser cobrada se alguém gerar de novo: a lista diz que ela está afastada.
    await expect(region).toContainText(`cancelada: Ana Denovo ${id} (aluno afastado).`);
    // A cancelada fica fora do total do mês.
    await expect(total).toHaveText(formatBRL(12050));
    const again = region.getByRole("button", { name: "Gerar de novo para ele" });
    await waitForHydration(again);
    await again.click();
    // 33% de R$ 99,90 são R$ 32,97 (32,967 arredondado).
    const cents = 9990 - 3297 + 12050;
    await expect(region.getByText(`Total: ${formatBRL(cents)} em 2 mensalidades.`)).toBeVisible();
    await region.getByRole("button", { name: "Confirmar geração" }).click();
    await expect(region.getByRole("status")).toHaveText(`2 mensalidades geradas para ${LABEL}.`);
    const live = (await invoicesOf(owner, academy.academyId)).filter((i) => i.status === "open");
    expect(live.map((i) => i.student_id)).toContain(ana);
    expect(live.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(cents);
  });

  test("a conta muda com a pergunta aberta: nada é gerado, ela se refaz, e o banco grava o que ela diz", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, owner, ...academy } = await financeAcademy(id);
    await add(`Ana Conta ${id}`, { cents: 15000 });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    const { region, total, trigger } = generateCard(page);
    await waitForHydration(trigger);
    await trigger.click();
    await expect(
      region.getByText(/^Confirma a geração de 1 mensalidade .* R\$ 150,00\?$/),
    ).toBeVisible();
    // Em outro computador, o financeiro liga mais um aluno.
    await add(`Bia Conta ${id}`, { cents: 99000 });
    const confirm = region.getByRole("button", { name: "Confirmar geração" });
    await confirm.click();
    await expect(region.getByRole("alert")).toContainText("e nada foi gerado");
    expect(await invoicesOf(owner, academy.academyId)).toEqual([]);
    await expect(total).toHaveText(formatBRL(114000));
    await expect(
      region.getByText(/^Confirma a geração de 2 mensalidades .* R\$ 1\.140,00\?$/),
    ).toBeVisible();
    await confirm.click();
    await expect(region.getByRole("status")).toHaveText(`2 mensalidades geradas para ${LABEL}.`);
    const invoices = await invoicesOf(owner, academy.academyId);
    expect(invoices.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(114000);
  });

  test("duas academias do mesmo dono: cada tela só mostra os alunos dela", async ({ page }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, owner, ...academy } = await financeAcademy(id);
    const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const slug = `conferencia-e2e-${id}`;
    const other = ok(
      await platform.rpc("create_academy", {
        p_name: `Academia Vizinha Conferência ${id}`,
        p_slug: slug,
        p_owner_email: academy.ownerEmail,
      }),
    )[0]!;
    done(await owner.rpc("accept_invitation", { p_token: other.invitation_token }));
    const addThere = studentsOf(owner, other.academy_id);
    // O dono lê as duas pela RLS: quem separa é o filtro de cada leitura.
    await add(`João Aqui ${id}`, { cents: 15000 }, "on_leave");
    await add(`Eva Aqui ${id}`);
    await addThere(`João Vizinho ${id}`, { cents: 99900 }, "on_leave");
    await addThere(`Eva Vizinha ${id}`);

    await loginAs(page, academy.ownerEmail, PASSWORD);
    for (const [place, base, cents, leave, plan] of [
      ["aqui", academy.slug, 15000, `João Aqui ${id}`, `Eva Aqui ${id}`],
      ["na vizinha", slug, 99900, `João Vizinho ${id}`, `Eva Vizinha ${id}`],
    ] as const) {
      await page.goto(financeUrl(base));
      const { total, onLeave, withoutPlan } = generateCard(page);
      await expect(total, place).toHaveText(formatBRL(cents));
      await expect(onLeave.getByRole("link"), place).toHaveText([leave]);
      await expect(withoutPlan.getByRole("link"), place).toHaveText([plan]);
    }
  });

  test("academia suspensa: lê os nomes e o total, sem botão nem frase que mande usar um", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const id = uniqueSuffix();
    const { add, ...academy } = await financeAcademy(id);
    const joao = await add(`João Suspenso ${id}`, { cents: 15000, startsOn: MONTH }, "on_leave");
    const ana = await add(`Ana Suspensa ${id}`, { cents: 15000 });
    await add(`Eva Suspensa ${id}`);
    const commands =
      /encerre o plano|Anular ligação”|Ligue um plano|escolha o desconto|Use “Gerar mensalidades”/;
    await loginAs(page, academy.ownerEmail, PASSWORD);
    try {
      await suspendAcademy(academy.academyId);
      await page.goto(financeUrl(academy.slug));
      const { region, total, onLeave, withoutPlan, trigger } = generateCard(page);
      await expect(total).toHaveText(formatBRL(30000));
      await expect(onLeave.getByRole("link")).toHaveText([`João Suspenso ${id}`]);
      await expect(withoutPlan.getByRole("link")).toHaveText([`Eva Suspensa ${id}`]);
      await expect(page.getByRole("main")).not.toContainText(commands);
      await expect(trigger).toHaveCount(0);
      await expect(region.locator("[data-read-only-notice]")).toBeVisible();

      await page.goto(studentUrl(academy.slug, joao));
      const section = card(page, "Mensalidades");
      await expect(section.getByText("Aluno afastado com plano aberto.")).toBeVisible();
      await expect(section).not.toContainText("Se ele não vai pagar");

      await page.goto(studentUrl(academy.slug, ana));
      const select = card(page, "Status").getByLabel("Novo status");
      await waitForHydration(select);
      await select.selectOption({ label: "Afastado" });
      await expect(card(page, "Status").locator("[data-read-only-notice]")).toBeVisible();
      await expect(card(page, "Status")).not.toContainText("as mensalidades seguem saindo");
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});
