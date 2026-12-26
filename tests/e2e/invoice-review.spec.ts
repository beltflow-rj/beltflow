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
import { expect, type Locator, type Page, test } from "./fixtures";
import {
  addDaysIso,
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
// Quem segue ao pé da letra o que o cartão, a ficha e Mudar status dizem chega ao que eles prometem, e quem
// confere é o banco. Academia descartável por teste, com dados sintéticos. O mês é o que vem: nele o
// vencimento não depende do dia em que o teste roda. A tela de quem confere roda também no celular; as regras,
// só no computador.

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

const planName = (cents: number) => `Plano de ${formatBRL(cents)}`;

function studentsOf(owner: Client, academyId: string) {
  const plans = new Map<number, string>();
  const planOf = async (cents: number) => {
    if (!plans.has(cents)) {
      const saved = await owner.rpc("save_membership_plan", {
        p_academy_id: academyId,
        p_plan_id: none,
        p_name: planName(cents),
        p_amount_cents: cents,
        p_description: none,
      });
      plans.set(cents, ok(saved));
    }
    return plans.get(cents)!;
  };
  return async (
    name: string,
    /** Um plano ou, numa troca, o antigo e o novo. */
    links: Link | Link[] = [],
    status: StudentStatus = "active",
  ): Promise<string> => {
    const { id } = await createStudent(owner, name, { academyId, track: false });
    for (const link of [links].flat()) {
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
    toCancel: group("Falta cancelar a mensalidade"),
    withoutPlan: group("Ativos sem plano"),
    trial: group("Experimentais sem plano"),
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

/** Quem é cobrado de verdade: gera o mês outra vez e devolve de quem são as mensalidades que valem. */
async function chargedAfterGenerating(owner: Client, academyId: string, competence: string) {
  await generate(owner, academyId, competence);
  const invoices = await invoicesOf(owner, academyId, competence);
  return invoices
    .filter((i) => i.status !== "cancelled")
    .map((i) => i.student_id)
    .toSorted();
}

/** Gera o mês pelo cartão, como a pessoa. */
async function generateOnScreen(
  { region, trigger }: ReturnType<typeof generateCard>,
  result: string,
) {
  await waitForHydration(trigger);
  await trigger.click();
  await region.getByRole("button", { name: "Confirmar geração" }).click();
  await expect(region.getByRole("status")).toContainText(result);
}

/** Cancela pela API, como o dono, a mensalidade do mês de um aluno: valor errado, por exemplo. */
async function cancelFor(owner: Client, academyId: string, studentId: string, competence = MONTH) {
  const invoices = await invoicesOf(owner, academyId, competence);
  const invoice = invoices.find((i) => i.student_id === studentId && i.status === "open");
  done(await owner.rpc("cancel_invoice", { p_invoice_id: invoice!.id, p_reason: "Teste" }));
}

/**
 * "Gerar de novo", que é um botão só para todos os que tiveram a mensalidade do mês cancelada: aqui, só
 * `student`. Quem seguiu o aviso até o fim não está na lista, e não volta a ser cobrado.
 */
async function generateAgain({ region }: ReturnType<typeof generateCard>, student: string) {
  await expect(region).toContainText(
    `1 aluno teve a mensalidade deste mês cancelada: ${student}. A cancelada não volta sozinha`,
  );
  const again = region.getByRole("button", { name: "Gerar de novo para ele" });
  await waitForHydration(again);
  await again.click();
  await region.getByRole("button", { name: "Confirmar geração" }).click();
  await expect(region.getByRole("status")).toContainText("1 mensalidade gerada");
}

/** O dia que o texto manda usar ("com o último dia até 30/11/2026"), como o campo de data o recebe. */
function dayIn(text: string | null): string {
  const day = /dia até (\d{2}\/\d{2}\/\d{4})/.exec(text ?? "")?.[1];
  expect(day, `"${text}" diz o dia`).toBeDefined();
  return day!.split("/").reverse().join("-");
}

const GOES_ON = "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
const startsOn = (day: string) =>
  `O plano começa em ${formatDateBR(day)}, e as mensalidades saem dali em diante.`;

/** A ficha do aluno: o que ela diz, e os botões que os avisos citam, usados como a pessoa usa. */
function studentPage(page: Page, slug: string) {
  const section = card(page, "Mensalidades");
  const status = card(page, "Status");
  const select = status.getByLabel("Novo status");
  const press = async (button: Locator) => {
    await waitForHydration(button);
    await button.click();
  };
  const openEnd = () => press(section.getByRole("button", { name: "Encerrar plano" }));
  const endForm = section.getByRole("form", { name: "Encerrar plano" });
  const undoButton = section.getByRole("button", { name: /^Anular ligação/ });
  return {
    section,
    status,
    select,
    endForm,
    undoButton,
    /** O aviso no alto da seção Mensalidades. */
    warning: section.getByRole("status").filter({ hasText: /^Aluno / }),
    /** O que Mudar status diz da situação escolhida. */
    notice: status.locator('[aria-live="polite"]'),
    open: (id: string) => page.goto(studentUrl(slug, id)),
    async choose(label: string) {
      await waitForHydration(select);
      await select.selectOption({ label });
    },
    async save() {
      await status.getByRole("button", { name: "Mudar status" }).click();
      await expect(status.getByText("Status atualizado.")).toBeVisible();
    },
    openEnd,
    async end(day: string) {
      await openEnd();
      await endForm.getByLabel("Último dia do plano").fill(day);
      await endForm.getByRole("button", { name: "Confirmar encerramento" }).click();
      await expect(section.getByText("Plano do aluno encerrado.")).toBeVisible();
    },
    /** "Anular ligação". Devolve o que a pessoa leu antes de confirmar. */
    async undo(): Promise<string> {
      await press(undoButton);
      const form = section.getByRole("form", { name: /^Anular ligação/ });
      const text = await form.innerText();
      await form.getByLabel("Motivo da anulação").fill("Trancou (teste)");
      await form.getByRole("button", { name: "Confirmar anulação" }).click();
      await expect(section.getByText("Ligação anulada.")).toBeVisible();
      return text;
    },
    async correctLastDay(day: string) {
      await section.getByText(/^Planos anteriores \(/).click();
      await press(section.getByRole("button", { name: /^Corrigir último dia/ }));
      const form = section.getByRole("form", { name: /^Corrigir último dia/ });
      await form.getByLabel("Último dia do plano").fill(day);
      await form.getByRole("button", { name: "Salvar último dia" }).click();
      await expect(section.getByText(`Último dia corrigido: ${formatDateBR(day)}.`)).toBeVisible();
    },
    /** Segue o link do aviso até a mensalidade do mês e cancela a do aluno. */
    async cancelInvoice(link: Locator, student: string) {
      await link.click();
      const cancel = invoiceRow(page, student).getByRole("button", {
        name: /^Cancelar mensalidade/,
      });
      await press(cancel);
      const dialog = page.getByRole("dialog", { name: "Cancelar mensalidade" });
      await dialog.getByLabel("Motivo").fill("Trancou (teste)");
      await dialog.getByRole("button", { name: "Cancelar mensalidade" }).click();
      await expect(invoiceRow(page, student)).toContainText("Cancelada");
    },
  };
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
  await add(name("Gil"), [], "experimental");
  await add(name("Hugo"), [], "on_leave");
  await add(name("Ivo"), [], "inactive");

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
  const student = studentPage(page, academy.slug);
  const { notice, warning } = student;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  const goOnLeave = async (studentId: string, text: string | null) => {
    const says = (expected: string | null) =>
      expected ? expect(notice).toHaveText(expected) : expect(notice).toBeEmpty();
    await student.open(studentId);
    await says(null);
    await student.choose("Afastado");
    await says(text);
    await expectNoHorizontalScroll(page);
    // Inativo e Cancelado também não encerram o plano. Quem volta a treinar não tem o que avisar.
    for (const label of ["Inativo", "Cancelado"]) {
      await student.select.selectOption({ label });
      await says(text && text.replace("não vai pagar", "não vai mais pagar"));
    }
    await student.select.selectOption({ label: "Experimental" });
    await says(null);
    await student.select.selectOption({ label: "Afastado" });
    // Sem resposta do servidor, o campo volta com a escolha, e o aviso continua junto dela.
    const path = `**${studentUrl(academy.slug, studentId)}`;
    await page.route(path, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await student.status.getByRole("button", { name: "Mudar status" }).click();
    await expect(student.status.getByRole("alert")).toBeVisible();
    await page.unroute(path);
    await expect(student.select).toHaveValue("on_leave");
    await says(text);
    await student.save();
    await says(null);
  };
  await goOnLeave(joao, `${GOES_ON} Se ele não vai pagar, encerre o plano em Mensalidades.`);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} A mensalidade de ${THIS_LABEL} está em aberto: se ele não vai pagar nem essa, cancele-a antes. Se ele não vai pagar, encerre o plano abaixo.`,
  );
  const nothing = "e nenhuma mensalidade nova sai.";
  await goOnLeave(
    rui,
    `${startsOn(MONTH)} Se ele não vai pagar, use “Anular ligação” em Mensalidades, ${nothing}`,
  );
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${startsOn(MONTH)} Se ele não vai pagar, use “Anular ligação” abaixo, ${nothing}`,
  );
  // Bolsista afastado: não há o que cobrar, e nada a avisar.
  await goOnLeave(free, null);
  await expect(warning).toHaveCount(0);

  // Os dois são cobrados, e o cartão diz como parar em cada caso.
  await page.goto(financeUrl(academy.slug));
  const { region, onLeave } = generateCard(page);
  await expect(region.getByText("2 mensalidades serão geradas.")).toBeVisible();
  await expect(onLeave.getByRole("link")).toHaveText([name("João"), name("Rui")]);
  await expect(onLeave).toContainText(
    `Se o plano começa em ${LABEL} ou depois, use “Anular ligação”.`,
  );

  // João: encerrar com o último dia que a tela disse.
  const lastDay = dayIn(await onLeave.textContent());
  await onLeave.getByRole("link", { name: name("João") }).click();
  await student.end(lastDay);
  await page.goto(financeUrl(academy.slug));
  await expect(region.getByText("1 mensalidade será gerada.")).toBeVisible();
  await expect(onLeave.getByRole("link")).toHaveText([name("Rui")]);

  // Rui: anular a ligação que ainda não começou. Só com ele na lista, encerrar nem é mencionado.
  await expect(onLeave).toContainText(
    "use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta.",
  );
  await expect(onLeave).not.toContainText("encerre o plano");
  await onLeave.getByRole("link", { name: name("Rui") }).click();
  // Quem tenta encerrar encontra a primeira data que vale, e o nome do botão certo.
  await student.openEnd();
  await expect(student.endForm.getByLabel("Último dia do plano")).toHaveValue(MONTH);
  await expect(student.endForm).toContainText(
    `começa em ${formatDateBR(MONTH)}. O último dia conta. Se ele não vai começar, use “Anular ligação”.`,
  );
  await student.endForm.getByRole("button", { name: "Cancelar" }).click();
  // Antes de confirmar, ninguém manda ligar de novo quem vai deixar de pagar.
  const read = await student.undo();
  expect(read).toContain(
    "O aluno fica sem plano e não recebe mensalidade. Se ele voltar, dá para ligar um plano quando o status for Ativo.",
  );
  expect(read).not.toContain("de novo");
  await page.goto(financeUrl(academy.slug));
  await expect(region.getByText(`Nada a gerar em ${LABEL} agora.`)).toBeVisible();
  await expect(onLeave).toHaveCount(0);
  // Afastado sem plano não é "ativo sem plano".
  await expect(region.getByRole("link")).toHaveCount(0);
  // No banco, o mesmo: gerando o mês, ninguém é cobrado.
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([]);
});

test("entrou neste mês e trancou antes de a mensalidade sair: não paga nem este mês, ou paga só ele", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Entrou ${id}`;
  // A mensalidade do mês que vem da Nara saiu antes da deste mês. Os outros ainda não têm nenhuma.
  const nara = await add(name("Nara"), { cents: 17990 }, "on_leave");
  await generate(owner, academy.academyId, MONTH);
  const nina = await add(name("Nina"), { cents: 17990 }, "on_leave");
  const otto = await add(name("Otto"), { cents: 17990 }, "on_leave");
  const pia = await add(name("Pia"), { cents: 17990 }, "on_leave");
  const student = studentPage(page, academy.slug);
  const { warning } = student;
  const now = generateCard(page, THIS_LABEL);
  const next = generateCard(page);
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // O cartão deste mês tira este e os seguintes; o do mês que vem deixa este na conta.
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await expect(now.onLeave.getByRole("link")).toHaveText(["Nara", "Nina", "Otto", "Pia"].map(name));
  await expect(now.onLeave).toContainText(
    "use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta. Se a ficha disser outra coisa, siga a ficha.",
  );
  await expectNoHorizontalScroll(page);
  await page.goto(financeUrl(academy.slug));
  await expect(next.onLeave.getByRole("link")).toHaveText(["Nina", "Otto", "Pia"].map(name));
  const cardText = await next.onLeave.textContent();
  expect(cardText).toContain(
    `encerre o plano na ficha, com o último dia até ${formatDateBR(EVE)}.`,
  );

  // A ficha tem as duas saídas, com o mês.
  const none = `não vai pagar nem ${THIS_LABEL}, use “Anular ligação” abaixo.`;
  const only = `Se vai pagar só ${THIS_LABEL}, encerre o plano abaixo, com o último dia até ${formatDateBR(EVE)}.`;
  await student.open(nina);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele ${none} ${only}`,
  );
  await expectNoHorizontalScroll(page);
  await student.undo();
  // Otto segue a ficha, e Pia, o cartão do mês que vem: a mesma data, o mesmo resultado.
  await student.open(otto);
  await student.end(dayIn(await warning.textContent()));
  await student.open(pia);
  await student.end(dayIn(cardText));
  // Nara: primeiro a mensalidade que já saiu, pelo link do próprio aviso.
  await student.open(nara);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele não vai pagar, cancele antes a mensalidade de ${LABEL}. Depois, se ${none} ${only}`,
  );
  await expect(student.undoButton).toHaveCount(0);
  const month = warning.getByRole("link", { name: LABEL });
  await expectTapTarget(month);
  await expectNoHorizontalScroll(page);
  await student.cancelInvoice(month, name("Nara"));
  // Relendo depois do primeiro passo, sobra o resto do que ela disse, com o mesmo dia.
  await student.open(nara);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele ${none} ${only}`,
  );
  await student.undo();
  await expect(warning).toHaveCount(0);

  // Na tela e no banco: neste mês, só quem disse que pagaria; no que vem, ninguém.
  await page.goto(financeUrl(academy.slug));
  await expect(next.region.getByText(`Nada a gerar em ${LABEL} agora.`)).toBeVisible();
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await expect(now.onLeave.getByRole("link")).toHaveText(["Otto", "Pia"].map(name));
  await generateOnScreen(now, `2 mensalidades geradas para ${THIS_LABEL}.`);
  expect(await chargedAfterGenerating(owner, academy.academyId, THIS_MONTH)).toEqual(
    [otto, pia].toSorted(),
  );
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([]);
  await student.open(otto);
  await expect(student.section).toContainText("vale até");
  await expect(warning).toHaveCount(0);

  // Bia treina, e a dela teve o valor errado. "Gerar de novo" traz a dela, e a da Nara não volta.
  const bia = await add(name("Bia"), { cents: 17990, startsOn: MONTH });
  await generate(owner, academy.academyId, MONTH);
  await cancelFor(owner, academy.academyId, bia);
  await page.goto(financeUrl(academy.slug));
  await generateAgain(next, name("Bia"));
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([bia]);
});

