import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import {
  type AcademyRole,
  can,
  canRecordPayments,
  canApproveGraduation,
  canVoidGraduation,
  GRADUATION_APPROVE,
  MEMBER_PERMISSIONS,
  PAYMENTS_RECORD,
} from "@/lib/permissions/roles";

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

type Permission = keyof typeof can;

// O portão do papel das RPCs de aprovação nunca decide sozinho (seção 4 do plano da Sprint 04):
// o nome dele só pode aparecer em src/lib/permissions/roles.ts e no db-mirror. Por isso este
// arquivo o monta por partes, e o teste estático do fim confere o repositório.
const APPROVER_GATE = ["graduation", "Approver", "Role"].join("") as Permission;

// Permissões das sprints anteriores (testadas em students-permissions e classes-permissions).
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
const SPRINT_03: Permission[] = [
  "manageClasses",
  "manageEnrollments",
  "takeAttendance",
  "seeAttendanceDetails",
  "seeAttendanceRate",
];

// Matriz esperada da Sprint 04: seção 4 de docs/sprints/SPRINT_04_PLAN.md (D-S4-1, D-S4-2,
// D-S4-13) e papéis exigidos pelas RPCs e pela RLS da migration 20261221000100_graduation.sql.
const EXPECTED: Partial<Record<Permission, AcademyRole[]>> = {
  // Faixa, grau e trilha atuais: student_belts, os quatro papéis (D-S4-13).
  seeCurrentBelt: ["owner", "admin", "instructor", "financial"],
  // Elegibilidade e histórico: graduation_eligibility e a RLS das 4 tabelas. O financeiro não vê.
  seeGraduation: ["owner", "admin", "instructor"],
  // Critérios da academia: save_belt_system, só o dono (D-S4-2).
  manageGraduationRules: ["owner"],
  // Ligar "Aprova graduações": set_graduation_approver, só o dono (D-S4-2).
  grantGraduationApproval: ["owner"],
  // Portão do papel de confirm_starting_belt, approve_graduation e void_graduation.
  [APPROVER_GATE]: ["owner", "instructor"],
};
const SPRINT_04 = Object.keys(EXPECTED) as Permission[];
// Sprint 05 (financeiro), testadas em finance-domain.test.ts.
const SPRINT_05: Permission[] = ["seeFinance", "manageFinance"];
// Sprint 06a (certificados), testadas em certificates-actions-permissions.test.ts.
const SPRINT_06A: Permission[] = [
  "seeCertificates",
  "seeCertificateSettings",
  "editCertificateSettings",
];
// Sprint 06b (histórico de alterações), testada abaixo e no db-mirror.
const SPRINT_06B: Permission[] = ["seeAudit"];
// Sprint 07a (portal), testadas em portal-permissions.test.ts e no db-mirror.
const SPRINT_07A: Permission[] = ["managePortalAccess", "seePortalAccess", "verifyGuardianLink"];
const SPRINT_07B: Permission[] = [
  "seeLeads",
  "manageLeads",
  "deleteLead",
  "showOnSite",
  "publishSite",
];
/** Sprint 20a (o aplicativo da academia): testada em app-look-domain.test.ts e no db-mirror. */
const SPRINT_20A: Permission[] = ["approveAppLook"];
/** Sprint 08a (ações e resultados): a matriz fica em tests/unit/actions-permissions.test.ts. */
const SPRINT_08A: Permission[] = [
  "seeActions",
  "configureActions",
  "seeResults",
  "setContactOptOut",
];
/** Sprint 08b (campeonatos): espelho conferido no db-mirror (RPCs e RLS de championships). */
const SPRINT_08B: Permission[] = [
  "seeChampionships",
  "manageAcademyChampionships",
  "manageCompetitionEntries",
];
/** Sprint 09a (assinatura com a BeltFlow): testadas em billing-domain.test.ts e no db-mirror. */
const SPRINT_09A: Permission[] = ["seeAcademySubscription", "seeBillingBanner"];
/** Sprint 10a (pronto para o piloto): testadas em pilot-permissions.test.ts e no db-mirror. */
const SPRINT_10A: Permission[] = [
  "importStudents",
  "exportAcademyData",
  "sendSupportMessage",
  "seeOnboarding",
];
/** Sprint 10c (D-10c-1): matrícula retroativa, testada em classes-permissions.test.ts e no db-mirror. */
const SPRINT_10C: Permission[] = ["backdateEnrollments"];
/** Sprint 12 (D-S12-2): os números de antes, testada em reported-baseline.test.ts e no db-mirror. */
const SPRINT_12: Permission[] = ["editReportedBaseline"];
/** Sprint 14 (M2): o Mural, testada abaixo e no db-mirror. */
const SPRINT_14: Permission[] = ["manageAnnouncements", "seeAnnouncements"];
/** Sprint 15 (D-S15-3): "Ainda não vieram", testada em actions-permissions.test.ts (sem RPC no db-mirror). */
const SPRINT_15: Permission[] = ["seeNeverCame"];
/** Sprint 18: alunos para completar, testada em home-page.test.ts (sem RPC no db-mirror). */
const SPRINT_18: Permission[] = ["seeToComplete"];
/** Sprint 19b: dias sem aula, ausência combinada e as leituras novas, testada abaixo e no db-mirror. */
const SPRINT_19: Permission[] = [
  "manageNoClassDays",
  "managePlannedAbsence",
  "seeDayTrials",
  "seeAbsentAll",
  "grantPaymentRecording",
  "paymentRecorderRole",
];
/** Sprint 20b e 20c: avisos no celular e recado para o aluno. */
const SPRINT_20: Permission[] = ["manageNotices", "writeStudentMessages"];

