import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { SignInAgain } from "@/components/forms/sign-in-again";
import { safeNextPath } from "@/lib/validations/schemas";

// "Entrar de novo" volta ao mesmo endereço, com a busca e os filtros, e nunca para fora do site.

const at = vi.hoisted(() => ({ path: "", query: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
}));

/** O destino que o login recebe. */
function next(path: string, query: string) {
  Object.assign(at, { path, query });
  const html = renderToStaticMarkup(createElement(SignInAgain));
  const href = /href="([^"]+)"/.exec(html)![1]!.replaceAll("&amp;", "&");
  const url = new URL(href, "https://beltflow.test");
  expect(url.pathname).toBe("/login");
  expect([...url.searchParams.keys()]).toEqual(["next"]);
  return safeNextPath(url.searchParams.get("next"));
}

it("volta com a busca e os filtros", () => {
  const back = new URL(
    next("/app/a/finance", "status=pending&q=jo%C3%A3o+%26+ana"),
    "https://beltflow.test",
  );
  expect(back.pathname).toBe("/app/a/finance");
  expect(Object.fromEntries(back.searchParams)).toEqual({ status: "pending", q: "joão & ana" });
  expect(next("/app/a/finance", "")).toBe("/app/a/finance");
});

it("um endereço de fora na busca é só texto, e o caminho de fora é recusado", () => {
  expect(next("/app/a/finance", "next=https://mal.example")).toMatch(/^\/app\/a\/finance\?next=/);
  expect(next("//mal.example", "q=1")).toBe("/app");
  expect(next("/\\mal.example", "q=1")).toBe("/app");
});
