import { defineConfig, devices } from "@playwright/test";

// E2E contra o Supabase LOCAL (npm run db:start). Nunca apontar para projetos remotos.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3000",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
  },
  projects: [
    // A chamada, o financeiro e os certificados no celular só rodam no projeto "mobile" (os specs também se
    // pulam fora dele). A graduação roda nos dois projetos (no "mobile", as telas em 375 px).
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /(attendance|finance|certificates)-mobile\.spec\.ts/,
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch:
        /(responsive|attendance-mobile|finance-mobile|certificates-mobile|graduation)\.spec\.ts/,
    },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
