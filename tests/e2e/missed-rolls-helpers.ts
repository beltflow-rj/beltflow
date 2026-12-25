import { expect, type Page } from "@playwright/test";

import { type BillingAcademy, confirmedAccount } from "./billing-helpers";
import type { Client } from "./certificates-helpers";
import {
  addDaysIso,
  hhmmInAcademy,
  PASSWORD,
  supabaseAs,
  todayInAcademy,
  weekdayOfIso,
} from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";
import { psql } from "./site-helpers";

// Sprint 15, parte A — apoio do E2E das aulas sem chamada (missed-rolls.spec.ts). Academia descartável, com a grade e
// as aulas dela. O banco carimba a criação com "agora", e o teste precisa do que já passou: as datas de criação recuam
// pelo psql, sempre só nas linhas da academia criada aqui. A Academia Demo fica de fora.

const none = null as unknown as string;
const noNumber = null as unknown as number;

export const attendanceUrl = (slug: string) => `/app/${slug}/attendance`;
/** O dia (AAAA-MM-DD) de `ago` dias atrás na academia. */
export const daysAgo = (ago: number) => addDaysIso(todayInAcademy(), -ago);

export type RollAcademy = BillingAcademy & { owner: Client };
/** Turma da grade; `schedules` traz o id do horário de cada dia, contado para trás a partir de hoje. */
export type GridClass = { id: string; name: string; schedules: Record<number, string> };

function ok<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

export async function createRollAcademy(id: string): Promise<RollAcademy> {
  const academy = await createPilotAcademy(id);
  return { ...academy, owner: await supabaseAs(academy.ownerEmail, PASSWORD) };
}

/** Uma conta na equipe, convidada pelo dono: nova ou, com `existing`, a de quem já usa o app. Devolve o e-mail. */
export async function addMember(
  { owner, academyId, slug }: RollAcademy,
  role: "instructor" | "financial",
  existing?: string,
): Promise<string> {
  const email = existing ?? `${role}-${slug}@beltflow.test`;
  const invite = ok(
    await owner.rpc("create_invitation", { p_academy_id: academyId, p_email: email, p_role: role }),
  );
  if (!existing) await confirmedAccount(email, `Equipe ${role} (fictícia)`);
  const member = await supabaseAs(email, PASSWORD);
  ok(await member.rpc("accept_invitation", { p_token: invite }));
  return email;
}

/** Grava a grade da turma (nova, ou a de `classId`): uma aula em cada dia pedido, e nenhuma outra. */
async function saveGrid(
  { owner, academyId }: RollAcademy,
  name: string,
  days: Record<number, string>,
  { classId = none, instructorId = none, minutes = 60 } = {},
): Promise<GridClass> {
  const weekday = (ago: string) => weekdayOfIso(daysAgo(Number(ago)));
  const id = ok(
    await owner.rpc("save_class", {
      p_academy_id: academyId,
      p_class_id: classId,
      p_name: name,
      p_audience: "all",
      p_min_age: noNumber,
      p_max_age: noNumber,
      p_default_instructor_id: instructorId,
      p_capacity: noNumber,
      p_schedules: Object.entries(days).map(([ago, startsAt]) => ({
        weekday: weekday(ago),
        starts_at: startsAt,
        duration_minutes: minutes,
      })),
    }),
  );
  const rows = ok(
    await owner.from("class_schedules").select("id, weekday").eq("class_id", id).eq("active", true),
  );
  const schedules = Object.fromEntries(
    Object.keys(days).map((ago) => [ago, rows.find((r) => r.weekday === weekday(ago))!.id]),
  );
  return { id, name, schedules };
}

/**
 * Turma com uma aula (de 1 hora, ou de `minutes`) em cada dia pedido (`{ 1: "07:00" }`: ontem às 07:00), como se a grade
 * existisse há 60 dias. No máximo 7 dias seguidos: a grade é da semana, e quem tem aula hoje também teve há 7 dias.
 */
export async function gridClass(
  academy: RollAcademy,
  name: string,
  days: Record<number, string>,
  { instructorName, minutes }: { instructorName?: string; minutes?: number } = {},
): Promise<GridClass> {
  const instructorId = instructorName
    ? ok(
        await academy.owner.rpc("save_instructor", {
          p_academy_id: academy.academyId,
          p_instructor_id: none,
          p_membership_id: none,
          p_full_name: instructorName,
          p_belt: "black",
          p_degree: 0,
          p_active: true,
        }),
      )
    : none;
  const grid = await saveGrid(academy, name, days, { instructorId, minutes });
  psql(
    `update public.class_schedules set created_at = now() - interval '60 days'
      where class_id = '${grid.id}' and academy_id = '${academy.academyId}'`,
  );
  return grid;
}

