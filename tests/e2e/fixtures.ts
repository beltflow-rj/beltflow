import { test as base } from "@playwright/test";

// Sprint 10a — CSP no E2E. Todo spec importa `test` (e `expect`) daqui, não de "@playwright/test":
// este `test` é o do Playwright com o `context` estendido. Antes de qualquer página abrir, o
// contexto ganha um script que escuta `securitypolicyviolation` em cada documento (vale também
// para a política em modo de relatório, Content-Security-Policy-Report-Only) e avisa o teste. No
// fim do teste, qualquer violação numa página do app faz o teste falhar, com a lista do que foi
// barrado. Páginas de fora do app (o Mailpit dos e-mails de teste) não contam.
//
// Contextos criados à mão no spec (browser.newContext, otherSession) não passam por aqui: use
// `watchCsp(context)` e `appViolations` neles quando a página do app importar.

export * from "@playwright/test";

type CspViolation = {
  documentURI: string;
  violatedDirective: string;
  blockedURI: string;
  sourceFile: string;
  lineNumber: number;
  sample: string;
};

const BINDING = "__beltflowCspViolation";

/** Liga a escuta de violações de CSP num contexto. Devolve a lista, que cresce durante o teste. */
export async function watchCsp(
  context: import("@playwright/test").BrowserContext,
): Promise<CspViolation[]> {
  const violations: CspViolation[] = [];
  await context.exposeBinding(BINDING, (_source, violation: CspViolation) => {
    violations.push(violation);
  });
  await context.addInitScript((binding: string) => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as Record<string, (v: unknown) => void>)[binding];
      report?.({
        documentURI: event.documentURI,
        violatedDirective: event.violatedDirective,
        blockedURI: event.blockedURI,
        sourceFile: event.sourceFile,
        lineNumber: event.lineNumber,
        sample: event.sample,
      });
    });
  }, BINDING);
  return violations;
}

/** As violações que aconteceram numa página do app (mesma origem do baseURL). */
export function appViolations(violations: CspViolation[], baseURL: string | undefined) {
  if (!baseURL) return violations;
  const origin = new URL(baseURL).origin;
  return violations.filter((v) => {
    try {
      return new URL(v.documentURI).origin === origin;
    } catch {
      return true;
    }
  });
}

export const test = base.extend({
  context: async ({ context, baseURL }, provide, testInfo) => {
    const violations = await watchCsp(context);
    await provide(context);
    const found = appViolations(violations, baseURL);
    if (found.length > 0) {
      await testInfo.attach("csp-violations", {
        body: JSON.stringify(found, null, 2),
        contentType: "application/json",
      });
      throw new Error(
        `A página registrou ${found.length} violação(ões) de CSP:\n` +
          found
            .map(
              (v) =>
                `- ${v.violatedDirective} barrou ${v.blockedURI || "(inline)"} em ${v.documentURI}` +
                (v.sourceFile ? ` (${v.sourceFile}:${v.lineNumber})` : ""),
            )
            .join("\n"),
      );
    }
  },
});
