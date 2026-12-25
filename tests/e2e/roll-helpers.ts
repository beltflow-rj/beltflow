import { expect, type Locator, type Page } from "@playwright/test";

import type { AttendanceStatus } from "@/lib/classes/domain";

import type { BillingAcademy } from "./billing-helpers";
import type { Client } from "./certificates-helpers";
import { PASSWORD, supabaseAs, todayInAcademy } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";

// Sprint 16 — apoio dos testes da chamada com o sinal ruim (roll-offline.spec.ts). Academia
// descartável, com uma turma de oito alunos, feita pela API como o app faz: a Academia Demo fica de
// fora, e cada teste abre a própria aula de hoje.

const none = null as unknown as string;
const noNumber = null as unknown as number;

/** Os alunos da turma, na ordem da lista. */
export const ROLL_NAMES = ["Ana", "Bia", "Caio", "Davi", "Elis", "Fábio", "Gina", "Hugo"] as const;
export type RollName = (typeof ROLL_NAMES)[number];

export type RollAcademy = BillingAcademy & {
  owner: Client;
  classId: string;
  /** O id de cada aluno, pelo primeiro nome. */
  ids: Record<RollName, string>;
};

/** O dado da resposta da API; com erro, o teste para nele. */
function ok<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  expect(error, error?.message).toBeNull();
  return data!;
}

export async function createRollAcademy(id: string): Promise<RollAcademy> {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const classId = ok(
    await owner.rpc("save_class", {
      p_academy_id: academy.academyId,
      p_class_id: none,
      p_name: "Adulto Noite",
      p_audience: "all",
      p_min_age: noNumber,
      p_max_age: noNumber,
      p_default_instructor_id: none,
      p_capacity: noNumber,
      p_schedules: [],
    }),
  );
  const ids: Partial<Record<RollName, string>> = {};
  const roll = { ...academy, owner, classId };
  for (const name of ROLL_NAMES) ids[name] = await enrollStudent(roll, name);
  return { ...roll, ids: ids as Record<RollName, string> };
}

/** Cadastra um aluno e o matricula na turma, sem passar pela tela da chamada. Devolve o id dele. */
export async function enrollStudent(
  { owner, academyId, classId }: Pick<RollAcademy, "owner" | "academyId" | "classId">,
  name: string,
): Promise<string> {
  const id = ok(
    await owner.rpc("create_student", {
      p_academy_id: academyId,
      p_full_name: `${name} Sinal (fictício)`,
      p_birth_date: "1995-05-20",
      p_email: none,
      p_phone: none,
      p_status: "active",
      p_enrolled_on: todayInAcademy(),
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    }),
  );
  ok(await owner.rpc("enroll_student", { p_class_id: classId, p_student_id: id }));
  return id;
}

/** Tira o aluno das chamadas dos outros testes. */
export async function archiveStudent({ owner }: RollAcademy, id: string) {
  const { error } = await owner.rpc("set_student_archived", { p_student_id: id, p_archived: true });
  expect(error, error?.message).toBeNull();
}

/** Muda a situação do aluno: inativo, ele sai das chamadas em que não tem marcação. */
export async function setStudentStatus(
  { owner, ids }: RollAcademy,
  name: RollName,
  status: "active" | "inactive",
) {
  const { error } = await owner.rpc("change_student_status", {
    p_student_id: ids[name],
    p_to: status,
    p_reason: "Motivo fictício (E2E)",
  });
  expect(error, error?.message).toBeNull();
}

/** Abre a aula de hoje às `start` e devolve o id dela e o endereço da chamada. */
export async function openRollToday({ owner, slug, classId }: RollAcademy, start: string) {
  const sessionId = ok(
    await owner.rpc("open_session", {
      p_class_id: classId,
      p_schedule_id: none,
      p_session_date: todayInAcademy(),
      p_start_time: start,
      p_duration_minutes: 60,
    }),
  );
  return { sessionId, path: `/app/${slug}/attendance/${sessionId}` };
}

/** O que o banco tem da chamada: a marcação de cada aluno, pelo primeiro nome. */
export async function recordedMarks({ owner, ids }: RollAcademy, sessionId: string) {
  const rows = ok(
    await owner.from("attendance").select("student_id, status").eq("session_id", sessionId),
  );
  const nameOf = (id: string) => ROLL_NAMES.find((name) => ids[name] === id)!;
  return Object.fromEntries(rows.map((row) => [nameOf(row.student_id), row.status]));
}

/** Outra pessoa marca o aluno (null: tira a marcação), sem passar por esta tela. */
export async function markElsewhere(
  { owner, ids }: RollAcademy,
  sessionId: string,
  name: RollName,
  status: AttendanceStatus | null,
) {
  ok(
    await owner.rpc("record_attendance", {
      p_session_id: sessionId,
      p_entries: [{ student_id: ids[name], status }],
    }),
  );
}

/** Uma marcação como vai ao servidor (roll-send.ts). */
export type SentMark = {
  studentId: string;
  status: AttendanceStatus | null;
  tabId: string;
  seq: number;
};

/**
 * "up": passa. "down": falha na hora. "stuck": ninguém responde, até a requisição ser cortada. "lost":
 * chega ao servidor, e a resposta se perde. "held": espera o teste decidir (release).
 */
type Link = "up" | "down" | "stuck" | "lost" | "held";

/**
 * O caminho próprio das marcações da chamada (<chamada>/marks: o POST grava, o GET lê) nas mãos do
 * teste. O resto da página continua com conexão, e o navegador se diz conectado: é o Wi-Fi ligado, sem
 * internet.
 */
export async function rollNetwork(page: Page, rollPath: string) {
  const network = {
    /** As marcações de cada POST, na ordem, também as que não chegaram ao servidor. */
    sent: [] as SentMark[][],
    /** O corpo de cada POST, como saiu do navegador. */
    bodies: [] as unknown[],
    /** Quantas leituras a tela pediu. */
    reads: 0,
    /** Muda as gravações e as leituras; com um valor só, as duas. */
    set(saves: Link, reads: Link = saves) {
      links = { saves, reads };
    },
    /** O que esperava ("held") passa ou falha agora. */
    release(link: "up" | "down") {
      for (const decide of held.splice(0)) decide(link);
    },
  };
  let links: { saves: Link; reads: Link } = { saves: "up", reads: "up" };
  const held: ((link: Link) => void)[] = [];
  await page.route(
    (url) => url.pathname === `${rollPath}/marks`,
    async (route) => {
      const request = route.request();
      const save = request.method() === "POST";
      if (save) {
        const body = request.postDataJSON() as { entries: SentMark[] };
        network.bodies.push(body);
        network.sent.push(body.entries);
      } else network.reads += 1;
      let link = save ? links.saves : links.reads;
      if (link === "held") link = await new Promise<Link>((resolve) => held.push(resolve));
      if (link === "stuck") return;
      if (link === "lost") await route.fetch();
      // A página pode ter saído ou cortado a requisição no meio.
      await (link === "up" ? route.continue() : route.abort("internetdisconnected")).catch(
        () => {},
      );
    },
  );
  return network;
}

/** A linha do aluno na lista principal. */
export function rollRow(page: Page, name: RollName): Locator {
  return page
    .getByRole("region", { name: "Alunos da turma" })
    .getByRole("listitem")
    .filter({ hasText: `${name} Sinal (fictício)` });
}

/** O botão Presente, Falta ou Justificada do aluno. */
export function markButton(page: Page, name: RollName, label: string): Locator {
  return rollRow(page, name).getByRole("button", { name: label, exact: true });
}
