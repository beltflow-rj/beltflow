import { expect, type Locator, type Page } from "@playwright/test";

import { PORTAL_TERMS_VERSION } from "@/components/portal/terms";
import type { Database, Json } from "@/types/database";

import type { BillingAcademy } from "./billing-helpers";
import type { Client } from "./certificates-helpers";
import { PASSWORD, supabaseAs, todayInAcademy, waitForHydration } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";
import { psql } from "./site-helpers";

// Sprint 16 — apoio do E2E de Convidar para o portal (portal-invites.spec.ts). Cada teste cria a própria academia, com as
// pessoas dela pela API, como o app faz. Nomes, telefones e e-mails inventados.

const none = null as unknown as string;
const noNumber = null as unknown as number;

export const invitesUrl = (slug: string, tab?: string) =>
  `/app/${slug}/students/portal${tab ? `?class=${tab}` : ""}`;

export type InviteAcademy = BillingAcademy & {
  owner: Client;
  classes: { kids: string; adults: string };
};

/** O dado da resposta da API; com erro, o teste para nele. */
export function ok<T>({
  data,
  error,
}: {
  data: T;
  error: { message: string } | null;
}): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

export async function createInviteAcademy(id: string): Promise<InviteAcademy> {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const saveClass = async (name: string) =>
    ok(
      await owner.rpc("save_class", {
        p_academy_id: academy.academyId,
        p_class_id: none,
        p_name: name,
        p_audience: "all",
        p_min_age: noNumber,
        p_max_age: noNumber,
        p_default_instructor_id: none,
        p_capacity: noNumber,
        p_schedules: [],
      }),
    );
  return {
    ...academy,
    owner,
    classes: { kids: await saveClass("Infantil"), adults: await saveClass("Adulto Noite") },
  };
}

/** Aluno experimental (a criança ainda sem responsável não pode nascer ativa), matriculado nas turmas dadas. */
export async function addStudent(
  { owner, academyId }: InviteAcademy,
  name: string,
  {
    birthDate = "1992-08-14",
    email = null,
    phone = null,
    classes = [],
  }: {
    birthDate?: string;
    email?: string | null;
    phone?: string | null;
    classes?: string[];
  } = {},
): Promise<string> {
  const id = ok(
    await owner.rpc("create_student", {
      p_academy_id: academyId,
      p_full_name: name,
      p_birth_date: birthDate,
      p_email: email as string,
      p_phone: phone as string,
      p_status: "experimental",
      p_enrolled_on: todayInAcademy(),
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    }),
  );
  for (const classId of classes)
    ok(await owner.rpc("enroll_student", { p_class_id: classId, p_student_id: id }));
  return id;
}

/** Uma linha da planilha de alunos por item, pela função que a importação chama. Os ids, na mesma ordem. */
export async function importStudents(
  { owner, academyId }: InviteAcademy,
  rows: Json[],
): Promise<string[]> {
  const imported = ok(
    await owner.rpc("import_students", {
      p_academy_id: academyId,
      p_rows: rows,
      p_notice_version: "e2e-v1",
      p_commit: true,
    }),
  );
  return imported.map((row) => {
    expect(row.student_id, JSON.stringify(row)).toBeTruthy();
    return row.student_id;
  });
}

type Relationship = Database["public"]["Enums"]["guardian_relationship"];

/** Responsável legal dos alunos dados, cada um com o parentesco dele. */
export async function addGuardian(
  { owner, academyId }: InviteAcademy,
  name: string,
  { email = null, phone = null }: { email?: string | null; phone?: string | null },
  children: Record<string, Relationship>,
): Promise<string> {
  const id = ok(
    await owner.rpc("create_guardian", {
      p_academy_id: academyId,
      p_full_name: name,
      p_email: email as string,
      p_phone: phone as string,
    }),
  );
  for (const [studentId, relationship] of Object.entries(children)) {
    const { error } = await owner.rpc("link_guardian", {
      p_student_id: studentId,
      p_guardian_id: id,
      p_relationship: relationship,
      p_is_legal: true,
    });
    expect(error, error?.message).toBeNull();
  }
  return id;
}

/** O convite pela API, como outra pessoa da academia faria. Devolve o token. */
export async function inviteByApi(
  { owner, academyId }: InviteAcademy,
  kind: "student" | "guardian",
  id: string,
): Promise<string> {
  const [row] = ok(
    await owner.rpc("create_portal_invitation", {
      p_academy_id: academyId,
      p_kind: kind,
      p_target_id: id,
    }),
  );
  return row!.token;
}

/** O vínculo conferido pela API, com cada criança dada. */
export async function verifyByApi(
  { owner }: InviteAcademy,
  guardianId: string,
  studentIds: string[],
) {
  for (const studentId of studentIds) {
    const { error } = await owner.rpc("verify_guardian_link", {
      p_student_id: studentId,
      p_guardian_id: guardianId,
    });
    expect(error, error?.message).toBeNull();
  }
}

/** O convite aceito pela API, com a conta da pessoa já criada (confirmedAccount). */
export async function acceptByApi(email: string, token: string) {
  const account = await supabaseAs(email, PASSWORD);
  ok(
    await account.rpc("accept_portal_invitation", {
      p_token: token,
      p_terms_version: PORTAL_TERMS_VERSION,
    }),
  );
}

/** Os convites de uma pessoa no banco, do mais antigo ao mais novo: abertos (true) ou revogados. */
export async function invitationsOf(owner: Client, id: string): Promise<boolean[]> {
  const rows = ok(
    await owner
      .from("portal_invitations")
      .select("revoked_at")
      .or(`student_id.eq.${id},guardian_id.eq.${id}`)
      .order("created_at"),
  );
  return rows.map((row) => row.revoked_at === null);
}

