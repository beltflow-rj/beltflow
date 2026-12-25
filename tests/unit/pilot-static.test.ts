import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { can, type AcademyRole } from "@/lib/permissions/roles";

// Sprint 10a: permissões (D-S10-3) e o teste estático de que o CSV e o ZIP são próprios (contrato
// 10a, seção 2: nenhuma dependência nova de CSV ou ZIP no package.json).

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
const who = (check: (role: AcademyRole) => boolean) => ROLES.filter(check);

describe("permissões da 10a", () => {
  it("importar: dono e admin; exportar: só o dono; mensagem: todos; primeiros passos: dono e admin", () => {
    expect(who(can.importStudents)).toEqual(["owner", "admin"]);
    expect(who(can.exportAcademyData)).toEqual(["owner"]);
    expect(who(can.sendSupportMessage)).toEqual(ROLES);
    expect(who(can.seeOnboarding)).toEqual(["owner", "admin"]);
  });
});

describe("sem biblioteca nova de CSV ou ZIP", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

  it("package.json não tem pacote de CSV, planilha ou ZIP", () => {
    const forbidden = names.filter((name) =>
      /(^|[/@-])(csv|papaparse|xlsx|exceljs|sheetjs|zip|jszip|archiver|adm-zip|yazl|fflate|pako)([/-]|$)/i.test(
        name,
      ),
    );
    expect(forbidden).toEqual([]);
  });

  it.each([
    "src/lib/import/csv.ts",
    "src/lib/import/students.ts",
    "src/lib/import/links.ts",
    "src/lib/import/guardians.ts",
    "src/lib/export/csv.ts",
    "src/lib/export/zip.ts",
    "src/lib/export/academy.ts",
  ])("%s só importa código do próprio projeto", (file) => {
    const source = readFileSync(file, "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const spec of imports) expect(spec, file).toMatch(/^@\//);
  });
});
