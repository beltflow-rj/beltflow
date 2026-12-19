import { describe, expect, it } from "vitest";

import {
  type AcademyRole,
  allowedStatusTargets,
  can,
  type StudentStatus,
} from "@/lib/permissions/roles";
import { STUDENT_STATUSES } from "@/lib/students/domain";

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

type Permission = keyof typeof can;

// Matriz esperada: seção 4 de docs/sprints/SPRINT_02_PLAN.md e papéis exigidos pelas RPCs
// (o db-mirror.test.ts confere o mesmo contra o SQL da migration). As permissões da Sprint 03
// (turmas e chamada) e a lista completa de can.* ficam em classes-permissions.test.ts.
const EXPECTED = {
  // "Cadastrar e editar aluno" e mudar status: create_student, update_student, change_student_status, set_student_photo.
  editStudents: ["owner", "admin", "instructor"],
  // "Ver e criar observações privadas": RLS de student_notes e add_student_note. O financeiro não lê.
  seeNotes: ["owner", "admin", "instructor"],
  // Fotos: políticas do bucket privado student-photos.
  seePhotos: ["owner", "admin", "instructor"],
  // "Cadastrar e editar responsável": create_guardian, update_guardian.
  editGuardians: ["owner", "admin", "instructor"],
  // "Arquivar aluno": set_student_archived.
  archiveStudents: ["owner", "admin"],
  // "Vincular e desvincular responsável e aluno": link_guardian, unlink_guardian.
  linkGuardians: ["owner", "admin"],
  // "Cadastrar e editar professor": save_instructor.
  manageInstructors: ["owner", "admin"],
  // "Configurações da academia": update_academy_settings.
  editSettings: ["owner", "admin"],
} satisfies Partial<Record<Permission, AcademyRole[]>>;

type Sprint02Permission = keyof typeof EXPECTED;
const SPRINT_02 = Object.keys(EXPECTED) as Sprint02Permission[];

describe("can.* (matriz da Sprint 02)", () => {
  it("todas as permissões da Sprint 02 continuam em can.*", () => {
    expect(Object.keys(can)).toEqual(expect.arrayContaining(SPRINT_02));
  });

  for (const permission of SPRINT_02) {
    for (const role of ROLES) {
      const expected = (EXPECTED[permission] as AcademyRole[]).includes(role);
      it(`${permission} → ${role}: ${expected ? "permitido" : "negado"}`, () => {
        expect(can[permission](role)).toBe(expected);
      });
    }
  }

  // Só as chaves da Sprint 02: da Sprint 04 em diante há permissões só do dono (graduação).
  it("dono e admin podem tudo da Sprint 02", () => {
    for (const permission of SPRINT_02) {
      expect(can[permission]("owner"), permission).toBe(true);
      expect(can[permission]("admin"), permission).toBe(true);
    }
  });

  // Na Sprint 03 o financeiro passou a ver só o percentual de frequência (D-S3-10),
  // conferido em classes-permissions.test.ts.
  it("o financeiro não escreve nada e não vê observações nem fotos", () => {
    for (const permission of SPRINT_02)
      expect(can[permission]("financial"), permission).toBe(false);
  });

  it("o professor cadastra e edita, mas não arquiva, não vincula, não gerencia professores nem configurações", () => {
    expect(can.editStudents("instructor")).toBe(true);
    expect(can.editGuardians("instructor")).toBe(true);
    expect(can.archiveStudents("instructor")).toBe(false);
    expect(can.linkGuardians("instructor")).toBe(false);
    expect(can.manageInstructors("instructor")).toBe(false);
    expect(can.editSettings("instructor")).toBe(false);
  });
});

// Espelho de change_student_status: quem muda, para onde, a partir de cada status.
const TARGETS: Record<AcademyRole, Record<StudentStatus, StudentStatus[]>> = {
  owner: {
    experimental: ["active", "on_leave", "inactive", "cancelled"],
    active: ["experimental", "on_leave", "inactive", "cancelled"],
    on_leave: ["experimental", "active", "inactive", "cancelled"],
    inactive: ["experimental", "active", "on_leave", "cancelled"],
    cancelled: ["experimental", "active", "on_leave", "inactive"],
  },
  admin: {
    experimental: ["active", "on_leave", "inactive", "cancelled"],
    active: ["experimental", "on_leave", "inactive", "cancelled"],
    on_leave: ["experimental", "active", "inactive", "cancelled"],
    inactive: ["experimental", "active", "on_leave", "cancelled"],
    cancelled: ["experimental", "active", "on_leave", "inactive"],
  },
  // O professor não cancela e não mexe em aluno cancelado (a RPC devolve "forbidden").
  instructor: {
    experimental: ["active", "on_leave", "inactive"],
    active: ["experimental", "on_leave", "inactive"],
    on_leave: ["experimental", "active", "inactive"],
    inactive: ["experimental", "active", "on_leave"],
    cancelled: [],
  },
  financial: {
    experimental: [],
    active: [],
    on_leave: [],
    inactive: [],
    cancelled: [],
  },
};

describe("allowedStatusTargets", () => {
  for (const role of ROLES) {
    for (const from of STUDENT_STATUSES) {
      const expected = TARGETS[role][from];
      it(`${role} com aluno ${from} → ${expected.length ? expected.join(", ") : "nenhum"}`, () => {
        expect(allowedStatusTargets(role, from)).toEqual(expected);
      });
    }
  }

  it("nunca oferece o status atual (a RPC recusa com status_unchanged)", () => {
    for (const role of ROLES) {
      for (const from of STUDENT_STATUSES)
        expect(allowedStatusTargets(role, from)).not.toContain(from);
    }
  });

  it("o professor nunca recebe cancelado e não tem opção quando o aluno já está cancelado", () => {
    for (const from of STUDENT_STATUSES)
      expect(allowedStatusTargets("instructor", from)).not.toContain("cancelled");
    expect(allowedStatusTargets("instructor", "cancelled")).toEqual([]);
  });

  it("o financeiro nunca muda status", () => {
    for (const from of STUDENT_STATUSES)
      expect(allowedStatusTargets("financial", from)).toEqual([]);
  });

  it("dono e admin podem levar o aluno para qualquer um dos outros quatro status", () => {
    for (const role of ["owner", "admin"] as const) {
      for (const from of STUDENT_STATUSES) {
        expect(allowedStatusTargets(role, from)).toEqual(
          STUDENT_STATUSES.filter((s) => s !== from),
        );
      }
    }
  });

  it("só oferece status quando o papel pode editar alunos", () => {
    for (const role of ROLES) {
      if (!can.editStudents(role)) {
        for (const from of STUDENT_STATUSES) expect(allowedStatusTargets(role, from)).toEqual([]);
      }
    }
  });
});