/** Passa todas as aulas da turma para outra hora, como em "Editar turma". Uma hora que já foi dela volta à grade. */
export function moveClass(academy: RollAcademy, grid: GridClass, startsAt: string) {
  const days = Object.fromEntries(Object.keys(grid.schedules).map((ago) => [ago, startsAt]));
  return saveGrid(academy, grid.name, days, { classId: grid.id });
}

/**
 * Como se a turma tivesse mudado de hora (moveClass) às `time` de `ago` dias atrás, e não agora: a hora que entrou e a que
 * saiu ficam com esse carimbo. O gatilho de updated_at poria o de agora, e por isso não roda aqui.
 */
export function movedAt({ academyId }: RollAcademy, grid: GridClass, ago: number, time: string) {
  const moment = `'${daysAgo(ago)} ${time}'::timestamp at time zone 'America/Sao_Paulo'`;
  psql(
    `begin;
     set local session_replication_role = replica;
     update public.class_schedules
        set updated_at = ${moment}, created_at = case when active then ${moment} else created_at end
      where class_id = '${grid.id}' and academy_id = '${academyId}';
     commit;`,
  );
}

/** Abre pela API, como o app, a chamada de um horário da grade. Devolve o id da aula. */
export async function openRoll(client: Client, grid: GridClass, ago: number): Promise<string> {
  return ok(
    await client.rpc("open_session", {
      p_class_id: grid.id,
      p_schedule_id: grid.schedules[ago]!,
      p_session_date: daysAgo(ago),
      p_start_time: none,
      p_duration_minutes: noNumber,
    }),
  );
}

export async function closeRoll(client: Client, sessionId: string) {
  const { error } = await client.rpc("close_session", { p_session_id: sessionId });
  expect(error, error?.message).toBeNull();
}

/** A chamada de um horário da grade, aberta e fechada. */
export async function takeRoll(client: Client, grid: GridClass, ago: number) {
  await closeRoll(client, await openRoll(client, grid, ago));
}

/** Registra agora, e fecha, uma aula extra de `ago` dias atrás (0: hoje). Devolve o id. */
export async function recordExtra(
  { owner }: RollAcademy,
  grid: GridClass,
  ago: number,
  { at = "05:00", minutes = 30 } = {},
) {
  const id = ok(
    await owner.rpc("open_session", {
      p_class_id: grid.id,
      p_schedule_id: none,
      p_session_date: daysAgo(ago),
      p_start_time: at,
      p_duration_minutes: minutes,
    }),
  );
  await closeRoll(owner, id);
  return id;
}

/** Como se a chamada tivesse sido aberta há 30 dias, e não agora. */
export function openedLongAgo({ academyId }: RollAcademy, sessionId: string) {
  psql(
    `update public.class_sessions set created_at = now() - interval '30 days'
      where id = '${sessionId}' and academy_id = '${academyId}'`,
  );
}

/** A academia já usa o app há um mês: as aulas sem chamada dos últimos 7 dias contam. */
export async function startedLongAgo(academy: RollAcademy, grid: GridClass) {
  openedLongAgo(academy, await recordExtra(academy, grid, 20));
}

/** As aulas de uma turma num dia: situação e motivo, como estão no banco. */
export async function sessionsOn(client: Client, grid: GridClass, ago: number) {
  return ok(
    await client
      .from("class_sessions")
      .select("status, cancel_reason")
      .eq("class_id", grid.id)
      .eq("session_date", daysAgo(ago)),
  );
}

/** As aulas de uma turma num dia, como foram abertas: a hora, a duração, se é extra e como estão. */
export async function openedOn(client: Client, grid: GridClass, ago: number) {
  const rows = ok(
    await client
      .from("class_sessions")
      .select("starts_at, duration_minutes, schedule_id, status, cancel_reason")
      .eq("class_id", grid.id)
      .eq("session_date", daysAgo(ago)),
  );
  return rows.map((row) => ({
    at: hhmmInAcademy(row.starts_at),
    minutes: row.duration_minutes,
    extra: row.schedule_id === null,
    status: row.status,
    reason: row.cancel_reason,
  }));
}

/** Segura os envios desta página, como um sinal fraco, até `answer` soltar o mais antigo ou derrubá-lo (`false`). */
export async function holdActions(page: Page) {
  const waiting: ((arrives: boolean) => void)[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.continue();
    const arrives = await new Promise<boolean>((resolve) => waiting.push(resolve));
    await (arrives ? route.continue() : route.abort()).catch(() => {});
  });
  return async function answer(arrives = true) {
    await expect.poll(() => waiting.length, { message: "nenhum envio esperando" }).toBe(1);
    waiting.shift()!(arrives);
  };
}
