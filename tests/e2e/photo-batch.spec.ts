import sharp from "sharp";

import { expect, type Page, test } from "./fixtures";

import {
  DEMO,
  DEMO_BASE,
  expectNoHorizontalScroll,
  expectNotFound,
  PASSWORD,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createPilotAcademy, reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 11a — Alunos → Enviar fotos, no computador e no celular. Cada foto é uma cor chapada, para dar
// para provar que a foto certa foi parar no aluno certo. Academia descartável por teste; nada real.

type Client = Awaited<ReturnType<typeof supabaseAs>>;
type Color = { r: number; g: number; b: number };

const photosUrl = (slug: string) => `/app/${slug}/students/photos`;
const row = (page: Page, fileName: string) => page.locator(`li[data-file="${fileName}"]`);

/** Cores bem afastadas umas das outras (125 combinações), para o JPEG não confundir duas. */
const colorOf = (i: number): Color => ({
  r: 20 + 50 * (i % 5),
  g: 20 + 50 * (Math.floor(i / 5) % 5),
  b: 20 + 50 * (Math.floor(i / 25) % 5),
});

async function photo(name: string, color: Color, side = 900) {
  const buffer = await sharp({
    create: { width: side, height: side, channels: 3, background: color },
  })
    .jpeg()
    .toBuffer();
  return { name, mimeType: "image/jpeg", buffer };
}

/** Uma letra por algarismo: o nome não pode ter número, e cada aluno precisa do seu. */
const letters = (i: number) =>
  [...String(i).padStart(3, "0")].map((d) => "abcdefghij"[Number(d)]).join("");

async function addStudents(
  owner: Client,
  academyId: string,
  people: { name: string; birth?: string }[],
) {
  const { data, error } = await owner.rpc("import_students", {
    p_academy_id: academyId,
    p_rows: people.map((p) => ({ full_name: p.name, birth_date: p.birth ?? "1990-05-10" })),
    p_notice_version: "e2e-v1",
    p_commit: true,
  });
  expect(error, error?.message).toBeNull();
  return data!.map((r) => r.student_id as string);
}

async function photoPath(owner: Client, studentId: string) {
  const { data, error } = await owner
    .from("students")
    .select("photo_path")
    .eq("id", studentId)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.photo_path;
}

async function expectColor(owner: Client, studentId: string, color: Color) {
  const path = await photoPath(owner, studentId);
  expect(path).not.toBeNull();
  const file = await owner.storage.from("student-photos").download(path!);
  expect(file.error).toBeNull();
  const { channels } = await sharp(Buffer.from(await file.data!.arrayBuffer())).stats();
  for (const [i, key] of (["r", "g", "b"] as const).entries())
    expect(Math.abs(channels[i]!.mean - color[key]), `${studentId} ${key}`).toBeLessThan(12);
}

async function chooseFiles(page: Page, files: Awaited<ReturnType<typeof photo>>[]) {
  const input = page.getByLabel(/^Escolher (mais )?fotos$/);
  await waitForHydration(input);
  await input.setInputFiles(files);
}

test.describe("fotos em lote", () => {
  test.setTimeout(180_000);

  test("100 fotos numa passada: cada uma no aluno certo, e o que tem dúvida espera a pessoa", async ({
    page,
    isMobile,
  }) => {
    // No celular bastam poucas: o volume já é conferido no computador.
    const total = isMobile ? 6 : 96;
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const names = Array.from({ length: total }, (_, i) => `Atleta ${letters(i)} D'Ávila`);
    const ids = await addStudents(owner, academy.academyId, [
      ...names.map((name) => ({ name })),
      { name: "Leo Santos" },
      { name: "Léo Santos", birth: "1991-01-01" },
      { name: "Bia Menor Lima", birth: "2016-03-03" },
      { name: "Caio Com Foto" },
    ]);
    const [leo1, leo2, minor, withPhoto] = ids.slice(total) as [string, string, string, string];

    await loginAs(page, academy.ownerEmail, PASSWORD);
    // Caio já tem foto, enviada pela ficha.
    await page.goto(`/app/${academy.slug}/students/${withPhoto}`);
    await page
      .getByLabel("Foto do aluno")
      .setInputFiles(await photo("antiga.jpg", { r: 250, g: 250, b: 250 }));
    await page.getByRole("button", { name: "Enviar foto" }).click();
    await expect(page.getByText("Foto atualizada.")).toBeVisible();
    const oldPath = await photoPath(owner, withPhoto);

    await page.goto(`/app/${academy.slug}/students`);
    await page.getByRole("link", { name: "Enviar fotos" }).click();
    await page.waitForURL((url) => url.pathname === photosUrl(academy.slug));

    // Metade pelo nome (sem acento, com sublinhado), metade pela matrícula.
    const numbers = await owner.from("students").select("id, registration_number").in("id", ids);
    const numberOf = new Map(numbers.data!.map((s) => [s.id, s.registration_number]));
    const files = await Promise.all([
      ...names.map((name, i) =>
        photo(
          i % 2 === 0
            ? `${name.replace("D'Ávila", "DAVILA").replaceAll(" ", "_")}.jpg`
            : `${String(numberOf.get(ids[i]!)).padStart(4, "0")}.jpg`,
          colorOf(i),
        ),
      ),
      photo("Leo Santos.jpg", colorOf(110)),
      photo("bia menor lima.jpg", colorOf(111)),
      photo("caio com foto.jpg", colorOf(112)),
      photo("IMG_0001.jpg", colorOf(113)),
    ]);
    files.push({
      name: "quebrada.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("não é uma imagem"),
    });
    await chooseFiles(page, files);

    await expect(page.getByRole("button", { name: `Enviar ${total} fotos` })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText("quebrada.jpg: Não foi possível ler esta imagem")).toBeVisible();
    await expect(page.getByText(`${total} fotos prontas, 4 esperando você.`)).toBeVisible();
    await expect(row(page, "bia menor lima.jpg")).toContainText("Menor sem responsável legal.");
    await expect(row(page, "IMG_0001.jpg")).toContainText("De quem é esta foto?");
    await expectNoHorizontalScroll(page);

    // Homônimos: as duas sugestões, com a matrícula para diferenciar. A pessoa escolhe o segundo.
    const leo = row(page, "Leo Santos.jpg");
    await expect(leo.getByRole("button", { name: /santos, matrícula/i })).toHaveCount(2);
    await leo.getByRole("button", { name: /^Léo Santos/ }).click();
    await expect(leo.getByRole("button", { name: "Trocar aluno" })).toBeFocused();
    // Trocar a foto de quem já tem é uma escolha à parte. A da câmera sai da lista.
    await row(page, "caio com foto.jpg").getByLabel("Já tem foto. Trocar por esta.").check();
    await row(page, "IMG_0001.jpg").getByRole("button", { name: "Tirar da lista" }).click();

    await page.getByRole("button", { name: `Enviar ${total + 2} fotos` }).click();
    await expect(page.getByText(`${total + 2} fotos enviadas.`)).toBeVisible({ timeout: 120_000 });
    await expect(
      page.getByText(`0 fotos prontas, 1 esperando você, ${total + 2} enviadas.`),
    ).toBeVisible();

    for (let i = 0; i < total; i += 1) await expectColor(owner, ids[i]!, colorOf(i));
    await expectColor(owner, leo2, colorOf(110));
    await expectColor(owner, withPhoto, colorOf(112));
    expect(await photoPath(owner, leo1)).toBeNull();
    expect(await photoPath(owner, minor)).toBeNull();
    // A foto trocada não fica para trás no Storage.
    expect((await owner.storage.from("student-photos").download(oldPath!)).data).toBeNull();
  });

  test("sem resposta do servidor, o resto do lote segue e só as que faltam são reenviadas", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "A rede é a mesma: basta no computador.");
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const [ana, beto, carla] = (await addStudents(owner, academy.academyId, [
      { name: "Ana Rede" },
      { name: "Beto Rede" },
      { name: "Carla Rede" },
    ])) as [string, string, string];
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(photosUrl(academy.slug));
    await chooseFiles(
      page,
      await Promise.all([
        photo("Ana Rede.jpg", colorOf(1)),
        photo("Beto Rede.jpg", colorOf(2)),
        photo("Carla Rede.jpg", colorOf(3)),
      ]),
    );

    // 1ª foto: grava e a resposta se perde. 2ª: passa. 3ª: nem chega.
    let posts = 0;
    await page.route(`**${photosUrl(academy.slug)}`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      posts += 1;
      if (posts === 1) {
        await route.fetch();
        return route.abort();
      }
      return posts === 3 ? route.abort() : route.fallback();
    });
    await page.getByRole("button", { name: "Enviar 3 fotos" }).click();
    await expect(page.getByText("1 foto enviada. Faltam 2:")).toBeVisible();
    const anaPath = await photoPath(owner, ana);
    expect(anaPath).not.toBeNull();
    expect(await photoPath(owner, carla)).toBeNull();
    await expectColor(owner, beto, colorOf(2));

    await page.getByRole("button", { name: "Enviar 2 fotos" }).click();
    await expect(page.getByText("2 fotos enviadas.")).toBeVisible();
    expect(posts).toBe(5);
    // A que já tinha chegado não foi gravada duas vezes.
    expect(await photoPath(owner, ana)).toBe(anaPath);
    await expectColor(owner, carla, colorOf(3));
  });

  test("trocar o aluno de uma foto: em dúvida não vai, e a que pode ter ficado no outro é avisada", async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, "Regra da tela: basta no computador.");
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const [ana, beto, carla] = (await addStudents(owner, academy.academyId, [
      { name: "Ana Troca" },
      { name: "Beto Troca" },
      { name: "Carla Troca" },
    ])) as [string, string, string];
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(photosUrl(academy.slug));
    await chooseFiles(page, [
      await photo("Ana Troca.jpg", colorOf(1)),
      await photo("Carla Troca.jpg", colorOf(3)),
    ]);

    // "Trocar aluno" aberto: a foto sai das prontas até a pessoa decidir.
    const line = row(page, "Ana Troca.jpg");
    await line.getByRole("button", { name: "Trocar aluno" }).click();
    await expect(page.getByText("1 foto pronta, 1 esperando você.")).toBeVisible();
    await line.getByRole("button", { name: "Manter este aluno" }).click();

    // Sem rede: duas sem resposta param o envio.
    await page.route(`**${photosUrl(academy.slug)}`, (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    await page.getByRole("button", { name: "Enviar 2 fotos" }).click();
    await expect(page.getByText("0 fotos enviadas. Faltam 2: o envio parou.")).toBeVisible();
    await line.getByRole("button", { name: "Trocar aluno" }).click();
    await line.getByLabel("Buscar o aluno da foto Ana Troca.jpg").fill("beto");
    await line.getByRole("button", { name: /^Beto Troca/ }).click();
    await expect(page.getByText("A foto Ana Troca.jpg pode ter ficado em Ana Troca")).toBeVisible();
    await page.unroute(`**${photosUrl(academy.slug)}`);

    // Sair pelo menu pergunta antes; "Cancelar" mantém a tela.
    page.once("dialog", (dialog) => void dialog.dismiss());
    await page.getByRole("link", { name: "Turmas" }).first().click();
    await expect(page.getByRole("button", { name: "Enviar 2 fotos" })).toBeVisible();

    // Sessão acabada: a tela guarda as fotos, e depois de entrar de novo o envio segue.
    const cookies = await context.cookies();
    await context.clearCookies();
    await page.getByRole("button", { name: "Enviar 2 fotos" }).click();
    await expect(page.getByText("Entrar de novo (abre outra aba)")).toBeVisible();
    await context.addCookies(cookies);
    await page.getByRole("button", { name: "Enviar 2 fotos" }).click();
    await expect(page.getByText("2 fotos enviadas.")).toBeVisible();
    await expectColor(owner, beto, colorOf(1));
    await expectColor(owner, carla, colorOf(3));
    expect(await photoPath(owner, ana)).toBeNull();
  });

  test("a foto que outra pessoa enviou com a tela aberta não é trocada sem querer", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Regra do servidor: basta no computador.");
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
    const [ana] = (await addStudents(owner, academy.academyId, [{ name: "Ana Dupla" }])) as [
      string,
    ];
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(photosUrl(academy.slug));
    await chooseFiles(page, [await photo("Ana Dupla.jpg", colorOf(1))]);
    await expect(page.getByRole("button", { name: "Enviar 1 foto" })).toBeVisible();

    const other = `${academy.academyId}/${ana}/${crypto.randomUUID()}.jpg`;
    const { buffer } = await photo("x.jpg", colorOf(9));
    expect(
      (
        await owner.storage
          .from("student-photos")
          .upload(other, buffer, { contentType: "image/jpeg" })
      ).error,
    ).toBeNull();
    expect(
      (await owner.rpc("set_student_photo", { p_student_id: ana, p_path: other })).error,
    ).toBeNull();

    await page.getByRole("button", { name: "Enviar 1 foto" }).click();
    await expect(page.getByText("0 fotos enviadas. Falta 1:")).toBeVisible();
    expect(await photoPath(owner, ana)).toBe(other);
    await row(page, "Ana Dupla.jpg").getByLabel("Já tem foto. Trocar por esta.").check();
    await page.getByRole("button", { name: "Enviar 1 foto" }).click();
    await expect(page.getByText("1 foto enviada.", { exact: true })).toBeVisible();
    await expectColor(owner, ana, colorOf(1));
  });

  test("o professor abre, o financeiro não, e a academia suspensa só vê o aviso", async ({
    page,
  }) => {
    await loginAs(page, DEMO.instructor);
    await page.goto(photosUrl("academia-demo"));
    await expect(page.getByRole("heading", { level: 1, name: "Enviar fotos" })).toBeVisible();

    await loginAs(page, DEMO.financial);
    await page.goto(`${DEMO_BASE}/students`);
    await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Enviar fotos" })).toHaveCount(0);
    await page.goto(photosUrl("academia-demo"));
    await expectNotFound(page);

    const academy = await createPilotAcademy(uniqueSuffix());
    try {
      await suspendAcademy(academy.academyId);
      await loginAs(page, academy.ownerEmail, PASSWORD);
      await page.goto(photosUrl(academy.slug));
      await expect(page.getByText("Academia suspensa: nada pode ser salvo.")).toBeVisible();
      await expect(page.getByLabel(/^Escolher/)).toHaveCount(0);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});
