import { describe, expect, it } from "vitest";

import {
  type DeviceFacts,
  deviceState,
  isOldIphone,
  keyBytes,
  undoDenied,
} from "@/lib/notices/device";
import { summarizeReach } from "@/lib/notices/reach";

// Sprint 20b: o que a tela diz deste aparelho, e a conta de quem recebe.

const iphone = (version: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${version} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1`;
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/126.0 Mobile Safari/537.36";
const facts = (over: Partial<DeviceFacts> = {}): DeviceFacts => ({
  ...{ userAgent: ANDROID, installed: true, supported: true, permission: "granted" },
  ...{ registered: true, ...over },
});

describe("este aparelho", () => {
  it.each<[string, Partial<DeviceFacts>, string]>([
    ["ligado", {}, "on"],
    ["o servidor não o conhece mais: desligado", { registered: false }, "off"],
    ["o servidor não respondeu: não afirma nada", { registered: null }, "unknown"],
    ["nunca perguntado", { permission: "default" }, "off"],
    ["recusado antes", { permission: "denied" }, "denied"],
    ["no navegador, e não no aplicativo", { installed: false }, "not_installed"],
    ["navegador sem avisos", { supported: false }, "unsupported"],
    ["iPhone velho", { supported: false, userAgent: iphone("16_3_1") }, "old_iphone"],
    // Mandar instalar não resolveria.
    [
      "iPhone velho, no Safari",
      { supported: false, installed: false, userAgent: iphone("15_8") },
      "old_iphone",
    ],
    // O Safari só tem os avisos dentro do aplicativo.
    [
      "iPhone novo, no Safari",
      { supported: false, installed: false, userAgent: iphone("17_5") },
      "not_installed",
    ],
  ])("%s", (_, over, state) => expect(deviceState(facts(over))).toBe(state));

  it("os avisos começam no iOS 16.4", () => {
    expect(["15_8", "16_0", "16_3_1"].map((v) => isOldIphone(iphone(v)))).toEqual([
      true,
      true,
      true,
    ]);
    expect(["16_4", "17_0", "26_1"].map((v) => isOldIphone(iphone(v)))).toEqual([
      false,
      false,
      false,
    ]);
    expect(isOldIphone(ANDROID)).toBe(false);
  });

  it("como liberar depende do aparelho, e diz o nome do ícone", () => {
    expect(undoDenied(iphone("17_5"), "Onda").join(" ")).toMatch(/Ajustes.*Onda/);
    expect(undoDenied(ANDROID, "Onda").join(" ")).toMatch(/segure o dedo no ícone Onda/);
    expect(undoDenied("Mozilla/5.0 (Windows NT 10.0) Chrome/126", "Onda").join(" ")).not.toContain(
      "dedo",
    );
  });

  it("a chave do servidor vira os bytes que o navegador pede", () => {
    const bytes = Buffer.from([4, 250, 251, 252, 253, 254, 255, 0, 1]);
    expect(Buffer.from(keyBytes(bytes.toString("base64url")))).toEqual(bytes);
  });
});

describe("quem recebe", () => {
  const row = (id: string, state: string, reader: string | null = null, relation = "guardian") => ({
    ...{ student_id: id, student_name: `Aluno ${id}`, reader_name: reader, state },
    relation: reader ? relation : null,
  });

  it("um aluno conta uma vez: basta um dos responsáveis receber", () => {
    const reach = summarizeReach([
      row("1", "account", "Mãe"),
      row("1", "app", "Pai"),
      row("2", "account", "Mãe"),
      row("2", "account", "Pai"),
      row("3", "no_account"),
      row("4", "account", "Aluno 4", "self"),
    ]);
    expect(reach).toMatchObject({ total: 4, reached: 1 });
    expect(reach.withoutDevice).toEqual([
      { id: "2", name: "Aluno 2", readers: ["Mãe", "Pai"] },
      // Quem lê por si mesmo não precisa de outro nome.
      { id: "4", name: "Aluno 4", readers: [] },
    ]);
    expect(reach.withoutAccount).toEqual([{ id: "3", name: "Aluno 3", readers: [] }]);
  });

  it("academia sem aluno", () =>
    expect(summarizeReach([])).toEqual({
      total: 0,
      reached: 0,
      withoutDevice: [],
      withoutAccount: [],
    }));
});