/** Os 30 dias do convite aberto passaram. A data só muda por aqui, e só na academia do teste. */
export function expireInvitation(academyId: string, id: string) {
  psql(
    `update public.portal_invitations
     set created_at = now() - interval '32 days', expires_at = now() - interval '2 days'
     where academy_id = '${academyId}' and '${id}' in (student_id, guardian_id) and revoked_at is null;`,
  );
}

/**
 * Uma turma grande de adultos, os `invited` primeiros com o convite aberto. Direto no banco: pela API seriam 30 convites
 * por hora. O endereço do convite não serve a ninguém.
 */
export function manyAdults(academyId: string, { invited, others }: Record<string, number>) {
  psql(
    `insert into public.students (academy_id, full_name, search_name, birth_date, email, status, registration_number, enrolled_on, data_notice_version)
     select '${academyId}', 'Aluno Convidado ' || n, 'aluno convidado ' || n, date '1990-01-01',
            'convidado-' || n || '-${academyId}@beltflow.test', 'active', 1000 + n, current_date, 'v1'
     from generate_series(1, ${invited! + others!}) n;
     insert into public.portal_invitations (academy_id, kind, student_id, email, token_hash)
     select academy_id, 'student', id, email, encode(sha256(id::text::bytea), 'hex')
     from public.students where academy_id = '${academyId}' and registration_number between 1001 and ${1000 + invited!};`,
  );
}

/** Quais filhos o responsável tem com o vínculo conferido. */
export async function verifiedChildren(owner: Client, guardianId: string): Promise<string[]> {
  const rows = ok(
    await owner
      .from("student_guardians")
      .select("verified_at, students!inner(full_name)")
      .eq("guardian_id", guardianId),
  );
  return rows
    .filter((row) => row.verified_at !== null)
    .map((row) => row.students.full_name)
    .sort();
}

// ------------------------------------------------------------------------------ a tela
/**
 * O que não cabe na página: o texto que passa da caixa dele, da tela ou de quem corta o que sobra, e o botão que passa da
 * margem do cartão. A rolagem lateral não mostra isso: o cartão esconde o que passa dele, e a página parece caber.
 */
export async function cutText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cut: string[] = [];
    const texts = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      const parent = text.parentElement!;
      if (!text.textContent!.trim() || parent.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
      let edge = document.documentElement.clientWidth;
      let own = true;
      for (let box: Element | null = parent; box; box = box.parentElement) {
        const { display, overflowX } = getComputedStyle(box);
        if (display === "inline") continue;
        if (own || overflowX !== "visible")
          edge = Math.min(edge, box.getBoundingClientRect().right);
        own = false;
      }
      if (right > edge + 0.5) cut.push(text.textContent!.trim().slice(0, 60));
    }
    for (const card of document.querySelectorAll('main [data-slot="card-content"]')) {
      const edge =
        card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
      for (const control of card.querySelectorAll("button, a, input:not([type=hidden])"))
        if (control.getBoundingClientRect().right > edge + 0.5)
          cut.push(`fora da margem: ${control.textContent!.trim()}`);
    }
    return cut;
  });
}

/** O aviso cabe inteiro no miolo do cartão: o que passa da beira dele, para os lados ou para baixo, some. */
export async function expectInsideCard(page: Page, notice: Locator) {
  await expect(notice).toBeVisible();
  const box = (await notice.boundingBox())!;
  const content = (await page.locator('main [data-slot="card-content"]').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(content.x);
  expect(box.x + box.width).toBeLessThanOrEqual(content.x + content.width);
  expect(box.y + box.height).toBeLessThanOrEqual(content.y + content.height);
}

export const personCard = (page: Page, name: string) =>
  page.getByRole("listitem", { name, exact: true });

/** A pílula de uma turma. */
export const classPill = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Turmas" }).getByRole("link", { name });

/** O link criado, no cartão. */
export const readyLink = (scope: Locator) =>
  scope.getByRole("status").filter({ hasText: "Convite criado. Agora mande." });

/** O link criado para quem não tem cartão na turma aberta. */
export const looseLink = (page: Page, name: string) =>
  page.getByRole("status").filter({ hasText: `Convite de ${name} criado. Agora mande.` });

/** A próxima ação grava no servidor, e a resposta fica presa até alguém chamar o que isto devolve. */
export async function holdNextAnswer(page: Page): Promise<() => void> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route("**/students/portal**", async (route) => {
    if (held || !route.request().headers()["next-action"]) return route.fallback();
    held = true;
    const response = await route.fetch();
    await released;
    await route.fulfill({ response });
  });
  return release;
}

export async function press(scope: Locator, name: string | RegExp) {
  const button = scope.getByRole("button", { name });
  await waitForHydration(button);
  await button.click();
}

/** Toca em "Confirmar vínculo", confere a pergunta e responde "Sim, conferi". */
export async function verifyOn(card: Locator, trigger: string | RegExp, question: string) {
  await press(card, trigger);
  await expect(card.getByText(question)).toBeVisible();
  await card.getByRole("button", { name: "Sim, conferi" }).click();
}

/** Cria o convite pelo cartão e devolve a mensagem que apareceu, com o token do link. */
export async function createOn(card: Locator): Promise<{ message: string; token: string }> {
  await press(card, /^Criar convite/);
  const ready = readyLink(card);
  await expect(ready).toBeVisible();
  const message = await ready.locator("p", { hasText: "/invite/portal/" }).innerText();
  const token = /\/invite\/portal\/([A-Za-z0-9_-]{43})/.exec(message)?.[1];
  expect(token, "o link do convite não apareceu").toBeTruthy();
  return { message, token: token! };
}
