// Em que grupo cada spec do navegador corre (scripts/e2e-groups.mjs). tests/unit/e2e-groups.test.ts confere que nenhum fica
// de fora nem roda duas vezes.

/** Criam a própria academia e não tocam na Demo: correm em paralelo com o resto. */
export const OWN = [
  "assisted-setup",
  "auth-journeys",
  "batch-enrollment",
  "batch-payments",
  "days-off",
  "billing-mobile",
  "finance-search",
  "foundation",
  "invoice-review",
  "long-forms",
  "missed-rolls",
  "mural",
  "never-came",
  "new-student",
  "no-answer",
  "own-account",
  "photo-and-signature",
  "platform-invoices",
  "portal-invites",
  "receive-payments",
  "receive-rules",
  "reported-baseline",
  "roll-offline",
].map((name) => `${name}.spec.ts`);

/**
 * Mudam o que vale para todas as academias do banco: correm depois de todos, um por vez. O contrato publicado põe a tela
 * dele na frente de todo dono fora do piloto, e derrubaria quem estivesse rodando ao lado.
 */
export const ALONE = ["contract.spec.ts"];

/** Cada arquivo num grupo só. Spec novo vai para o da Demo, que corre em ordem. */
export const splitSpecs = (all) => ({
  own: all.filter((file) => OWN.includes(file)),
  demo: all.filter((file) => !OWN.includes(file) && !ALONE.includes(file)),
  alone: all.filter((file) => ALONE.includes(file)),
});
