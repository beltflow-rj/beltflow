import { describe, expect, it } from "vitest";

import { SESSION_STATUSES, type SessionStatus } from "@/lib/classes/domain";
import {
  type AcademyRole,
  can,
  canChooseAttendancePeriod,
  canEditSession,
  type EditableSession,
} from "@/lib/permissions/roles";

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

type Permission = keyof typeof can;

// Permissões da Sprint 02 (testadas em students-permissions.test.ts).
const SPRINT_02: Permission[] = [
  "editStudents",
  "seeNotes",
  "seePhotos",
  "archiveStudents",
  "editGuardians",
  "linkGuardians",
  "manageInstructors",
  "editSettings",
];

// Matriz esperada da Sprint 03: seção 4 de docs/sprints/SPRINT_03_PLAN.md, decisões D-S3-2 e
// D-S3-10, e papéis exigidos pelas RPCs e pela RLS da migration 20261220000100_classes_attendance.sql.
const EXPECTED = {
  // "Criar e editar turma e grade": save_class, set_class_archived.
  manageClasses: ["owner", "admin"],
  // "Matricular e desmatricular aluno na turma" (D-S3-2): enroll_student, unenroll_student.
  manageEnrollments: ["owner", "admin", "instructor"],
  // Sprint 10c (D-10c-1): "A partir de" com data anterior a hoje, até 30 dias.
  backdateEnrollments: ["owner", "admin"],
  // "Abrir chamada, registrar presença e fechar" e "Cancelar sessão": open_session,
  // record_attendance, close_session, cancel_session, set_session_instructor.
  takeAttendance: ["owner", "admin", "instructor"],
  // Detalhe das presenças: RLS attendance_select. O financeiro não lê (D-S3-10).
  seeAttendanceDetails: ["owner", "admin", "instructor"],
  // "Ver frequência do aluno": student_attendance_summary, todos os papéis (D-S3-10).
  seeAttendanceRate: ["owner", "admin", "instructor", "financial"],
} satisfies Partial<Record<Permission, AcademyRole[]>>;

type Sprint03Permission = keyof typeof EXPECTED;

describe("can.* (matriz da Sprint 03)", () => {
  // O conjunto exato de can.* (com as chaves da Sprint 04) fica em graduation-permissions.test.ts.
  it("can tem todas as permissões da Sprint 02 e da Sprint 03", () => {
    expect(Object.keys(can)).toEqual(
      expect.arrayContaining([...SPRINT_02, ...Object.keys(EXPECTED)]),
    );
  });

  for (const permission of Object.keys(EXPECTED) as Sprint03Permission[]) {
    for (const role of ROLES) {
      const expected = (EXPECTED[permission] as AcademyRole[]).includes(role);
      it(`${permission} → ${role}: ${expected ? "permitido" : "negado"}`, () => {
        expect(can[permission](role)).toBe(expected);
      });
    }
  }

  it("dono e admin fazem tudo nas turmas e na chamada", () => {
    for (const permission of Object.keys(EXPECTED) as Sprint03Permission[]) {
      expect(can[permission]("owner")).toBe(true);
      expect(can[permission]("admin")).toBe(true);
    }
  });

  it("o professor matricula e faz a chamada, mas não cria nem edita turmas (D-S3-2)", () => {
    expect(can.manageEnrollments("instructor")).toBe(true);
    expect(can.takeAttendance("instructor")).toBe(true);
    expect(can.seeAttendanceDetails("instructor")).toBe(true);
    expect(can.manageClasses("instructor")).toBe(false);
  });

  it("o financeiro só vê o percentual de frequência, sem detalhe e sem escrever nada (D-S3-10)", () => {
    const allowed = (Object.keys(EXPECTED) as Sprint03Permission[]).filter((permission) =>
      can[permission]("financial"),
    );
    expect(allowed).toEqual(["seeAttendanceRate"]);
  });

  it("quem vê o detalhe das presenças também vê o percentual", () => {
    for (const role of ROLES) {
      if (can.seeAttendanceDetails(role)) expect(can.seeAttendanceRate(role)).toBe(true);
    }
  });
});

describe("canChooseAttendancePeriod (student_attendance_summary, D-S3-10)", () => {
  it("dono, admin e professor escolhem o período; o financeiro recebe só os últimos 30 dias", () => {
    expect(ROLES.filter((role) => canChooseAttendancePeriod(role))).toEqual([
      "owner",
      "admin",
      "instructor",
    ]);
    expect(canChooseAttendancePeriod("financial")).toBe(false);
  });

  it("com o período à escolha, as contagens viram detalhe: só escolhe quem já vê o detalhe", () => {
    for (const role of ROLES) {
      expect(canChooseAttendancePeriod(role), role).toBe(can.seeAttendanceDetails(role));
    }
  });
});

