import { describe, expect, it, vi } from "vitest";

import { academySlugOf, formatRequestError } from "@/lib/http/request-error-log";

// Sprint 10a (plano, seção 7, "Erros"; contrato 10a, seção 2): o onRequestError registra o digest,
// o método, a rota (o arquivo), o tipo e a academia; nunca a mensagem, o caminho concreto, a query,
// o corpo, os cabeçalhos, os cookies, e-mail ou nome.

const SECRET_ERROR = Object.assign(
  new TypeError('duplicate key: email "ana.souza@exemplo.test" nome Ana Souza'),
  { digest: "2864471234" },
);

const request = {
  path: "/app/academia-demo/students/123e4567-e89b-42d3-a456-426614174000?busca=Ana+Souza&token=abc",
  method: "POST",
  headers: { cookie: "sb-auth=segredo", "x-user-email": "ana.souza@exemplo.test" },
};
const context = {
  routerKind: "App Router",
  routePath: "/app/[academySlug]/students/[studentId]",
  routeType: "action",
  renderSource: "react-server-components",
  revalidateReason: undefined,
};

describe("formatRequestError", () => {
  it("só o digest, o método, a rota, o tipo, a classe do erro e o slug da academia", () => {
    expect(formatRequestError(SECRET_ERROR, request, context)).toBe(
      "[request-error] digest=2864471234 method=POST route=/app/[academySlug]/students/[studentId] type=action error=TypeError academy=academia-demo",
    );
  });

  it("nenhum dado pessoal, query, id concreto, cookie ou mensagem", () => {
    const line = formatRequestError(SECRET_ERROR, request, context);
    for (const leaked of [
      "ana.souza",
      "Ana",
      "Souza",
      "busca",
      "token",
      "abc",
      "123e4567",
      "segredo",
      "duplicate",
      "cookie",
    ])
      expect(line).not.toContain(leaked);
  });

  it("valores fora do formato viram '-'", () => {
    const line = formatRequestError(
      { digest: "<script>" },
      { path: "/invite/portal/TOKEN", method: "get; rm" },
      { routePath: "/x?y=1", routeType: "outro" },
    );
    expect(line).toBe("[request-error] digest=- method=- route=- type=- error=object academy=-");
    expect(line).not.toContain("TOKEN");
  });

  it("o slug sai só de /app, /portal e /a", () => {
    expect(academySlugOf("/app/demo")).toBe("demo");
    expect(academySlugOf("/portal/demo/certificados")).toBe("demo");
    expect(academySlugOf("/a/demo?x=1")).toBe("demo");
    expect(academySlugOf("/invite/portal/abc")).toBe("-");
    expect(academySlugOf("/app/DEMO")).toBe("-");
  });
});

describe("src/instrumentation.ts", () => {
  it("onRequestError escreve só a linha formatada no log do servidor", async () => {
    const { onRequestError } = await import("@/instrumentation");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(SECRET_ERROR, request, context as never);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual([formatRequestError(SECRET_ERROR, request, context)]);
    spy.mockRestore();
  });
});
