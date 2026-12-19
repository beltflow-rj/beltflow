import { describe, expect, it } from "vitest";

import { previewSnapshot, type PreviewSettings } from "@/lib/certificates/preview";
import { renderCertificatesPdf } from "@/lib/certificates/render";

const settings: PreviewSettings = {
  templateKey: "modern",
  accentColor: "#1D4ED8",
  title: "Certificado de Graduação",
  body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
  lineageLine: "Equipe Exemplo",
  extraSignatures: [{ name: "Carla Souza", role: "Professora" }],
  logoPath: "academy/certificate-logo.png",
};

// 01:30 UTC de 20/12 ainda é 19/12 em São Paulo (UTC-3).
const NOW = new Date("2026-12-20T01:30:00Z");

describe("previewSnapshot", () => {
  it("usa o modelo salvo e dados fictícios", () => {
    const s = previewSnapshot(settings, { name: "Academia Demo", city: "Curitiba" }, NOW);
    expect(s).toMatchObject({
      student_name: "Aluno Exemplo",
      belt_color: "blue",
      degree: 0,
      is_kids_belt: false,
      academy_name: "Academia Demo",
      academy_city: "Curitiba",
      approver_name: "Professor Exemplo",
      approver_belt: "black",
      template_key: "modern",
      accent_color: "#1D4ED8",
      title: "Certificado de Graduação",
      body: settings.body,
      lineage_line: "Equipe Exemplo",
      extra_signatures: [{ name: "Carla Souza", role: "Professora" }],
      logo_path: "academy/certificate-logo.png",
    });
  });

  it("data de hoje no fuso da academia (padrão America/Sao_Paulo)", () => {
    const s = previewSnapshot(settings, { name: "A", city: null }, NOW);
    expect(s.graduated_on).toBe("2026-12-19");
    expect(s.issued_on).toBe("2026-12-19");
    const utc = previewSnapshot(settings, { name: "A", city: null, timeZone: "UTC" }, NOW);
    expect(utc.issued_on).toBe("2026-12-20");
  });

  it("número AAAA-0000, que nenhum certificado real recebe", () => {
    expect(previewSnapshot(settings, { name: "A", city: null }, NOW).number).toBe("2026-0000");
  });

  it("cidade vazia vira null", () => {
    expect(previewSnapshot(settings, { name: "A", city: "" }, NOW).academy_city).toBeNull();
  });

  it("gera um PDF com os 3 modelos", async () => {
    for (const templateKey of ["classic", "modern", "minimal"] as const) {
      const snapshot = previewSnapshot(
        { ...settings, templateKey },
        { name: "A", city: null },
        NOW,
      );
      const pdf = await renderCertificatesPdf([{ snapshot, logo: null, revoked: false }]);
      expect(Buffer.from(pdf.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    }
  });
});