test("a deste mês foi cancelada: a ficha não manda encerrar hoje, e “Gerar de novo” não traz o aluno de volta", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(180_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Cancelada ${id}`;
  // O João paga há dois meses, a Rita entrou neste. A Bia continua treinando, e a dela saiu com o valor errado.
  const old = { cents: 15000, startsOn: LAST_MONTH };
  const joao = await add(name("João"), old, "on_leave");
  const bia = await add(name("Bia"), old);
  await generate(owner, academy.academyId, LAST_MONTH);
  const rita = await add(name("Rita"), { cents: 15000, startsOn: THIS_MONTH }, "on_leave");
  await generate(owner, academy.academyId, THIS_MONTH);
  for (const studentId of [joao, bia, rita])
    await cancelFor(owner, academy.academyId, studentId, THIS_MONTH);
  const student = studentPage(page, academy.slug);
  const { warning } = student;
  const now = generateCard(page, THIS_LABEL);
  const next = generateCard(page);
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // O cartão do mês que vem não diz outra coisa: encerrar neste mês deixaria a cancelada na lista.
  await page.goto(financeUrl(academy.slug));
  await expect(next.onLeave.getByRole("link")).toHaveText([name("João"), name("Rita")]);
  await expect(next.onLeave).toContainText("Se ele não vai pagar, siga o aviso da ficha.");

  await student.open(joao);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele não vai pagar, encerre o plano abaixo, com o último dia até ${formatDateBR(lastDayOf(LAST_MONTH))}.`,
  );
  await student.end(dayIn(await warning.textContent()));
  await expect(warning).toHaveCount(0);
  await student.open(rita);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.`,
  );
  await student.undo();
  await expect(warning).toHaveCount(0);

  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await generateAgain(now, name("Bia"));
  expect(await chargedAfterGenerating(owner, academy.academyId, THIS_MONTH)).toEqual([bia]);
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([bia]);
});

test("o plano já acabou e o mês ainda não saiu: a ficha não nega a mensalidade, e ela vem", async ({
  page,
}) => {
  const over = addDaysIso(TODAY, -1);
  test.skip(
    competenceOf(over) !== THIS_MONTH,
    "No dia 1º, o plano que acabou ontem é do mês passado.",
  );
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const link = { cents: 15000, startsOn: LAST_MONTH, endsOn: over };
  const ana = await add(`Ana Acabou ${id}`, link);
  const beto = await add(`Beto Acabou ${id}`, link, "on_leave");
  await generate(owner, academy.academyId, LAST_MONTH);
  const student = studentPage(page, academy.slug);
  const { section, warning } = student;
  const NO_PLAN = "Sem plano: o aluno não recebe mensalidade.";
  const isOver = `O plano ${planName(15000)} acabou em ${formatDateBR(over)}.`;
  const pending = `A mensalidade de ${THIS_LABEL} ainda não saiu: se alguém gerar o mês, ele recebe.`;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Aluno ativo: sem aviso nenhum no alto, quem diz é "Plano atual".
  await student.open(ana);
  await expect(section).toContainText(`${isOver} ${pending}`);
  await expect(section).not.toContainText(NO_PLAN);
  await expect(warning).toHaveCount(0);

  // Afastado: o aviso diz isso e como parar, e "Plano atual" não repete.
  await student.open(beto);
  await expect(warning).toHaveText(
    `Aluno afastado. O plano acabou em ${formatDateBR(over)}. ${pending} Se ele não vai pagar nem ${THIS_LABEL}, use “Corrigir último dia” em Planos anteriores, com um dia até ${formatDateBR(lastDayOf(LAST_MONTH))}.`,
  );
  await expect(section.getByText(isOver)).toBeVisible();
  await expect(section.getByText(pending)).toHaveCount(1);
  await student.correctLastDay(dayIn(await warning.textContent()));
  await expect(section.getByText(NO_PLAN)).toBeVisible();

  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  const now = generateCard(page, THIS_LABEL);
  await expect(now.onLeave).toHaveCount(0);
  await generateOnScreen(now, `1 mensalidade gerada para ${THIS_LABEL}.`);
  expect(await chargedAfterGenerating(owner, academy.academyId, THIS_MONTH)).toEqual([ana]);
  // Saiu a última: agora, sim.
  await student.open(ana);
  await expect(section.getByText(NO_PLAN)).toBeVisible();
});

test("o plano acabou no mês passado, que ninguém gerou: a ficha não nega a mensalidade, e diz a saída do cartão", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const before = addMonths(LAST_MONTH, -1);
  const over = `${LAST_MONTH.slice(0, 8)}15`;
  const label = formatCompetence(LAST_MONTH);
  const link = { cents: 15000, startsOn: before, endsOn: over };
  const ana = await add(`Ana Virou ${id}`, link);
  await add(`Beto Virou ${id}`, link, "on_leave");
  await generate(owner, academy.academyId, before);
  const student = studentPage(page, academy.slug);
  const { section, warning } = student;
  const pending = `A mensalidade de ${label} ainda não saiu: se alguém gerar o mês, ele recebe.`;
  const until = `com um dia até ${formatDateBR(lastDayOf(before))}.`;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  await student.open(ana);
  await expect(section).toContainText(
    `O plano ${planName(15000)} acabou em ${formatDateBR(over)}. ${pending}`,
  );
  await expect(warning).toHaveCount(0);

  const last = generateCard(page, label);
  await page.goto(financeUrl(academy.slug, LAST_MONTH));
  await expect(last.onLeave.getByRole("link")).toHaveText([`Beto Virou ${id}`]);
  await expect(last.onLeave).toContainText(until);
  await last.onLeave.getByRole("link").click();
  await expect(warning).toHaveText(
    `Aluno afastado. O plano acabou em ${formatDateBR(over)}. ${pending} Se ele não vai pagar nem ${label}, use “Corrigir último dia” em Planos anteriores, ${until}`,
  );
  await student.correctLastDay(dayIn(await warning.textContent()));
  await expect(warning).toHaveCount(0);
  await expect(section.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();

  // Quem gera o mês atrasado cobra a Ana, e só ela.
  await page.goto(financeUrl(academy.slug, LAST_MONTH));
  await generateOnScreen(last, `1 mensalidade gerada para ${label}.`);
  expect(await chargedAfterGenerating(owner, academy.academyId, LAST_MONTH)).toEqual([ana]);
});

test("um mês esquecido, com a mensalidade de um depois já fora: a ficha e o cartão dizem o que falta até o fim", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Esquecido ${id}`;
  // Rosa: a deste mês já saiu, e a do mês passado ninguém gerou.
  const rosa = await add(name("Rosa"), { cents: 16000, startsOn: LAST_MONTH }, "on_leave");
  await generate(owner, academy.academyId, THIS_MONTH);
  // Sara e Pilar já pagaram o mês que vem, e este ninguém gerou. O da Sara é de um plano que nunca foi cobrado.
  const plans = [
    { cents: 12000, startsOn: THIS_MONTH },
    { cents: 15000, startsOn: MONTH },
  ];
  const sara = await add(name("Sara"), plans, "on_leave");
  const pilar = await add(name("Pilar"), { cents: 18000, startsOn: THIS_MONTH }, "on_leave");
  await generate(owner, academy.academyId, MONTH);
  for (const invoice of await invoicesOf(owner, academy.academyId))
    if (invoice.student_id !== rosa)
      done(
        await owner.rpc("record_payment", {
          p_request_id: crypto.randomUUID(),
          p_invoice_id: invoice.id,
          p_amount_cents: invoice.amount_cents,
          p_paid_on: TODAY,
          p_method: "pix",
          p_reference: none,
        }),
      );
  const student = studentPage(page, academy.slug);
  const { section, warning } = student;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Sara: "Anular ligação" do plano antigo tira este mês da conta, e a ficha diz qual.
  const end = `encerre o plano abaixo, com o último dia até ${formatDateBR(lastDayOf(MONTH))}`;
  const undo = `use “Anular ligação” no plano ${planName(12000)}, em Planos anteriores.`;
  await student.open(sara);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. A mensalidade de ${THIS_LABEL} ainda sai pelo plano anterior, ${planName(12000)}, e o novo começa em ${formatDateBR(MONTH)}. Se ele não vai pagar nem ${THIS_LABEL}, ${end}, e depois ${undo} Se vai pagar só ${THIS_LABEL}, ${end}.`,
  );
  await expectNoHorizontalScroll(page);
  await student.end(dayIn(await warning.textContent()));
  await expect(warning).toContainText(`Se ele não vai pagar nem ${THIS_LABEL}, ${undo}`);
  await section.getByText(/^Planos anteriores \(/).click();
  await student.undo();
  await expect(warning).toHaveCount(0);

  // Pilar: o plano dela tem mensalidade que fica, e nenhum botão tira este mês. A ficha diz isso como um fato.
  const later = `Se alguém gerar ${THIS_LABEL}, cancele a mensalidade dele.`;
  await student.open(pilar);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${GOES_ON} Se ele não vai pagar, ${end}. ${later}`,
  );
  await student.end(dayIn(await warning.textContent()));
  const until = `Aluno afastado. O plano vai até ${formatDateBR(lastDayOf(MONTH))}, e a mensalidade de ${THIS_LABEL}`;
  await expect(warning).toHaveText(`${until} ainda sai. ${later}`);

  // Os dois cartões: gerado o mês, o nome continua na tela, na resposta e depois, até a mensalidade ser cancelada.
  const cancelled = async (
    label: string,
    first: string,
    next: string,
    cancel: () => Promise<void>,
  ) => {
    const month = generateCard(page, label);
    await expect(month.onLeave.getByRole("link")).toHaveText([name(first)]);
    await expect(month.onLeave).toContainText(`Se ele não vai pagar, ${next}`);
    await expect(month.toCancel).toHaveCount(0);
    await generateOnScreen(month, `1 mensalidade gerada para ${label}.`);
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(month.toCancel.getByRole("link")).toHaveText([name(first)]);
      await expect(month.toCancel).toContainText(
        `Se ele não vai pagar, cancele a mensalidade dele em “Mensalidades de ${label}”, abaixo.`,
      );
      await expect(month.onLeave).toHaveCount(0);
    }
    await expectTapTarget(month.toCancel.getByRole("link"));
    await expectNoHorizontalScroll(page);
    const url = page.url();
    await cancel();
    await page.goto(url);
    await expect(month.region.getByText(`Nada a gerar em ${label} agora.`)).toBeVisible();
    await expect(month.toCancel).toHaveCount(0);
  };
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await cancelled(THIS_LABEL, "Pilar", "siga o aviso da ficha.", async () => {
    // Pelo nome, a ficha: ela passa a mandar cancelar, com o link do mês.
    await generateCard(page, THIS_LABEL).toCancel.getByRole("link").click();
    await expect(warning).toHaveText(
      `${until} já saiu. Se ele não vai pagar, cancele a mensalidade de ${THIS_LABEL}.`,
    );
    await student.cancelInvoice(warning.getByRole("link", { name: THIS_LABEL }), name("Pilar"));
    await student.open(pilar);
    await expect(section.getByRole("heading", { name: "Plano atual" })).toBeVisible();
    await expect(warning).toHaveCount(0);
  });
  const lastLabel = formatCompetence(LAST_MONTH);
  await page.goto(financeUrl(academy.slug, LAST_MONTH));
  await cancelled(lastLabel, "Rosa", "cancele a mensalidade dele depois de gerar.", async () => {
    // A do mês que vem também está em aberto: a ficha manda cancelar as duas, com o link da primeira.
    await student.open(rosa);
    const eve = formatDateBR(EVE);
    await expect(warning).toHaveText(
      `Aluno afastado com plano aberto. ${GOES_ON} A mensalidade de ${THIS_LABEL} está em aberto. Se ele não vai pagar, cancele as mensalidades de ${lastLabel} e ${LABEL} e depois encerre o plano abaixo, com o último dia até ${eve}.`,
    );
    await expectNoHorizontalScroll(page);
    await expect(warning.getByRole("link")).toHaveText([lastLabel]);
    await student.cancelInvoice(warning.getByRole("link"), name("Rosa"));
    await student.open(rosa);
    await expect(warning).toContainText(`cancele a mensalidade de ${LABEL} e depois encerre`);
    await expect(warning.getByRole("link")).toHaveText([LABEL]);
  });

  // No banco: neste mês, só a da Rosa, que já tinha saído. No passado, ninguém.
  expect(await chargedAfterGenerating(owner, academy.academyId, THIS_MONTH)).toEqual([rosa]);
  expect(await chargedAfterGenerating(owner, academy.academyId, LAST_MONTH)).toEqual([]);
});

