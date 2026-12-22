import { describe, expect, it } from "vitest";

import type { SessionStatus } from "@/lib/classes/domain";
import {
  buildRoll,
  enrollFromRollAllowed,
  inMainRoll,
  type RollMarkInput,
  type RollStudentInput,
  rollPermissions,
  type StatusChange,
  statusOn,
} from "@/lib/classes/roll";
import type { AcademyRole } from "@/lib/permissions/roles";
import { STUDENT_STATUSES, type StudentStatus } from "@/lib/students/domain";

const SESSION_DATE = "2026-12-18";

let next = 0;
function student(name: string, over: Partial<RollStudentInput> = {}): RollStudentInput {
  next += 1;
  return {
    id: `eeeeeeee-0000-4000-8000-${String(next).padStart(12, "0")}`,
    fullName: name,
    registrationNumber: next,
    birthDate: "1990-01-01",
    status: "active",
    archived: false,
    ...over,
  };
}

function mark(s: RollStudentInput, status: RollMarkInput["status"], dropIn = false): RollMarkInput {
  return { student: s, status, dropIn };
}

describe("buildRoll", () => {
  const ana = student("Ana");
  const bia = student("Bia", { status: "experimental" });
  const caio = student("Caio", { status: "on_leave" });
  const davi = student("Davi", { status: "inactive" });
  const eva = student("Eva", { archived: true });
  const fabio = student("Fábio");
  const gil = student("Gil");
  const hugo = student("Hugo", { status: "cancelled" });

  const roll = buildRoll({
    sessionDate: SESSION_DATE,
    // Ana aparece duas vezes: rematrícula no mesmo dia sobrepõe matrículas.
    enrolled: [fabio, ana, bia, caio, davi, eva, ana, hugo],
    marks: [
      mark(ana, "present"),
      mark(caio, "excused"),
      mark(gil, "present", true),
      mark(hugo, "absent"),
    ],
  });

  it("separa lista principal, afastados, avulsos e marcados que saíram depois", () => {
    expect(roll.main.map((s) => s.fullName)).toEqual(["Ana", "Bia", "Fábio"]);
    expect(roll.onLeave.map((s) => s.fullName)).toEqual(["Caio"]);
    expect(roll.dropIns.map((s) => s.fullName)).toEqual(["Gil"]);
    // Hugo foi cancelado depois da aula: a falta dele continua e pode ser corrigida.
    expect(roll.others.map((s) => s.fullName)).toEqual(["Hugo"]);
  });

  it("não inclui matriculado inativo ou arquivado sem marcação", () => {
    const everyone = [...roll.main, ...roll.onLeave, ...roll.dropIns, ...roll.others];
    expect(everyone.map((s) => s.fullName)).not.toContain("Davi");
    expect(everyone.map((s) => s.fullName)).not.toContain("Eva");
  });

  it("leva a marcação de cada aluno, com o avulso como está no banco", () => {
    // toStrictEqual: a marcação vai para o navegador só com o que a tela usa (sem recordedAt).
    expect(roll.main.find((s) => s.fullName === "Ana")?.mark).toStrictEqual({
      status: "present",
      dropIn: false,
    });
    expect(roll.main.find((s) => s.fullName === "Bia")?.mark).toBeNull();
    expect(roll.dropIns[0]?.mark?.dropIn).toBe(true);
    expect(roll.main.find((s) => s.fullName === "Bia")?.experimental).toBe(true);
    expect(roll.main.find((s) => s.fullName === "Ana")?.experimental).toBe(false);
  });

  it("conta as marcações de todos os grupos e quem da lista principal ficou sem marcação", () => {
    expect(roll.counts).toEqual({
      present: 2,
      absent: 1,
      excused: 1,
      marked: 4,
      rollSize: 3,
      unmarked: 2,
    });
  });

  it("quem se matriculou depois de marcado como avulso fica na lista principal", () => {
    const ivo = student("Ivo");
    const r = buildRoll({
      sessionDate: SESSION_DATE,
      enrolled: [ivo],
      marks: [mark(ivo, "present", true)],
    });
    expect(r.main.map((s) => [s.fullName, s.mark?.dropIn])).toEqual([["Ivo", true]]);
    expect(r.dropIns).toEqual([]);
  });

  it("marca menor de idade pela data da aula (aniversário de 18 anos no dia já conta)", () => {
    const r = buildRoll({
      sessionDate: SESSION_DATE,
      enrolled: [
        student("Menor", { birthDate: "2008-12-19" }),
        student("Fez 18 hoje", { birthDate: "2008-12-18" }),
        student("Criança", { birthDate: "2018-05-01" }),
      ],
      marks: [],
    });
    expect(Object.fromEntries(r.main.map((s) => [s.fullName, s.minor]))).toEqual({
      Criança: true,
      "Fez 18 hoje": false,
      Menor: true,
    });
  });

  it("não manda a data de nascimento para a tela", () => {
    expect(Object.keys(roll.main[0] ?? {}).sort()).toEqual(
      [
        "archived",
        "experimental",
        "fullName",
        "mark",
        "minor",
        "registrationNumber",
        "studentId",
        "studentStatus",
      ].sort(),
    );
  });

  it("ordena por nome sem diferenciar acento e desempata pela matrícula", () => {
    const r = buildRoll({
      sessionDate: SESSION_DATE,
      enrolled: [
        student("Érica", { registrationNumber: 9 }),
        student("erica", { registrationNumber: 2 }),
        student("Daniel"),
      ],
      marks: [],
    });
    expect(r.main.map((s) => s.fullName)).toEqual(["Daniel", "erica", "Érica"]);
    expect(r.main.slice(1).map((s) => s.registrationNumber)).toEqual([2, 9]);
  });
});