describe("canEditSession (janela de correção, D-S3-4)", () => {
  // Aula das 19:00 em São Paulo (22:00 UTC), 90 minutos: termina 23:30 UTC; o professor
  // mexe até 72 h depois do FIM, 21/12 às 23:30 UTC (inclusive).
  const session = (status: SessionStatus = "open"): EditableSession => ({
    startsAt: "2026-12-18T22:00:00Z",
    durationMinutes: 90,
    status,
  });
  const at = (iso: string) => new Date(iso);
  const windowEnd = "2026-12-21T23:30:00.000Z";

  it("professor: pode antes, durante e logo depois da aula", () => {
    expect(canEditSession("instructor", session(), at("2026-12-18T12:00:00Z"))).toBe(true);
    expect(canEditSession("instructor", session(), at("2026-12-18T22:00:00Z"))).toBe(true);
    expect(canEditSession("instructor", session(), at("2026-12-18T23:30:00Z"))).toBe(true);
    expect(canEditSession("instructor", session(), at("2026-12-19T10:00:00Z"))).toBe(true);
  });

  it("professor: pode exatamente 72 h depois do fim da aula", () => {
    expect(canEditSession("instructor", session(), at(windowEnd))).toBe(true);
  });

  it("professor: não pode um minuto (nem um milissegundo) depois", () => {
    expect(canEditSession("instructor", session(), at("2026-12-21T23:31:00.000Z"))).toBe(false);
    expect(canEditSession("instructor", session(), at("2026-12-21T23:30:00.001Z"))).toBe(false);
  });

  it("professor: as 72 h contam do fim, não do início da aula", () => {
    // 72 h depois do início (21/12 22:00 UTC) ainda está dentro da janela.
    expect(canEditSession("instructor", session(), at("2026-12-21T22:00:00Z"))).toBe(true);
    // Uma aula de 300 minutos estende a janela na mesma medida.
    const long = { ...session(), durationMinutes: 300 };
    expect(canEditSession("instructor", long, at("2026-12-22T03:00:00Z"))).toBe(true);
    expect(canEditSession("instructor", long, at("2026-12-22T03:01:00Z"))).toBe(false);
  });

  it("professor: a janela vale também para corrigir uma chamada já fechada", () => {
    expect(canEditSession("instructor", session("closed"), at(windowEnd))).toBe(true);
    expect(canEditSession("instructor", session("closed"), at("2026-12-21T23:31:00Z"))).toBe(false);
  });

  it("dono e admin corrigem a qualquer tempo, aberta ou fechada", () => {
    for (const role of ["owner", "admin"] as const) {
      for (const status of ["open", "closed"] as const) {
        expect(canEditSession(role, session(status), at("2026-12-21T23:31:00Z"))).toBe(true);
        expect(canEditSession(role, session(status), at("2027-12-18T00:00:00Z"))).toBe(true);
      }
    }
  });

  it("aula cancelada não aceita chamada de ninguém, nem dentro da janela", () => {
    for (const role of ROLES) {
      expect(canEditSession(role, session("cancelled"), at("2026-12-18T22:30:00Z"))).toBe(false);
    }
  });

  it("o financeiro nunca mexe na chamada", () => {
    for (const status of SESSION_STATUSES) {
      expect(canEditSession("financial", session(status), at("2026-12-18T22:30:00Z"))).toBe(false);
    }
  });

  it("só quem tem can.takeAttendance mexe na chamada", () => {
    for (const role of ROLES) {
      if (can.takeAttendance(role)) continue;
      for (const status of SESSION_STATUSES) {
        expect(canEditSession(role, session(status), at("2026-12-18T22:30:00Z"))).toBe(false);
      }
    }
  });

  it("aceita o início como Date ou como o texto do Supabase", () => {
    const fromSupabase = { ...session(), startsAt: "2026-12-18T22:00:00+00:00" };
    const fromDate = { ...session(), startsAt: new Date("2026-12-18T22:00:00Z") };
    for (const value of [fromSupabase, fromDate]) {
      expect(canEditSession("instructor", value, at(windowEnd))).toBe(true);
      expect(canEditSession("instructor", value, at("2026-12-21T23:31:00Z"))).toBe(false);
    }
  });

  it("sem `now`, usa o relógio atual", () => {
    const startingNow = { startsAt: new Date(), durationMinutes: 60, status: "open" as const };
    expect(canEditSession("instructor", startingNow)).toBe(true);
    const longAgo = {
      startsAt: "2020-01-06T22:00:00Z",
      durationMinutes: 60,
      status: "open" as const,
    };
    expect(canEditSession("instructor", longAgo)).toBe(false);
    expect(canEditSession("owner", longAgo)).toBe(true);
  });
});
