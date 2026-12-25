import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  canReadFile,
  chosenFileProblem,
  IMPORT_FILE_EMPTY,
  IMPORT_FILE_MAX_BYTES,
  IMPORT_FILE_REQUIRED,
  IMPORT_FILE_TOO_LARGE,
  IMPORT_FILE_XLSX,
} from "@/features/students/import-schemas";

// Revisão antes do piloto (C4): a planilha grande demais é recusada na tela, com o motivo. Acima de
// 3 MB o Next cortava o envio antes de a ação rodar, e a pessoa via "não foi possível falar com o
// servidor".

describe("chosenFileProblem", () => {
  it("nenhum arquivo", () => {
    expect(chosenFileProblem(null)).toBe(IMPORT_FILE_REQUIRED);
  });

  it("o limite é o do servidor: 1 MB passa, um byte a mais não", () => {
    expect(IMPORT_FILE_MAX_BYTES).toBe(1024 * 1024);
    expect(chosenFileProblem({ name: "alunos.csv", size: IMPORT_FILE_MAX_BYTES })).toBeNull();
    expect(chosenFileProblem({ name: "alunos.csv", size: IMPORT_FILE_MAX_BYTES + 1 })).toBe(
      IMPORT_FILE_TOO_LARGE,
    );
    expect(chosenFileProblem({ name: "alunos.csv", size: 5_600_000 })).toBe(IMPORT_FILE_TOO_LARGE);
  });

  it("a planilha do Excel sem exportar: diz como salvar em CSV, seja do tamanho que for", () => {
    for (const name of ["alunos.xlsx", "ALUNOS.XLS"])
      expect(chosenFileProblem({ name, size: 5_600_000 })).toBe(IMPORT_FILE_XLSX);
  });

  it("a planilha de 0 bytes está vazia, e não por escolher (ensaio, abuso-4)", () => {
    expect(chosenFileProblem({ name: "vazio.csv", size: 0 })).toBe(IMPORT_FILE_EMPTY);
    expect(chosenFileProblem({ name: "vazio.xlsx", size: 0 })).toBe(IMPORT_FILE_XLSX);
  });

  it("um CSV comum pode ir", () => {
    expect(chosenFileProblem({ name: "alunos.csv", size: 12_345 })).toBeNull();
  });
});

describe("canReadFile", () => {
  const file = (read: () => Promise<ArrayBuffer>) =>
    ({ slice: () => ({ arrayBuffer: read }) }) as unknown as File;

  it("o arquivo que o navegador lê pode ir; o que mudou no disco, não", async () => {
    expect(await canReadFile(new Blob(["Nome"]) as File)).toBe(true);
    expect(await canReadFile(file(() => Promise.reject(new DOMException("mudou"))))).toBe(false);
  });
});

it("a tela confere o arquivo antes de enviar", () => {
  const screen = readFileSync("src/components/import/student-import-flow.tsx", "utf8");
  const submit = screen.slice(
    screen.indexOf("const submitFile ="),
    screen.indexOf("const submitMapping ="),
  );
  const check = submit.indexOf("chosenFileProblem(file)");
  const read = submit.indexOf("canReadFile(file!)");
  const stop = submit.indexOf("if (errors.length > 0)");
  const send = submit.indexOf("previewDispatch(formData)");
  expect(check).toBeGreaterThan(0);
  expect(read).toBeGreaterThan(check);
  expect(stop).toBeGreaterThan(read);
  expect(send).toBeGreaterThan(stop);
});