describe("can.* (matriz da Sprint 04)", () => {
  it("can tem exatamente as permissões das Sprints 02, 03, 04, 05, 06a, 06b, 07a, 07b, 08a, 08b, 09a, 10a, 10c, 12, 14, 15, 18 e 19", () => {
    expect(Object.keys(can).sort()).toEqual(
      [
        ...SPRINT_02,
        ...SPRINT_03,
        ...SPRINT_04,
        ...SPRINT_05,
        ...SPRINT_06A,
        ...SPRINT_06B,
        ...SPRINT_07A,
        ...SPRINT_07B,
        ...SPRINT_20A,
        ...SPRINT_08A,
        ...SPRINT_08B,
        ...SPRINT_09A,
        ...SPRINT_10A,
        ...SPRINT_10C,
        ...SPRINT_12,
        ...SPRINT_14,
        ...SPRINT_15,
        ...SPRINT_18,
        ...SPRINT_19,
        ...SPRINT_20,
      ].sort(),
    );
  });

  it("dias da academia (19b): dia sem aula só dono e admin; o resto, também o professor; o financeiro, nada", () => {
    expect(ROLES.filter((role) => can.manageNoClassDays(role))).toEqual(["owner", "admin"]);
    for (const permission of ["managePlannedAbsence", "seeDayTrials", "seeAbsentAll"] as const)
      expect(
        ROLES.filter((role) => can[permission](role)),
        permission,
      ).toEqual(["owner", "admin", "instructor"]);
  });

  it("receber (19c): só o dono libera; o professor precisa da marca, e o administrador não recebe", () => {
    expect(ROLES.filter((role) => can.grantPaymentRecording(role))).toEqual(["owner"]);
    expect(ROLES.filter((role) => canRecordPayments(role, []))).toEqual(["owner", "financial"]);
    expect(ROLES.filter((role) => canRecordPayments(role, [PAYMENTS_RECORD]))).toEqual([
      "owner",
      "instructor",
      "financial",
    ]);
    // Ele continua sem o resto do Financeiro.
    expect(can.seeFinance("instructor") || can.manageFinance("instructor")).toBe(false);
  });

  it("campeonatos (08b): ver e atletas sem o financeiro; evento da academia só dono e admin", () => {
    expect(ROLES.filter((role) => can.seeChampionships(role))).toEqual([
      "owner",
      "admin",
      "instructor",
    ]);
    expect(ROLES.filter((role) => can.manageCompetitionEntries(role))).toEqual([
      "owner",
      "admin",
      "instructor",
    ]);
    expect(ROLES.filter((role) => can.manageAcademyChampionships(role))).toEqual([
      "owner",
      "admin",
    ]);
  });

  it("Mural (14): dono e admin escrevem; a equipe inteira lê (M2)", () => {
    expect(ROLES.filter((role) => can.manageAnnouncements(role))).toEqual(["owner", "admin"]);
    expect(ROLES.filter((role) => can.seeAnnouncements(role))).toEqual([...ROLES]);
  });

  it("seeAudit: só o dono (D-S6-4)", () => {
    expect(ROLES.filter((role) => can.seeAudit(role))).toEqual(["owner"]);
  });

  for (const permission of SPRINT_04) {
    for (const role of ROLES) {
      const expected = (EXPECTED[permission] ?? []).includes(role);
      const label = permission === APPROVER_GATE ? "portão do aprovador" : permission;
      it(`${label} → ${role}: ${expected ? "permitido" : "negado"}`, () => {
        expect(can[permission](role)).toBe(expected);
      });
    }
  }

  it("o financeiro vê só a faixa atual: nada de elegibilidade, critérios ou aprovação (D-S4-13)", () => {
    expect(SPRINT_04.filter((permission) => can[permission]("financial"))).toEqual([
      "seeCurrentBelt",
    ]);
  });

  it("o admin vê tudo da graduação, mas não muda critérios, não liga a marca e não aprova", () => {
    expect(can.seeGraduation("admin")).toBe(true);
    expect(can.seeCurrentBelt("admin")).toBe(true);
    expect(can.manageGraduationRules("admin")).toBe(false);
    expect(can.grantGraduationApproval("admin")).toBe(false);
    expect(can[APPROVER_GATE]("admin")).toBe(false);
  });

  it("quem vê a elegibilidade também vê a faixa atual", () => {
    for (const role of ROLES)
      if (can.seeGraduation(role)) expect(can.seeCurrentBelt(role), role).toBe(true);
  });
});