describe("situação na hora da aula (close_session: hoje E na hora da aula)", () => {
  const CLASS_START = "2026-12-10T22:00:00+00:00";
  const change = (from: StudentStatus | null, changedAt: string): StatusChange => ({
    from,
    changedAt,
  });

  it("statusOn: a primeira mudança a partir do começo da aula diz como o aluno estava nela", () => {
    // Afastado na aula; voltou no dia 17.
    expect(statusOn("active", [change("on_leave", "2026-12-17T12:00:00+00:00")], CLASS_START)).toBe(
      "on_leave",
    );
    // Duas mudanças depois da aula: vale a mais antiga delas.
    expect(
      statusOn(
        "active",
        [
          change("experimental", "2026-12-11T12:00:00+00:00"),
          change("on_leave", "2026-12-17T12:00:00+00:00"),
        ],
        CLASS_START,
      ),
    ).toBe("experimental");
    // Mudou antes da aula e nunca mais: a situação de hoje já valia nela.
    expect(statusOn("active", [change("on_leave", "2026-12-01T12:00:00+00:00")], CLASS_START)).toBe(
      "active",
    );
    expect(statusOn("active", undefined, CLASS_START)).toBe("active");
    expect(statusOn("active", [], CLASS_START)).toBe("active");
  });

  it("statusOn: no instante exato do começo, a mudança ainda não valia (changed_at < p_at no banco)", () => {
    // Os dois textos são o mesmo instante, escritos com fusos diferentes.
    expect(statusOn("active", [change("on_leave", "2026-12-10T19:00:00-03:00")], CLASS_START)).toBe(
      "on_leave",
    );
  });

  it("statusOn: aluno cadastrado depois da aula vale pela situação de hoje", () => {
    expect(statusOn("active", [change(null, "2026-12-15T12:00:00+00:00")], CLASS_START)).toBe(
      "active",
    );
  });

  it("inMainRoll: só quem treina hoje e treinava na hora da aula", () => {
    const main = STUDENT_STATUSES.flatMap((today) =>
      STUDENT_STATUSES.filter((onClass) => inMainRoll(today, onClass)).map(
        (onClass) => `${today}/${onClass}`,
      ),
    );
    expect(main.sort()).toEqual([
      "active/active",
      "active/experimental",
      "experimental/active",
      "experimental/experimental",
    ]);
  });

  it("buildRoll: quem voltou depois da aula fica em Afastados, sem contar como sem marcação; quem saiu depois não entra", () => {
    const names = (list: { fullName: string }[]) => list.map((s) => s.fullName);
    const back = { ...student("Volta Hoje"), statusOnClass: "on_leave" as const };
    const wasInactive = { ...student("Era Inativo"), statusOnClass: "inactive" as const };
    const left = {
      ...student("Saiu Hoje", { status: "inactive" }),
      statusOnClass: "active" as const,
    };
    const away = {
      ...student("Afastou Hoje", { status: "on_leave" }),
      statusOnClass: "active" as const,
    };
    const always = { ...student("Sempre"), statusOnClass: "active" as const };
    const r = buildRoll({
      sessionDate: SESSION_DATE,
      enrolled: [back, wasInactive, left, away, always],
      marks: [],
    });
    expect(names(r.main)).toEqual(["Sempre"]);
    expect(names(r.onLeave)).toEqual(["Afastou Hoje", "Era Inativo", "Volta Hoje"]);
    expect(names(r.others)).toEqual([]);
    expect(r.counts).toMatchObject({ rollSize: 1, unmarked: 1 });
  });

  it("buildRoll: a marcação de quem estava afastado na aula continua na linha dele", () => {
    const back = { ...student("Volta Hoje"), statusOnClass: "on_leave" as const };
    const r = buildRoll({
      sessionDate: SESSION_DATE,
      enrolled: [back],
      marks: [mark(back, "present")],
    });
    expect(r.onLeave.map((s) => [s.fullName, s.mark?.status])).toEqual([["Volta Hoje", "present"]]);
    expect(r.counts).toMatchObject({ present: 1, rollSize: 0, unmarked: 0 });
  });
});

