import { defineConfig, devices } from "@playwright/test";

// E2E contra o Supabase LOCAL (npm run db:start). Nunca apontar para projetos remotos.
// PLAYWRIGHT_BASE_URL troca a porta do app (ex.: http://localhost:3100, para não usar o servidor
// de outra cópia de trabalho na 3000); sem ela, http://localhost:3000, como sempre.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  use: {
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
  },
  projects: [
    // A chamada, o financeiro e os certificados no celular só rodam no projeto "mobile" (os specs também se
    // pulam fora dele). A graduação roda nos dois projetos (no "mobile", as telas em 375 px). O
    // histórico de alterações também: no "mobile", só o teste da folha de filtros. O site público e
    // os Interessados (07b): site.spec e leads.spec no "desktop"; site-mobile.spec só no "mobile".
    // As Ações e os Resultados (08a): actions.spec no "desktop"; actions-mobile.spec só no "mobile".
    // Os Campeonatos (08b): championships.spec no "desktop"; championships-mobile.spec só no "mobile".
    // As Assinaturas (09a): billing.spec no "desktop"; billing-mobile.spec só no "mobile".
    // Spec que se pula fora do celular entra nas duas expressões: tests/unit/e2e-projects.test.ts confere.
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      testIgnore:
        /(attendance|finance|certificates|portal|site|actions|championships|billing)-mobile\.spec\.ts/,
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch:
        /(responsive|tap-targets|attendance-mobile|finance-mobile|certificates-mobile|graduation|audit|portal|portal-mobile|site-mobile|actions-mobile|championships-mobile|billing-mobile)\.spec\.ts/,
    },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