describe("canApproveGraduation (D-S4-1)", () => {
  it("a marca é a única permissão extra do vínculo", () => {
    expect(GRADUATION_APPROVE).toBe("graduation.approve");
    expect([...MEMBER_PERMISSIONS]).toEqual([GRADUATION_APPROVE, PAYMENTS_RECORD]);
  });

  it("o dono aprova com ou sem a marca", () => {
    expect(canApproveGraduation("owner", [])).toBe(true);
    expect(canApproveGraduation("owner", [GRADUATION_APPROVE])).toBe(true);
  });

  it("o professor só aprova com a marca", () => {
    expect(canApproveGraduation("instructor", [])).toBe(false);
    expect(canApproveGraduation("instructor", ["outra.permissao"])).toBe(false);
    expect(canApproveGraduation("instructor", [GRADUATION_APPROVE])).toBe(true);
  });

  it("admin e financeiro nunca aprovam, nem com a marca (o CHECK do banco nem a deixa existir)", () => {
    for (const role of ["admin", "financial"] as const) {
      expect(canApproveGraduation(role, [])).toBe(false);
      expect(canApproveGraduation(role, [GRADUATION_APPROVE])).toBe(false);
    }
  });

  it("aprovar exige o portão do papel: com a marca, aprova exatamente quem passa no portão", () => {
    for (const role of ROLES) {
      expect(canApproveGraduation(role, [GRADUATION_APPROVE]), role).toBe(can[APPROVER_GATE](role));
      if (!can[APPROVER_GATE](role)) expect(canApproveGraduation(role, []), role).toBe(false);
    }
  });
});

describe("canVoidGraduation (D-S4-12)", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";

  it("o dono anula qualquer passo, inclusive o aprovado por outra pessoa", () => {
    expect(canVoidGraduation("owner", [], me, me)).toBe(true);
    expect(canVoidGraduation("owner", [], other, me)).toBe(true);
  });

  it("o professor com a marca anula só o que ele mesmo aprovou", () => {
    expect(canVoidGraduation("instructor", [GRADUATION_APPROVE], me, me)).toBe(true);
    expect(canVoidGraduation("instructor", [GRADUATION_APPROVE], other, me)).toBe(false);
  });

  it("o professor sem a marca não anula nada, nem o que aprovou quando a tinha", () => {
    expect(canVoidGraduation("instructor", [], me, me)).toBe(false);
    expect(canVoidGraduation("instructor", [], other, me)).toBe(false);
  });

  it("admin e financeiro nunca anulam", () => {
    for (const role of ["admin", "financial"] as const)
      for (const permissions of [[], [GRADUATION_APPROVE]])
        for (const approvedBy of [me, other])
          expect(canVoidGraduation(role, permissions, approvedBy, me), role).toBe(false);
  });

  it("anular nunca vai além de aprovar", () => {
    for (const role of ROLES)
      for (const permissions of [[], [GRADUATION_APPROVE]])
        for (const approvedBy of [me, other])
          if (canVoidGraduation(role, permissions, approvedBy, me))
            expect(canApproveGraduation(role, permissions), role).toBe(true);
  });
});

describe("portão do aprovador (teste estático)", () => {
  const root = process.cwd();
  const allowed = new Set(["src/lib/permissions/roles.ts", "tests/unit/db-mirror.test.ts"]);
  const skip = new Set(["node_modules", ".next", ".git", "playwright-report", "test-results"]);

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      if (skip.has(name)) return [];
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.(ts|tsx|mts|mjs|js|jsx)$/.test(name) ? [path] : [];
    });
  }

  it("o nome só aparece em roles.ts e no db-mirror: a interface decide com canApproveGraduation", () => {
    const found = ["src", "tests", "scripts"]
      .flatMap((dir) => sources(join(root, dir)))
      .filter((file) => readFileSync(file, "utf8").includes(APPROVER_GATE))
      .map((file) => relative(root, file).split(sep).join("/"))
      .sort();
    expect(found.filter((file) => !allowed.has(file))).toEqual([]);
    // A definição continua lá (se o nome mudar, este teste precisa do novo).
    expect(found).toContain("src/lib/permissions/roles.ts");
  });
});