test("logo depois de importar: o Financeiro diz em que mês os planos começam e leva a ele", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 812 });
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const list = page.getByRole("region", { name: new RegExp(`^Mensalidades de ${THIS_LABEL}`) });

  // Com um plano cadastrado e ninguém ligado a ele, o passo é ligar.
  await add(`Eva Planilha ${id}`, { cents: 15000, voided: true });
  await page.goto(`/app/${academy.slug}/finance`);
  await expect(list).toContainText(
    "Nenhum aluno tem plano neste mês. Ligue os alunos a um plano na ficha de cada aluno.",
  );
  await expect(list.getByRole("link", { name: "Ver planos" })).toBeVisible();

  // A planilha põe os planos para começar no mês que vem: aí não há o que ligar.
  const people = [];
  for (const first of ["Ana", "Bia"])
    people.push(await add(`${first} Planilha ${id}`, { cents: 15000, startsOn: MONTH }));
  await page.reload();
  await expect(list).toContainText(`Os planos dos alunos começam em ${LABEL}.`);
  await expect(list).not.toContainText("Ligue os alunos");
  const link = list.getByRole("link", { name: `Ver ${LABEL}` });
  await expectTapTarget(link);
  await expectNoHorizontalScroll(page);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/finance\\?month=${monthParam(MONTH)}$`));
  const next = generateCard(page);
  await expect(next.region.getByText("2 mensalidades serão geradas.")).toBeVisible();
  await generateOnScreen(next, `2 mensalidades geradas para ${LABEL}.`);
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual(people.toSorted());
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
  // Nina: o plano começou no dia 1º, e ninguém gerou o mês dela. Téo: vira bolsista no mês que vem, e o plano
  // de antes ainda cobra este. Zeca: encerrado hoje, antes de gerar o mês.
  const nina = await add(name("Nina"), { cents: 15000, startsOn: THIS_MONTH });
  const teo = await add(name("Téo"), [
    { cents: 15000, startsOn: LAST_MONTH },
    { cents: 12000, startsOn: MONTH, discount: { kind: "scholarship" } },
  ]);
  const zeca = await add(
    name("Zeca"),
    { cents: 15000, startsOn: LAST_MONTH, endsOn: TODAY },
    "inactive",
  );
  await generate(owner, academy.academyId, LAST_MONTH);
  const student = studentPage(page, academy.slug);
  const { notice, section, warning } = student;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Mudar status e a ficha dizem o mesmo; só muda onde fica o botão.
  const until = (day: string) =>
    `use “Corrigir último dia” em Planos anteriores, com um dia até ${formatDateBR(day)}.`;
  for (const [studentId, open, fact, next] of [
    [
      davi,
      true,
      startsOn(MONTH),
      `Se ele não vai pagar, cancele a mensalidade de ${LABEL} e depois use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.`,
    ],
    [
      nina,
      true,
      GOES_ON,
      `Se ele não vai pagar nem ${THIS_LABEL}, use “Anular ligação” abaixo. Se vai pagar só ${THIS_LABEL}, encerre o plano abaixo, com o último dia até ${formatDateBR(EVE)}.`,
    ],
    [
      teo,
      true,
      `A mensalidade de ${THIS_LABEL} ainda sai pelo plano anterior, ${planName(15000)}.`,
      `Se ele não vai pagar nem ${THIS_LABEL}, use “Anular ligação” abaixo, e depois ${until(lastMonthEnd)}`,
    ],
    [
      lia,
      false,
      `O plano vai até ${formatDateBR(endOfPlan)}, e a mensalidade de ${LABEL} ainda sai.`,
      `Se ele não vai pagar, ${until(EVE)}`,
    ],
  ] as const) {
    await student.open(studentId);
    await student.choose("Afastado");
    await expect(notice).toHaveText(`${fact} ${next.replaceAll("abaixo", "em Mensalidades")}`);
    await student.save();
    // A da Lia deste mês já saiu, e a ficha a diz antes do resto.
    const owed =
      studentId === lia
        ? `A mensalidade de ${THIS_LABEL} está em aberto: se ele não vai pagar nem essa, cancele-a antes. `
        : "";
    await expect(warning).toHaveText(
      `Aluno afastado${open ? " com plano aberto" : ""}. ${fact} ${owed}${next}`,
    );
    await expectNoHorizontalScroll(page);
  }
  await student.open(zeca);
  await expect(warning).toHaveText(
    `Aluno inativo. O plano vai até ${formatDateBR(TODAY)}, e a mensalidade de ${THIS_LABEL} ainda sai. Se ele não vai pagar nem ${THIS_LABEL}, ${until(lastMonthEnd)}`,
  );

  // Os cartões dos dois meses.
  const now = generateCard(page, THIS_LABEL);
  await page.goto(financeUrl(academy.slug, THIS_MONTH));
  await expect(now.onLeave.getByRole("link")).toHaveText([name("Nina"), name("Téo")]);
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
  await student.open(davi);
  await expect(student.undoButton).toHaveCount(0);
  await student.cancelInvoice(warning.getByRole("link", { name: LABEL }), name("Davi"));
  // De volta à ficha, falta só o segundo passo, o mesmo que ela já tinha dito. O formulário ao lado concorda.
  await student.open(davi);
  await expect(warning).toHaveText(
    `Aluno afastado com plano aberto. ${startsOn(MONTH)} Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.`,
  );
  await student.openEnd();
  await expect(student.endForm).toContainText("Se ele não vai começar, use “Anular ligação”.");
  await student.endForm.getByRole("button", { name: "Cancelar" }).click();
  for (const studentId of [davi, nina]) {
    await student.open(studentId);
    await student.undo();
    await expect(warning).toHaveCount(0);
  }
  // Téo: depois do primeiro passo, a ficha já mostra o segundo.
  await student.open(teo);
  const read = await student.undo();
  expect(read).toContain(`O aluno recebe mensalidade até ${THIS_LABEL} e, depois disso, fica`);
  await expect(warning).toContainText(
    `Se ele não vai pagar nem ${THIS_LABEL}, ${until(lastMonthEnd)}`,
  );
  for (const [studentId, day] of [
    [teo, lastMonthEnd],
    [lia, EVE],
    [zeca, lastMonthEnd],
  ] as const) {
    await student.open(studentId);
    expect(dayIn(await warning.textContent())).toBe(day);
    await student.correctLastDay(day);
    await expect(warning).toHaveCount(0);
  }
  await expect(section.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();
  for (const [competence, { region }] of [
    [THIS_MONTH, now],
    [MONTH, next],
  ] as const) {
    await page.goto(financeUrl(academy.slug, competence));
    await expect(region.getByText(/^Nada a gerar em /)).toBeVisible();
    await expect(region.getByRole("link")).toHaveCount(0);
    await expect(region.getByRole("button")).toHaveCount(0);
  }
  // No banco, só a da Lia, que já tinha saído neste mês.
  expect(await chargedAfterGenerating(owner, academy.academyId, THIS_MONTH)).toEqual([lia]);
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([]);

  // A do Davi foi cancelada, mas "Gerar de novo" para a Bia não o traz de volta.
  const bia = await add(name("Bia"), { cents: 15000, startsOn: MONTH });
  await generate(owner, academy.academyId, MONTH);
  await cancelFor(owner, academy.academyId, bia);
  await page.goto(financeUrl(academy.slug));
  await generateAgain(next, name("Bia"));
  expect(await chargedAfterGenerating(owner, academy.academyId, MONTH)).toEqual([bia]);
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
  const { select, notice } = studentPage(page, academy.slug);
  await select.selectOption({ label: "Afastado" });
  await expect(notice).toBeEmpty();
  release();
  await waitForHydration(select);
  await expect(select).toHaveValue("on_leave");
  await expect(notice).toContainText(GOES_ON);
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

test("experimentais sem plano: quem são, há quantos dias, e some quem ganha plano, vira Ativo ou sai", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const { add, owner, ...academy } = await financeAcademy(id);
  const name = (first: string) => `${first} Experimental ${id}`;
  const trial = async (first: string, daysAgo: number) =>
    (
      await createStudent(owner, name(first), {
        academyId: academy.academyId,
        track: false,
        status: "experimental",
        enrolledOn: addDaysIso(TODAY, -daysAgo),
      })
    ).id;
  await trial("Ana", 0);
  const bia = await trial("Bia", 1);
  const caio = await trial("Caio", 14);
  const duda = await trial("Duda", 14);
  // Experimental que já tem plano, mesmo com bolsa, e o arquivado: ficam fora.
  await add(name("Fábio"), { cents: 15000, discount: { kind: "scholarship" } }, "experimental");
  const gil = await trial("Gil", 30);
  done(await owner.rpc("set_student_archived", { p_student_id: gil, p_archived: true }));

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(financeUrl(academy.slug));
  const card = generateCard(page);
  await expect(card.trial).toContainText("Experimentais sem plano (4)");
  await expect(card.trial).toContainText(
    "Quem veio experimentar não paga mensalidade. Se algum já se matriculou, abra a ficha, mude o status para Ativo e ligue um plano.",
  );
  await expect(card.trial.getByRole("listitem")).toHaveText([
    `${name("Caio")} entrou há 14 dias`,
    `${name("Duda")} entrou há 14 dias`,
    `${name("Bia")} entrou há 1 dia`,
    `${name("Ana")} entrou hoje`,
  ]);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await expectNoHorizontalScroll(page);
    for (const link of await card.trial.getByRole("link").all()) await expectTapTarget(link);
  }

  // Um ganha plano, outro vira Ativo, outro sai.
  const status = async (studentId: string, to: StudentStatus) =>
    done(
      await owner.rpc("change_student_status", {
        p_student_id: studentId,
        p_to: to,
        p_reason: none,
      }),
    );
  const [plan] = ok(
    await owner.from("membership_plans").select("id").eq("academy_id", academy.academyId),
  );
  done(
    await owner.rpc("subscribe_student", {
      p_student_id: caio,
      p_plan_id: plan!.id,
      p_starts_on: TODAY,
      p_discount_kind: "none",
      p_discount_value: noNumber,
      p_due_day: noNumber,
      p_notes: none,
    }),
  );
  await status(duda, "active");
  await status(bia, "cancelled");
  await page.reload();
  await expect(card.trial.getByRole("listitem")).toHaveText([`${name("Ana")} entrou hoje`]);
  await expect(card.withoutPlan.getByRole("link")).toHaveText([name("Duda")]);

  // O link abre a ficha no alto.
  await card.trial.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: name("Ana") })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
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
    await add(`Gil Papel ${id}`, [], "experimental");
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
    const student = studentPage(page, academy.slug);

    await loginAs(page, financial, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    const { withoutPlan, trial } = generateCard(page);
    await expect(withoutPlan.getByRole("link")).toHaveText([`Eva Papel ${id}`]);
    // Ele não muda status: lê a quem avisar.
    await expect(trial.getByRole("link")).toHaveText([`Gil Papel ${id}`]);
    await expect(trial).toContainText(
      "avise o dono ou um administrador, que muda o status. O plano você liga na ficha.",
    );

    // O administrador só consulta o Financeiro: a conferência é de quem gera, e quem encerra é outro.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(financeUrl(academy.slug));
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    expect(await page.content()).not.toMatch(new RegExp(`(Eva|Gil) Papel ${id}`));
    await student.open(joao);
    await student.choose("Afastado");
    await expect(student.notice).toHaveText(
      `${GOES_ON} Se ele não vai pagar, avise o dono ou o financeiro.`,
    );

    // O professor lê o mesmo texto para quem tem e para quem não tem plano: ele não vê dinheiro.
    await loginAs(page, instructor, PASSWORD);
    for (const studentId of [joao, eva]) {
      await student.open(studentId);
      for (const label of ["Afastado", "Inativo"]) {
        await student.choose(label);
        await expect(student.notice).toHaveText(
          "Se ele tem plano, as mensalidades seguem saindo. Avise o dono ou o financeiro.",
        );
      }
      expect(await page.content()).not.toMatch(/R\$|O plano não se encerra|Plano de/);
    }
  });

  test("Gerar de novo: o total e os vencimentos da pergunta são os do que sai ali, e a recusa mostra os novos", async ({
    page,
  }) => {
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
    const month = generateCard(page);
    const { region } = month;
    // Ela volta a ser cobrada se alguém gerar de novo: a lista diz que ela está afastada.
    await expect(region).toContainText(`cancelada: Ana Denovo ${id} (aluno afastado).`);
    // A cancelada fica fora do total do mês.
    await expect(month.total).toHaveText(formatBRL(12050));
    const again = region.getByRole("button", { name: "Gerar de novo para ele" });
    await waitForHydration(again);
    await again.click();
    // 33% de R$ 99,90 são R$ 32,97 (32,967 arredondado).
    const cents = 9990 - 3297 + 12050;
    const day = (n: string) => `${MONTH.slice(0, 8)}${n}`;
    const total = (dueOn: string) =>
      region.getByText(
        `Total: ${formatBRL(cents)} em 2 mensalidades. Vencimento: ${dueText([dueOn])}.`,
      );
    await expect(total(day("10"))).toBeVisible();
    // Em outro computador, o dono muda o vencimento padrão: a pergunta mostra a data que mudou.
    done(
      await owner.rpc("update_finance_settings", {
        p_academy_id: academy.academyId,
        p_default_due_day: 20,
      }),
    );
    const confirm = region.getByRole("button", { name: "Confirmar geração" });
    await confirm.click();
    await expect(region.getByRole("alert")).toContainText("e nada foi gerado");
    await expect(total(day("20"))).toBeVisible();
    await confirm.click();
    await expect(region.getByRole("status")).toHaveText(`2 mensalidades geradas para ${LABEL}.`);
    const live = (await invoicesOf(owner, academy.academyId)).filter((i) => i.status === "open");
    expect(live.map((i) => i.student_id)).toContain(ana);
    expect(live.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(cents);
    expect(live.map((i) => i.due_on)).toEqual([day("20"), day("20")]);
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
    const { region, total, dueDates, trigger } = generateCard(page);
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
    // Agora o vencimento padrão: a conta é a mesma, mas as datas que a pessoa leu já não são.
    const day = (n: string) => `${MONTH.slice(0, 8)}${n}`;
    await expect(dueDates).toHaveText(dueText([day("10")]));
    done(
      await owner.rpc("update_finance_settings", {
        p_academy_id: academy.academyId,
        p_default_due_day: 20,
      }),
    );
    await confirm.click();
    await expect(dueDates).toHaveText(dueText([day("20")]));
    await expect(region.getByRole("alert")).toContainText("e nada foi gerado");
    expect(await invoicesOf(owner, academy.academyId)).toEqual([]);
    await confirm.click();
    await expect(region.getByRole("status")).toHaveText(`2 mensalidades geradas para ${LABEL}.`);
    const invoices = await invoicesOf(owner, academy.academyId);
    expect(invoices.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(114000);
    expect(invoices.map((i) => i.due_on)).toEqual([day("20"), day("20")]);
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
    await add(`Gil Aqui ${id}`, [], "experimental");
    await addThere(`Gil Vizinho ${id}`, [], "experimental");

    await loginAs(page, academy.ownerEmail, PASSWORD);
    for (const [place, base, cents, leave, plan, tried] of [
      ["aqui", academy.slug, 15000, `João Aqui ${id}`, `Eva Aqui ${id}`, `Gil Aqui ${id}`],
      ["na vizinha", slug, 99900, `João Vizinho ${id}`, `Eva Vizinha ${id}`, `Gil Vizinho ${id}`],
    ] as const) {
      await page.goto(financeUrl(base));
      const { total, onLeave, withoutPlan, trial } = generateCard(page);
      await expect(total, place).toHaveText(formatBRL(cents));
      await expect(onLeave.getByRole("link"), place).toHaveText([leave]);
      await expect(withoutPlan.getByRole("link"), place).toHaveText([plan]);
      await expect(trial.getByRole("link"), place).toHaveText([tried]);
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
    await add(`Gil Suspenso ${id}`, [], "experimental");
    const commands =
      /encerre o plano|Anular ligação”|ligue um plano|escolha o desconto|Use “Gerar mensalidades”/i;
    await loginAs(page, academy.ownerEmail, PASSWORD);
    try {
      await suspendAcademy(academy.academyId);
      await page.goto(financeUrl(academy.slug));
      const { region, total, onLeave, withoutPlan, trial, trigger } = generateCard(page);
      await expect(total).toHaveText(formatBRL(30000));
      await expect(onLeave.getByRole("link")).toHaveText([`João Suspenso ${id}`]);
      await expect(withoutPlan.getByRole("link")).toHaveText([`Eva Suspensa ${id}`]);
      await expect(trial.getByRole("link")).toHaveText([`Gil Suspenso ${id}`]);
      await expect(page.getByRole("main")).not.toContainText(commands);
      await expect(trigger).toHaveCount(0);
      await expect(region.locator("[data-read-only-notice]")).toBeVisible();

      const student = studentPage(page, academy.slug);
      await student.open(joao);
      await expect(student.warning).toHaveText(
        `Aluno afastado com plano aberto. ${startsOn(MONTH)}`,
      );

      await student.open(ana);
      for (const label of ["Afastado", "Inativo"]) {
        await student.choose(label);
        await expect(student.status.locator("[data-read-only-notice]")).toBeVisible();
        await expect(student.notice).toBeEmpty();
      }
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});
