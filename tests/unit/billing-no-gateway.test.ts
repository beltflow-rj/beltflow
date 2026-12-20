import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 09a — B10, "sem integração inventada": a cobrança da BeltFlow é MANUAL na 09a. Nenhum
// arquivo de src/ pode ter chave de gateway, chamada a host de pagamento (asaas, mercadopago,
// stripe, pagar.me, pagseguro, iugu) nem botão "Pagar" fingindo integração. O .env.example também
// não declara chave de gateway. A 09b (pagamento online) só começa com a D-S9-10 respondida pelo
// fundador; quando ela entrar, este teste muda junto, de propósito.

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|css|json|md)$/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (CODE.test(name)) out.push(path);
  }
  return out;
}

/** Tira comentários (bloco, JSX e de linha), sem confundir com "https://". */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

const files = walk(SRC).map((path) => ({
  file: relative(ROOT, path).replace(/\\/g, "/"),
  source: readFileSync(path, "utf8"),
}));

/** Hosts e SDKs de gateway de pagamento (no código, fora dos comentários). */
const PAYMENT_HOSTS: [string, RegExp][] = [
  ["asaas", /asaas/i],
  ["mercadopago", /mercado\s?pago|mercadolibre|mercadolivre/i],
  ["stripe", /stripe\.com|@stripe\/|["'`]stripe["'`]/i],
  ["pagar.me", /pagar\.me|pagarme/i],
  ["pagseguro", /pagseguro|pagbank/i],
  ["iugu", /iugu/i],
];

/** Formatos de chave de gateway (em qualquer lugar, comentário inclusive: chave é segredo). */
const GATEWAY_KEYS: [string, RegExp][] = [
  ["chave Stripe", /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{6,}/],
  ["chave Asaas", /\$aact_[A-Za-z0-9]/],
  ["token Mercado Pago", /\b(APP_USR|TEST)-\d{6,}/],
  [
    "variável de ambiente de gateway",
    /\b(STRIPE|ASAAS|MERCADO_?PAGO|PAGAR_?ME|PAGSEGURO|IUGU|PAYMENT_GATEWAY|GATEWAY)_[A-Z_]*(KEY|TOKEN|SECRET)\b/i,
  ],
];

/** Botão ou link "Pagar" (com P maiúsculo: o texto de um controle), fora dos comentários. */
const PAY_BUTTON = /\bPagar\b|\bPague (agora|online|aqui)\b/;

describe("B10: nenhuma integração de pagamento inventada em src/", () => {
  it("o teste enxerga os arquivos da 09a", () => {
    const names = files.map((f) => f.file);
    expect(names).toContain("src/lib/billing/domain.ts");
    expect(names).toContain("src/features/billing/actions.ts");
  });

  it.each(PAYMENT_HOSTS)("nenhum host ou SDK de pagamento: %s", (_name, pattern) => {
    const hits = files.filter((f) => pattern.test(stripComments(f.source))).map((f) => f.file);
    expect(hits).toEqual([]);
  });

  it.each(GATEWAY_KEYS)("nenhuma %s", (_name, pattern) => {
    const hits = files.filter((f) => pattern.test(f.source)).map((f) => f.file);
    expect(hits).toEqual([]);
  });

  it('nenhum botão "Pagar"', () => {
    const hits = files.filter((f) => PAY_BUTTON.test(stripComments(f.source))).map((f) => f.file);
    expect(hits).toEqual([]);
  });

  it("nenhuma dependência de gateway no package.json", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<
      string,
      Record<string, string> | undefined
    >;
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const [name, pattern] of PAYMENT_HOSTS)
      expect(
        deps.filter((d) => pattern.test(`"${d}"`)),
        name,
      ).toEqual([]);
  });

  it(".env.example não declara chave de gateway", () => {
    const path = join(ROOT, ".env.example");
    if (!existsSync(path)) return;
    const env = readFileSync(path, "utf8");
    for (const [name, pattern] of [...GATEWAY_KEYS, ...PAYMENT_HOSTS])
      expect(pattern.test(env), name).toBe(false);
  });

  it("os detectores pegam o que devem (autoteste)", () => {
    expect(PAY_BUTTON.test("<Button>Pagar</Button>")).toBe(true);
    expect(PAY_BUTTON.test("o que falta pagar")).toBe(false);
    expect(PAYMENT_HOSTS.some(([, p]) => p.test('fetch("https://api.stripe.com/v1")'))).toBe(true);
    expect(PAYMENT_HOSTS.some(([, p]) => p.test("degreeStripes(count)"))).toBe(false);
    expect(GATEWAY_KEYS.some(([, p]) => p.test("STRIPE_SECRET_KEY"))).toBe(true);
    expect(GATEWAY_KEYS.some(([, p]) => p.test("sk_live_abcdef123"))).toBe(true);
    expect(stripComments('const u = "https://x.com"; // Pagar')).toContain("https://x.com");
    expect(stripComments('const u = "https://x.com"; // Pagar')).not.toContain("Pagar");
  });
});
