import { competenceOf } from "@/lib/finance/domain";

import { loginAs } from "./finance-helpers";
import { expect, type Locator, type Page, test } from "./fixtures";
import {
  expectNoHorizontalScroll,
  PASSWORD,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";
import { psql } from "./site-helpers";

// Sprint 18a — a busca do Financeiro acha também pelo responsável: o Pix chega no nome da mãe, e a mensalidade é da
// criança. Duas academias descartáveis, com 500 alunos sintéticos numa delas.

test.setTimeout(150_000);

/** `count` alunos com pai e mãe e a mensalidade deste mês. O 7 é o Theo, filho da Ana Conceição e do Beto Lima. */
async function academyWith(id: string, count: number) {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const user = (await owner.auth.getUser()).data.user!.id;
  const plan = await owner.rpc("save_membership_plan", {
    ...{ p_academy_id: academy.academyId, p_plan_id: null as never, p_name: "Mensal" },
    ...{ p_amount_cents: 15000, p_description: null as never },
  });
  const month = competenceOf(todayInAcademy());
  const at = `'${academy.academyId}'`;
  psql(`
    insert into public.students (academy_id, full_name, birth_date, status, registration_number, enrolled_on,
                                 data_notice_version, data_notice_confirmed_by, created_by)
      select ${at}, case n when 7 then 'Theo Martins' else 'Aluno Número ' || n end, '1995-05-10', 'active', n,
             '${month}', 'e2e-v1', '${user}', '${user}' from generate_series(1, ${count}) n;
    insert into public.guardians (academy_id, full_name, email, created_by)
      select ${at}, case when s.registration_number <> 7 then k || ' do ' || s.registration_number
                         when k = 'mae' then 'Ana Conceição' else 'Beto Lima' end,
             k || s.registration_number || '@exemplo.test', '${user}'
        from public.students s, unnest(array['mae', 'pai']) k where s.academy_id = ${at};
    insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
      select ${at}, s.id, g.id, case when g.email like 'mae%' then 'mother' else 'father' end::public.guardian_relationship,
             g.email like 'mae%', '${user}'
        from public.students s join public.guardians g
          on g.academy_id = s.academy_id and g.email in ('mae' || s.registration_number || '@exemplo.test',
                                                        'pai' || s.registration_number || '@exemplo.test')
       where s.academy_id = ${at};
    insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, created_by)
      select ${at}, id, '${plan.data}', '${month}', '${user}' from public.students where academy_id = ${at};`);
  const generated = await owner.rpc("generate_invoices", {
    p_academy_id: academy.academyId,
    p_competence: month,
  });
  expect(generated.data).toBe(count);
  return academy;
}

const rows = (page: Page) =>
  page.getByRole("region", { name: /^Mensalidades de / }).getByRole("listitem");

test("quinhentos alunos: a mensalidade aparece pelo nome da mãe, do pai e do aluno, depressa e só desta academia", async ({
  page,
  browserName,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  const id = uniqueSuffix();
  const other = await academyWith(`${id}b`, 10);
  const academy = await academyWith(id, 500);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/finance`);
  const search = page.getByLabel("Buscar pelo aluno, pelo responsável ou pela matrícula");
  const submit = page.getByRole("button", { name: "Buscar" });

  for (const query of ["conceicao ana", "Beto Lima"]) {
    await search.fill(query);
    const started = Date.now();
    await submit.click();
    // A lista de antes também podia ter uma linha: o endereço muda junto com a nova. waitForURL, e não expect: com 500
    // linhas na tela, o expect que espera segurava o Safari de teste por segundos, e a conta era dele.
    await page.waitForURL((url) => url.searchParams.get("q") === query);
    await expect(rows(page)).toHaveCount(1);
    const took = Date.now() - started;
    test.info().annotations.push({ type: "tempo", description: `${query}: ${took} ms` });
    // Com folga para a máquina do CI: medido, a primeira levou 1,5 segundo, e a seguinte, 0,6.
    // O motor do Safari, na máquina do GitHub, leva o dobro.
    expect(took).toBeLessThan(browserName === "webkit" ? 9_000 : 5_000);
    await expect(rows(page)).toContainText("Theo Martins");
    await expect(rows(page)).toContainText("Responsáveis: Ana Conceição e Beto Lima");
    // No endereço vai o que já ia: o texto digitado, em q, e nada do que foi achado.
    const { searchParams } = new URL(page.url());
    expect([...searchParams.keys()]).toEqual(["q"]);
    expect(searchParams.get("q")).toBe(query);
  }
  await expectNoHorizontalScroll(page);

  // Pelo aluno, a linha é a de sempre.
  await search.fill("theo");
  await submit.click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).not.toContainText("Responsáveis");
  await search.fill("0007");
  await submit.click();
  await expect(page).toHaveURL(/q=0007/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Theo Martins");

  // A outra academia tem a mesma família, e nada dela aparece aqui.
  const mine = await supabaseAs(academy.ownerEmail, PASSWORD);
  const { data } = await mine.from("guardians").select("id").eq("academy_id", other.academyId);
  expect(data).toEqual([]);
});

/** A primeira linha da lista está à vista, abaixo do cabeçalho preso do celular, e o campo da busca também. */
async function expectResultInView(page: Page, first: Locator) {
  await expect
    .poll(
      async () => {
        const [row, field] = [await first.boundingBox(), await searchField(page).boundingBox()];
        const height = page.viewportSize()!.height;
        const top = page.viewportSize()!.width < 1024 ? 64 : 0;
        return !!row && !!field && row.y >= top && row.y + 60 <= height && field.y >= top;
      },
      { message: "o resultado ficou fora da tela" },
    )
    .toBe(true);
}
const searchField = (page: Page) =>
  page.getByLabel("Buscar pelo aluno, pelo responsável ou pela matrícula");

test("buscar, filtrar, limpar e voltar deixam a pessoa na lista, com o resultado à vista", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const academy = await academyWith(uniqueSuffix(), 12);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const search = searchField(page);
  const submit = page.getByRole("button", { name: "Buscar" });
  const filters = page.getByRole("navigation", { name: "Filtrar por situação" });
  const said = page.locator("[data-list-status]");
  const list = page.getByRole("region", { name: /^Mensalidades de / });

  for (const via of ["botão", "Enter"] as const) {
    await page.goto(`/app/${academy.slug}/finance`);
    await waitForHydration(submit);
    await search.scrollIntoViewIfNeeded();
    await search.fill("beto lima");
    if (via === "botão") await submit.click();
    else await search.press("Enter");
    await expect(page, via).toHaveURL(/q=beto/);
    await expect(rows(page)).toHaveCount(1);
    await expectResultInView(page, rows(page).first());
    // O teclado continua de onde estava, e o leitor de tela ouve o que achou.
    if (via === "Enter") await expect(search).toBeFocused();
    await expect(said).toHaveAttribute("aria-live", "polite");
    await expect(said).toHaveText("Todas, busca por beto lima: 1 mensalidade");
  }

  // O botão voltar: a lista e o campo de antes. E avançar.
  await page.goBack();
  await expect(rows(page)).toHaveCount(12);
  await expect(search).toHaveValue("");
  await page.goForward();
  await expect(rows(page)).toHaveCount(1);
  await expect(search).toHaveValue("beto lima");

  // Buscar de novo o mesmo nome não muda a lista. O voltar seguinte ainda devolve o campo de antes.
  await submit.click();
  await expect(submit).toBeEnabled();
  await expect(rows(page)).toHaveCount(1);
  await page.goBack();
  await expect(rows(page)).toHaveCount(12);
  await expect(search).toHaveValue("");
  await search.fill("beto lima");
  await submit.click();
  await expect(rows(page)).toHaveCount(1);

  // Limpar tira o link que tinha o foco: ele vai para o título da lista, e não para o começo da página.
  await page.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(rows(page)).toHaveCount(12);
  await expect(search).toHaveValue("");
  await expectResultInView(page, rows(page).first());
  await expect(list.getByRole("heading", { level: 2 })).toBeFocused();

  // Os filtros, com resultado e sem.
  await filters.getByRole("link", { name: /^A receber/ }).click();
  await expect(page).toHaveURL(/status=pending/);
  await expect(said).toHaveText("A receber: 12 mensalidades");
  await expectResultInView(page, rows(page).first());
  await filters.getByRole("link", { name: /^Pagas/ }).click();
  await expect(said).toHaveText("Pagas: 0 mensalidades");
  await expect(list.locator("[data-list-result]")).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalScroll(page);
});