describe("rollPermissions", () => {
  // Aula de 19:00 às 20:30 de sexta em São Paulo; prazo do professor até domingo 23:30Z.
  const base = { startsAt: "2026-12-18T22:00:00+00:00", durationMinutes: 90 };
  const at = (status: SessionStatus) => ({ ...base, status });
  const inWindow = new Date("2026-12-19T12:00:00Z");
  const afterWindow = new Date("2026-12-21T00:00:00Z");
  const perms = (role: AcademyRole, status: SessionStatus, now: Date) =>
    rollPermissions(role, at(status), now);

  it("aula aberta: tudo liberado para quem faz chamada (a tela confere se há marcação para cancelar)", () => {
    for (const role of ["owner", "admin", "instructor"] as const) {
      expect(perms(role, "open", inWindow)).toEqual({
        canEdit: true,
        canClose: true,
        canCancel: true,
        canReopen: false,
        canChangeInstructor: true,
        readOnlyReason: null,
      });
    }
  });

  it("fechada não fecha de novo, não cancela nem reabre, mas corrige", () => {
    expect(perms("instructor", "closed", inWindow)).toEqual({
      canEdit: true,
      canClose: false,
      canCancel: false,
      canReopen: false,
      canChangeInstructor: true,
      readOnlyReason: null,
    });
  });

  it("professor fora das 48 h: só leitura; dono e admin continuam", () => {
    expect(perms("instructor", "open", afterWindow)).toEqual({
      canEdit: false,
      canClose: false,
      canCancel: false,
      canReopen: false,
      canChangeInstructor: false,
      readOnlyReason: "correction_window_expired",
    });
    expect(perms("admin", "open", afterWindow).canEdit).toBe(true);
  });

  it("aula cancelada: a chamada é só leitura para todos, e dá para reabrir a aula", () => {
    for (const role of ["owner", "admin", "instructor"] as const) {
      expect(perms(role, "cancelled", inWindow)).toEqual({
        canEdit: false,
        canClose: false,
        canCancel: false,
        canReopen: true,
        canChangeInstructor: false,
        readOnlyReason: "cancelled",
      });
    }
  });

  it("reabrir a cancelada segue o prazo do cancelamento: o professor até 48 h, dono e admin sempre", () => {
    expect(perms("instructor", "cancelled", afterWindow).canReopen).toBe(false);
    expect(perms("owner", "cancelled", afterWindow).canReopen).toBe(true);
    expect(perms("admin", "cancelled", afterWindow).canReopen).toBe(true);
    // Só a cancelada reabre.
    expect(perms("owner", "closed", inWindow).canReopen).toBe(false);
  });

  it("financeiro: só leitura (e nem recebe a chamada pelo DAL)", () => {
    expect(perms("financial", "open", inWindow)).toMatchObject({
      canEdit: false,
      readOnlyReason: "forbidden",
    });
    expect(perms("financial", "cancelled", inWindow).canReopen).toBe(false);
  });
});

describe("enrollFromRollAllowed (pages-PAGES-01)", () => {
  const today = "2026-12-18";
  const open = {
    classArchived: false,
    sessionStatus: "open" as SessionStatus,
    sessionDate: today,
    today,
  };

  it("só quando matricular agora enche esta chamada", () => {
    for (const role of ["owner", "admin", "instructor"] as AcademyRole[]) {
      expect(enrollFromRollAllowed(role, open)).toBe(true);
      // Fechada hoje: quem entra hoje aparece na chamada de hoje (o dono ainda pode marcar).
      expect(enrollFromRollAllowed(role, { ...open, sessionStatus: "closed" })).toBe(true);
    }
    // O financeiro não matricula.
    expect(enrollFromRollAllowed("financial", open)).toBe(false);
    // Aula de outro dia: a matrícula vale a partir de hoje e nunca entra nesta chamada.
    expect(enrollFromRollAllowed("owner", { ...open, sessionDate: "2026-12-17" })).toBe(false);
    // Turma arquivada não recebe matrícula; aula cancelada não tem chamada.
    expect(enrollFromRollAllowed("owner", { ...open, classArchived: true })).toBe(false);
    expect(enrollFromRollAllowed("owner", { ...open, sessionStatus: "cancelled" })).toBe(false);
  });
});
