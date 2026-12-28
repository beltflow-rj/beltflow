import { describe, expect, it } from "vitest";

import { FIRST_HOST, oldAddressRedirects } from "@/lib/http/old-address";
import { PRODUCTION_SITE_URL } from "../../scripts/lib/cloud-checks.mjs";

// O endereço antigo leva ao novo (docs/CLOUD_RUNBOOK.md, seção 12).
describe("oldAddressRedirects", () => {
  it("nada muda enquanto o site é o da Vercel, uma prévia, o computador ou não foi dito", () => {
    for (const site of [
      `https://${FIRST_HOST}`,
      "https://beltflow-git-develop-conta.vercel.app",
      "http://localhost:3000",
      undefined,
    ])
      expect(oldAddressRedirects(site)).toEqual([]);
  });

  it("com o domínio próprio, só o endereço antigo exato leva ao novo, na mesma página", () => {
    const [rule, ...others] = oldAddressRedirects("https://beltflowjj.com.br/");
    expect(others).toEqual([]);
    expect(rule).toMatchObject({
      source: "/:path*",
      destination: "https://beltflowjj.com.br/:path*",
      // O navegador guardaria o permanente para sempre.
      permanent: false,
    });
    const host = new RegExp(`^${rule!.has[0]!.value}$`);
    expect(host.test(FIRST_HOST)).toBe(true);
    for (const other of ["beltflowjj.com.br", "beltflow-wheatXvercel.app", `x.${FIRST_HOST}`])
      expect(host.test(other)).toBe(false);
  });

  it("o antigo é o que o preflight espera na subida; quando ele mudar, é o novo", () => {
    const expected = new URL(PRODUCTION_SITE_URL).hostname;
    expect([FIRST_HOST, "beltflowjj.com.br"]).toContain(expected);
  });
});
