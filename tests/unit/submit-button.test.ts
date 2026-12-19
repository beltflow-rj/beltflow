import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// O estado de envio do formulário (useFormStatus) é controlado pelo teste: fora de um formulário
// enviando, ele seria sempre "parado".
const formStatus = vi.hoisted(() => ({ pending: false }));
vi.mock("react-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-dom")>()),
  useFormStatus: () => formStatus,
}));

import { SubmitButton } from "@/components/forms/form-parts";

const render = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(SubmitButton, props, "Salvar"));

describe("SubmitButton", () => {
  afterEach(() => {
    formStatus.pending = false;
  });

  it("trava durante o envio mesmo quando quem chama passa disabled={false}", () => {
    formStatus.pending = true;
    const html = render({ disabled: false, pendingLabel: "Salvando…" });
    expect(html).toMatch(/<button[^>]* disabled=""/);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Salvando…");
  });

  it("parado, segue o disabled de quem chama", () => {
    expect(render({ disabled: false })).not.toMatch(/<button[^>]* disabled=""/);
    expect(render({ disabled: true })).toMatch(/<button[^>]* disabled=""/);
  });

  it("é sempre um botão de envio, mesmo que quem chama passe outro type", () => {
    expect(render({ type: "button" })).toContain('type="submit"');
  });
});
