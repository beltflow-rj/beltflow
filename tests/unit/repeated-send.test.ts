import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O envio repetido depois de uma resposta perdida, e o que ficou preso e chegou depois (Sprint 18a): o que o banco
// aceitaria duas vezes não entra em dobro. As cinco telas, com o envio preso de verdade: tests/e2e/long-forms.spec.ts.

const NOW = new Date("2027-02-16T18:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

type Row = Record<string, unknown> & { academy_id: string; created_at: string };
const bank = vi.hoisted(() => ({
  rows: [] as Row[],
  fails: false,
  reads: 0,
  urls: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      let rows = bank.rows.filter((r) => r.table === table);
      const query = {
        select: (columns: string) => (bank.urls.push(columns), query),
        eq: (column: string, value: unknown) => (
          bank.urls.push([column, value]),
          (rows = rows.filter((r) => r[column] === value)),
          query
        ),
        is: (column: string, value: unknown) => query.eq(column, value),
        gt: (column: string, value: string) => (
          (rows = rows.filter((r) => (r[column] as string) > value)),
          query
        ),
        order: () => query,
        limit: () => query,
        then: (done: (answer: unknown) => void) => {
          bank.reads += 1;
          done(
            bank.fails ? { data: null, error: { message: "fora" } } : { data: rows, error: null },
          );
        },
      };
      return query;
    },
  }),
}));

const { repeatedSend } = await import("@/lib/data/repeated-send");
const { findSentAnnouncement } = await import("@/lib/data/announcements");

const idle = { status: "idle" as const };
const lost = { status: "error" as const, unanswered: true as const };
const note = { student_id: "s1", body: "Chegou atrasado", author_id: "u1" };
const saved = (over: Partial<Row> = {}): Row => ({
  ...{ table: "student_notes", id: "n1", academy_id: "a", created_at: ago(5) },
  ...note,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(bank, { rows: [], fails: false, reads: 0, urls: [] });
});
afterEach(() => vi.useRealTimers());

describe("repeatedSend", () => {
  it("acha o igual de há pouco, e nada além dele", async () => {
    bank.rows = [saved()];
    expect(await repeatedSend("student_notes", "a", note, idle)).toBe("n1");
    for (const other of [
      saved({ body: "Chegou cedo" }),
      saved({ student_id: "s2" }),
      saved({ author_id: "u2" }),
      saved({ academy_id: "b" }),
      saved({ created_at: ago(31) }),
    ]) {
      bank.rows = [other];
      expect(await repeatedSend("student_notes", "a", note, idle)).toBeNull();
    }
  });

  it("vazio é diferente de preenchido", async () => {
    const row = { full_name: "Rita", belt: null, active: true };
    const rita = { table: "instructors", id: "p1", academy_id: "a", created_at: ago(1), ...row };
    bank.rows = [rita];
    expect(await repeatedSend("instructors", "a", row, idle)).toBe("p1");
    expect(await repeatedSend("instructors", "a", { ...row, belt: "black" }, idle)).toBeNull();
  });

  it("o texto e o nome não vão no endereço da consulta", async () => {
    await repeatedSend("student_notes", "a", note, idle);
    expect(JSON.stringify(bank.urls)).not.toContain(note.body);
  });

  it("depois de uma resposta perdida, espera um instante pelo primeiro envio, que pode estar chegando", async () => {
    const answer = repeatedSend("student_notes", "a", note, lost);
    await vi.advanceTimersByTimeAsync(500);
    bank.rows = [saved({ created_at: NOW.toISOString() })];
    await vi.advanceTimersByTimeAsync(500);
    expect(await answer).toBe("n1");
    // Num envio comum, ninguém espera.
    bank.rows = [];
    bank.reads = 0;
    expect(await repeatedSend("student_notes", "a", note, idle)).toBeNull();
    expect(bank.reads).toBe(1);
  });

  it("sem conseguir conferir, lança: quem chama não grava", async () => {
    bank.fails = true;
    await expect(repeatedSend("student_notes", "a", note, idle)).rejects.toThrow();
  });
});

describe("findSentAnnouncement", () => {
  const sent = { title: "Sem treino", body: "Feriado.", classIds: ["t1"], expiresOn: "2027-02-20" };
  const posted = (over: Partial<Row> = {}): Row => ({
    ...{ table: "announcements", id: "r1", academy_id: "a", created_by: "u1", created_at: ago(2) },
    ...{ title: sent.title, body: sent.body, expires_on: sent.expiresOn, withdrawn_at: null },
    announcement_classes: [{ class_id: "t1" }],
    ...over,
  });

  it("o mesmo recado para as mesmas turmas; para outra turma, ou o que foi tirado, não", async () => {
    bank.rows = [posted()];
    expect(await findSentAnnouncement("a", "u1", sent)).toBe("r1");
    expect(await findSentAnnouncement("a", "u1", { ...sent, classIds: ["t2"] })).toBeNull();
    expect(await findSentAnnouncement("a", "u1", { ...sent, classIds: [] })).toBeNull();
    expect(await findSentAnnouncement("b", "u1", sent)).toBeNull();
    bank.rows = [posted({ withdrawn_at: ago(1) })];
    expect(await findSentAnnouncement("a", "u1", sent)).toBeNull();
  });
});
