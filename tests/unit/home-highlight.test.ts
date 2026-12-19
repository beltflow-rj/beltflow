import { describe, expect, it } from "vitest";

import { homeGreeting, homeHighlight } from "@/app/app/[academySlug]/home-highlight";
import type { DaySlot } from "@/lib/data/attendance";
import type { AcademyRole } from "@/lib/permissions/roles";

const paths = {
  roll: (id: string) => `/app/a/attendance/${id}`,
  attendance: "/app/a/attendance",
  classes: "/app/a/classes",
  students: "/app/a/students",
  finance: "/app/a/finance",
};

const NOW = new Date("2026-12-19T15:00:00Z"); // 12:00 em São Paulo

function slot(
  name: string,
  startIso: string,
  startTime: string,
  overrides: Partial<DaySlot> = {},
): DaySlot {
  return {
    key: `schedule:${name}`,
    classId: `class-${name}`,
    className: name,
    classArchived: false,
    scheduleId: `schedule-${name}`,
    isExtra: false,
    date: "2026-12-19",
    startTime,
    endTime: "—",
    durationMinutes: 60,
    startsAt: startIso,
    instructor: null,
    session: null,
    enrolledCount: 10,
    counts: null,
    action: "open",
    ...overrides,
  };
}

const run = (role: AcademyRole, slots: DaySlot[], fullName = "Mestre Demo (teste)") =>
  homeHighlight({ role, fullName, slots, now: NOW, paths });

describe("homeGreeting", () => {
  it("chama de mestre o dono e o professor, pulando o título do próprio nome", () => {
    expect(homeGreeting("owner", "Mestre Demo (teste)")).toBe("Oss, mestre Demo!");
    expect(homeGreeting("instructor", "Júlia Braga")).toBe("Oss, mestre Júlia!");
  });
  it("chama pelo nome o admin e o financeiro", () => {
    expect(homeGreeting("admin", "Ana Lima")).toBe("Oss, Ana!");
    expect(homeGreeting("financial", "")).toBe("Oss!");
  });
});

describe("homeHighlight", () => {
  it("chamada aberta vem primeiro: continuar", () => {
    const open = slot("Kids", "2026-12-19T13:00:00Z", "10:00", {
      action: "continue",
      session: { id: "s1", status: "open", cancelReason: null },
    });
    const later = slot("Adulto", "2026-12-19T22:00:00Z", "19:00");
    const view = run("owner", [open, later]);
    expect(view.action).toEqual({
      kind: "link",
      href: "/app/a/attendance/s1",
      label: "Continuar chamada",
    });
    expect(view.description).toBe("A chamada de Kids das 10:00 está aberta.");
  });

  it("sem chamada aberta, a próxima aula de hoje para abrir (as que já acabaram ficam de fora)", () => {
    const past = slot("Manhã", "2026-12-19T10:00:00Z", "07:00");
    const next = slot("Adulto avançado", "2026-12-19T22:00:00Z", "19:00");
    const view = run("instructor", [past, next]);
    expect(view.action).toEqual({ kind: "open", slot: next });
    expect(view.description).toBe("Adulto avançado começa às 19:00.");
    expect(view.pose).toBe("guarda");
  });

  it("aula acontecendo agora", () => {
    const now = slot("Treino livre", "2026-12-19T14:30:00Z", "11:30", { endTime: "12:30" });
    expect(run("admin", [now]).description).toBe(
      "Treino livre está acontecendo agora, até as 12:30.",
    );
  });

  it("todas as aulas já passaram: leva à frequência", () => {
    const view = run("owner", [slot("Manhã", "2026-12-19T10:00:00Z", "07:00")]);
    expect(view.action).toEqual({
      kind: "link",
      href: paths.attendance,
      label: "Ver a frequência",
    });
    expect(view.description).toBe("A aula de hoje já passou. Confira como ficou a chamada.");
  });

  it("sem aula na grade: turmas para quem gerencia, alunos para o professor", () => {
    expect(run("owner", []).action).toEqual({
      kind: "link",
      href: paths.classes,
      label: "Ver turmas",
    });
    expect(run("instructor", []).action).toEqual({
      kind: "link",
      href: paths.students,
      label: "Ver alunos",
    });
  });

  it("o financeiro não faz chamada: o cartão leva às mensalidades, mesmo com aula por vir", () => {
    const view = run("financial", [
      slot("Adulto", "2026-12-19T22:00:00Z", "19:00", { action: "none" }),
    ]);
    expect(view.action).toEqual({ kind: "link", href: paths.finance, label: "Ver mensalidades" });
    expect(view.title).toBe("Oss, Demo!");
  });
});
