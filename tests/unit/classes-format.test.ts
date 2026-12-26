import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  formatClassAudience,
  formatDateLong,
  formatDayHeading,
  formatMarkedDetail,
  formatPresentDetail,
  formatRollCount,
  formatRollTitle,
  formatScheduleSummary,
  formatStudentCount,
  formatTimeRange,
  sessionNotEndedText,
  sessionStartsText,
  slotStatusDetail,
} from "@/lib/classes/format";
import {
  attendancePath,
  classesPath,
  classPath,
  editClassPath,
  homePath,
  newClassPath,
  ROUTE_FILES,
  rollPath,
  studentPath,
} from "@/lib/classes/paths";

describe("datas", () => {
  it("formatDateLong", () => {
    expect(formatDateLong("2026-12-18")).toBe("sexta-feira, 18 de dezembro");
    expect(formatDateLong("2027-01-03")).toBe("domingo, 3 de janeiro");
    expect(() => formatDateLong("2026-02-30")).toThrow(RangeError);
  });

  it("formatDayHeading: hoje, ontem, outro dia e outro ano", () => {
    const today = "2026-12-18";
    expect(formatDayHeading(today, today)).toBe("Hoje, sexta-feira, 18 de dezembro");
    expect(formatDayHeading("2026-12-17", today)).toBe("Ontem, quinta-feira, 17 de dezembro");
    expect(formatDayHeading("2026-12-16", today)).toBe("Quarta-feira, 16 de dezembro");
    expect(formatDayHeading("2026-12-31", "2027-01-05")).toBe(
      "Quinta-feira, 31 de dezembro de 2026",
    );
    expect(formatDayHeading("2026-12-31", "2027-01-01")).toBe(
      "Ontem, quinta-feira, 31 de dezembro de 2026",
    );
  });
});

describe("grade e turma", () => {
  it("formatTimeRange", () => {
    expect(formatTimeRange("19:00", "20:30")).toBe("19:00–20:30");
  });

  it("formatRollTitle: a aula numa linha, com a data local sem o ano", () => {
    expect(formatRollTitle("Treino livre", "2026-12-18", "07:00", "08:00")).toBe(
      "Treino livre, 18/12, 07:00–08:00",
    );
    expect(formatRollTitle("Kids — 6 a 11 anos", "2027-01-05", "17:30", "18:30")).toBe(
      "Kids — 6 a 11 anos, 05/01, 17:30–18:30",
    );
    expect(() => formatRollTitle("Treino livre", "2026-02-30", "07:00", "08:00")).toThrow(
      RangeError,
    );
  });

  it("avisos de horário da chamada (só avisos, nunca bloqueiam)", () => {
    expect(sessionStartsText("19:00")).toBe("Esta aula começa às 19:00.");
    expect(sessionNotEndedText("20:30")).toBe("Esta aula ainda não terminou: vai até 20:30.");
  });

  it("formatScheduleSummary agrupa por horário, segunda primeiro e domingo por último", () => {
    const at = (weekday: number, startTime = "19:00", endTime = "20:30") => ({
      weekday,
      startTime,
      endTime,
    });
    expect(formatScheduleSummary([at(5), at(1), at(3)])).toBe("Seg, Qua e Sex, 19:00–20:30");
    expect(formatScheduleSummary([0, 1, 2, 3, 4, 5, 6].map((d) => at(d, "07:00", "08:00")))).toBe(
      "Todos os dias, 07:00–08:00",
    );
    expect(formatScheduleSummary([at(0), at(6)])).toBe("Sáb e Dom, 19:00–20:30");
    expect(
      formatScheduleSummary([
        at(2, "17:30", "18:30"),
        at(6, "10:00", "11:00"),
        at(4, "17:30", "18:30"),
      ]),
    ).toBe("Sáb, 10:00–11:00; Ter e Qui, 17:30–18:30");
    expect(formatScheduleSummary([at(1)])).toBe("Seg, 19:00–20:30");
    expect(formatScheduleSummary([])).toBe("Sem horários na grade");
  });

  it("formatClassAudience", () => {
    expect(formatClassAudience("kids", 6, 11)).toBe("Kids, 6 a 11 anos");
    expect(formatClassAudience("adults", 16, null)).toBe("Adultos, a partir de 16 anos");
    // Com idade marcada, a turma não é de todas as idades: só a idade.
    expect(formatClassAudience("all", 5, 12)).toBe("5 a 12 anos");
    expect(formatClassAudience("all", null, 5)).toBe("Até 5 anos");
    expect(formatClassAudience("all", 13, null)).toBe("A partir de 13 anos");
    expect(formatClassAudience("all", null, null)).toBe("Todas as idades");
  });

  it("contagens", () => {
    expect(formatStudentCount(0)).toBe("Nenhum aluno");
    expect(formatStudentCount(1)).toBe("1 aluno");
    expect(formatStudentCount(12)).toBe("12 alunos");
    expect(formatMarkedDetail(8, 12)).toBe("8 de 12 marcados");
    expect(formatMarkedDetail(0, 1)).toBe("0 de 1 marcado");
    expect(formatPresentDetail(0)).toBe("Nenhum presente");
    expect(formatPresentDetail(1)).toBe("1 presente");
    expect(formatPresentDetail(10)).toBe("10 presentes");
  });

  it("lista da chamada no card da Chamada: diz que é a chamada, não o total de matrículas", () => {
    expect(formatRollCount(0)).toBe("Nenhum aluno na chamada");
    expect(formatRollCount(1)).toBe("1 aluno na chamada");
    expect(formatRollCount(16)).toBe("16 alunos na chamada");
  });
});

