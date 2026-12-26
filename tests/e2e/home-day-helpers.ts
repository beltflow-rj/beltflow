import { expect, type Locator, type Page } from "@playwright/test";

import { addMinutesHHMM } from "./helpers";
import { gridClass, type GridClass, type RollAcademy } from "./missed-rolls-helpers";
import { ok } from "./new-student-helpers";
import { psql } from "./site-helpers";

// Sprint 18, parte A — apoio do E2E da Visão geral e das Ações no dia a dia (home-day.spec.ts). Academias
// descartáveis, com dados inventados (createRollAcademy): a Academia Demo fica de fora.

const none = null as unknown as string;

/** Aluno adulto, com telefone. `on`: a data da matrícula na turma. Devolve o id. */
export async function addStudent(
  { owner, academyId }: RollAcademy,
  name: string,
  {
    status = "active",
    phone = "21977776666",
    birthDate = "1995-05-20",
  }: { status?: "active" | "experimental"; phone?: string; birthDate?: string } = {},
): Promise<string> {
  return ok(
    await owner.rpc("create_student", {
      p_academy_id: academyId,
      p_full_name: name,
      p_birth_date: birthDate,
      p_email: none,
      p_phone: phone,
      p_status: status,
      p_enrolled_on: none,
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    }),
  );
}

export async function enroll({ owner }: RollAcademy, grid: GridClass, studentId: string) {
  return ok(
    await owner.rpc("enroll_student", {
      p_class_id: grid.id,
      p_student_id: studentId,
      p_starts_on: none,
    }),
  );
}

/** Um aviso "Sem treinar" aberto, como a rodada abriria, e a rodada parada por 10 minutos para não o fechar. */
export function openAlert({ academyId }: RollAcademy, studentId: string, days = 9): string {
  return psql(
    `update public.alert_settings set last_refreshed_at = now() where academy_id = '${academyId}';
     insert into public.alerts
       (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, status, opened_at, details)
     values ('${academyId}', 'absence_short', 'student', '${studentId}', '${studentId}',
       'absence_short:${studentId}:' || md5(random()::text), 'open', now() - interval '2 days',
       jsonb_build_object('last_present_on', current_date - ${days}))
     returning id`,
  )
    .split(/\r?\n/)
    .find((line) => /^[0-9a-f-]{36}$/.test(line))!;
}

/** Como o aviso está no banco: a situação e em quantos dias ele volta. */
export function alertRow(alertId: string): { status: string; days: number | null } {
  const [status = "", days = ""] = psql(
    `select status || '|' || coalesce((snoozed_until - (now() at time zone 'America/Sao_Paulo')::date)::text, '')
       from public.alerts where id = '${alertId}'`,
  ).split("|");
  return { status, days: days === "" ? null : Number(days) };
}

/** A hora local ("HH:MM") de daqui a `minutes`, no fuso; null se cair em outro dia. */
export function timeIn(minutes: number, timeZone = "America/Sao_Paulo"): string | null {
  const at = (offset: number) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" })
      .format(new Date(Date.now() + offset * 60_000))
      .split(" ") as [string, string];
  const [today] = at(0);
  const [day, time] = at(minutes);
  return day === today ? time : null;
}

/** Turma com aula hoje, que começa daqui a `minutes` (ou começou, se negativo). null perto da meia-noite. */
export async function classAt(
  academy: RollAcademy,
  name: string,
  minutes: number,
): Promise<{ grid: GridClass; start: string; end: string } | null> {
  const start = timeIn(minutes);
  if (!start) return null;
  const grid = await gridClass(academy, name, { 0: start });
  return { grid, start, end: addMinutesHHMM(start, 60) };
}

/** O cartão de destaque da Visão geral. */
export const highlight = (page: Page): Locator => page.locator('[data-slot="highlight-card"]');

/** O número de "Ações" no menu; 0 quando não há aviso. */
export async function menuCount(nav: Locator): Promise<number> {
  const label = await nav.getByRole("link", { name: /^Ações/ }).textContent();
  return Number(/\d+/.exec(label ?? "")?.[0] ?? 0);
}

/** Inteiro na primeira tela, sem rolar, com `spare` pixels de sobra embaixo. */
export async function expectOnFirstScreen(page: Page, target: Locator, spare = 0) {
  await expect(target).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = (await target.boundingBox())!;
  expect(box.y + box.height + spare).toBeLessThanOrEqual(page.viewportSize()!.height);
}
