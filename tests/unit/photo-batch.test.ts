import { describe, expect, it } from "vitest";

import {
  type PhotoTarget,
  photoFileKey,
  photoMatcher,
  photoNeedsGuardian,
  photoRowIssues,
  searchPhotoTargets,
} from "@/lib/students/photo-batch";

const target = (
  id: string,
  fullName: string,
  registrationNumber: number,
  extra = {},
): PhotoTarget => ({
  id,
  fullName,
  registrationNumber,
  hasPhoto: false,
  needsGuardian: false,
  ...extra,
});
const TARGETS = [
  target("ana", "Ana Maria Souza", 42),
  target("joao", "João D'Ávila", 7),
  target("clara", "Ana-Clara Lima", 8),
  target("leo1", "Leo Santos", 9),
  target("leo2", "Léo  Santos", 10),
];
const match = photoMatcher(TARGETS);

describe("photoFileKey", () => {
  it.each([
    ["Ana_Souza (1).JPG", "ana souza"],
    ["C:\\fotos\\ANA  SOUZA.jpeg", "ana souza"],
    ["fotos/Ana Souza - Cópia.png", "ana souza"],
    ["João.D’Ávila.webp", "joao davila"],
    ["0042.jpg", "0042"],
  ])("%s", (file, key) => expect(photoFileKey(file)).toBe(key));
});

describe("photoMatcher", () => {
  it.each([
    ["ana maria souza.jpg", "ana", "name"],
    ["JOAO D'AVILA.png", "joao", "name"],
    ["joao davila.jpg", "joao", "name"],
    ["ana_clara_lima.jpg", "clara", "name"],
    ["0042.jpg", "ana", "registration"],
    ["42 (1).jpg", "ana", "registration"],
    ["0042 - Ana Maria Souza.jpg", "ana", "registration"],
    ["Ana Maria Souza 42.jpg", "ana", "registration"],
    ["10 Leo Santos.jpg", "leo2", "registration"],
  ])("liga %s", (file, studentId, by) =>
    expect(match(file)).toEqual({ kind: "matched", studentId, by }),
  );

  it("homônimos ficam para a pessoa escolher", () =>
    expect(match("Leo Santos.jpg")).toEqual({ kind: "suggested", studentIds: ["leo1", "leo2"] }));

  it("nome incompleto só sugere, mesmo com um aluno só", () =>
    expect(match("Ana Souza.jpg")).toEqual({ kind: "suggested", studentIds: ["ana"] }));

  it("número de um aluno com o nome de outro não liga", () =>
    expect(match("0007 Ana Maria Souza.jpg")).toEqual({ kind: "suggested", studentIds: ["ana"] }));

  it.each([
    "IMG_0042.jpg",
    "20261224_103000.jpg",
    "20261224.jpg",
    "WhatsApp Image 2026-12-24 at 10.30.00.jpeg",
    "999.jpg",
    "Pedro Nunes.jpg",
    ".jpg",
    "a.jpg",
  ])("não liga %s", (file) => expect(match(file)).toEqual({ kind: "none" }));
});

describe("searchPhotoTargets", () => {
  it("acha por pedaço do nome, sem acento, e pela matrícula", () => {
    expect(searchPhotoTargets(TARGETS, "dav").map((t) => t.id)).toEqual(["joao"]);
    expect(searchPhotoTargets(TARGETS, "sou ana").map((t) => t.id)).toEqual(["ana"]);
    expect(searchPhotoTargets(TARGETS, "0009").map((t) => t.id)).toEqual(["leo1"]);
    expect(searchPhotoTargets(TARGETS, "  ")).toEqual([]);
  });
});

describe("photoRowIssues", () => {
  const targets = new Map(
    [
      target("a", "A", 1),
      target("b", "B", 2, { hasPhoto: true }),
      target("c", "C", 3, { needsGuardian: true, hasPhoto: true }),
    ].map((t) => [t.id, t]),
  );
  const row = (studentId: string | null, replace = false) => ({ studentId, replace });

  it("diz por que cada linha não vai", () =>
    expect(
      photoRowIssues([row("a"), row("b"), row("c", true), row(null), row("x")], targets),
    ).toEqual([null, "has_photo", "guardian", "choose", "choose"]));

  it("trocar a foto é escolha da pessoa", () =>
    expect(photoRowIssues([row("b", true)], targets)).toEqual([null]));

  it("duas fotos do mesmo aluno param as duas, e quem já recebeu não recebe outra", () => {
    expect(photoRowIssues([row("a"), row("a")], targets)).toEqual(["repeated", "repeated"]);
    expect(photoRowIssues([row("a")], targets, new Set(["a"]))).toEqual(["repeated"]);
  });
});

describe("photoNeedsGuardian", () => {
  it("vale no dia em que faz 18 anos", () => {
    const student = { birthDate: "2009-01-10", hasLegalGuardian: false };
    expect(photoNeedsGuardian(student, "2027-01-09")).toBe(true);
    expect(photoNeedsGuardian(student, "2027-01-10")).toBe(false);
    expect(photoNeedsGuardian({ ...student, hasLegalGuardian: true }, "2027-01-09")).toBe(false);
  });
});