describe("slotStatusDetail", () => {
  const counts = { markedOfRoll: 8, present: 10 };
  const slot = (
    status: "open" | "closed" | "cancelled" | null,
    withCounts = true,
  ): Parameters<typeof slotStatusDetail>[0] => ({
    session: status
      ? { status, cancelReason: status === "cancelled" ? "Chuva forte" : null }
      : null,
    enrolledCount: 12,
    counts: withCounts && status ? counts : null,
  });

  it("aberta, fechada, cancelada e não aberta", () => {
    expect(slotStatusDetail(slot("open"))).toBe("8 de 12 marcados");
    expect(slotStatusDetail(slot("closed"))).toBe("10 presentes");
    expect(slotStatusDetail(slot("cancelled"))).toBe("Chuva forte");
    expect(slotStatusDetail(slot(null))).toBeNull();
  });

  it("sem contagens (financeiro): só o motivo do cancelamento", () => {
    expect(slotStatusDetail(slot("open", false))).toBeNull();
    expect(slotStatusDetail(slot("closed", false))).toBeNull();
    expect(slotStatusDetail(slot("cancelled", false))).toBe("Chuva forte");
  });
});

describe("caminhos", () => {
  const slug = "academia-demo";
  const id = "aaaaaaaa-0000-4000-8000-000000000001";

  it("telas de turmas e chamada", () => {
    expect(homePath(slug)).toBe("/app/academia-demo");
    expect(classesPath(slug)).toBe("/app/academia-demo/classes");
    expect(newClassPath(slug)).toBe("/app/academia-demo/classes/new");
    expect(classPath(slug, id)).toBe(`/app/academia-demo/classes/${id}`);
    expect(editClassPath(slug, id)).toBe(`/app/academia-demo/classes/${id}/edit`);
    expect(attendancePath(slug)).toBe("/app/academia-demo/attendance");
    expect(attendancePath(slug, "2026-12-17")).toBe(
      "/app/academia-demo/attendance?date=2026-12-17",
    );
    expect(rollPath(slug, id)).toBe(`/app/academia-demo/attendance/${id}`);
    expect(studentPath(slug, id)).toBe(`/app/academia-demo/students/${id}`);
  });

  it("ROUTE_FILES batem com os caminhos (revalidatePath com rota errada não faz nada)", () => {
    const fill = (route: string) =>
      route.replace("[academySlug]", slug).replace(/\[[a-zA-Z]+\]$/, id);
    expect(fill(ROUTE_FILES.classPage)).toBe(classPath(slug, id));
    expect(fill(ROUTE_FILES.rollPage)).toBe(rollPath(slug, id));
    expect(fill(ROUTE_FILES.studentPage)).toBe(studentPath(slug, id));
    // A ficha do aluno já existe (Sprint 02); as páginas de turma e chamada nascem nesta sprint
    // exatamente em src/app/app/[academySlug]/classes/[classId] e .../attendance/[sessionId].
    expect(existsSync(join(process.cwd(), "src", "app", ROUTE_FILES.studentPage, "page.tsx"))).toBe(
      true,
    );
  });
});
