import { defineConfig, devices } from "@playwright/test";

// E2E contra o Supabase LOCAL (npm run db:start). Nunca apontar para projetos remotos.
// Sem PLAYWRIGHT_BASE_URL, cada rodada compila, abre e fecha o próprio servidor na 3000, e recusa a porta
// ocupada. Com ela (ex.: http://localhost:3100), usa o servidor que você já abriu e nunca mexe nele: é o
// jeito de rodar várias de uma vez. Reaproveitar o da 3000 derrubava uma rodada no meio: quem abriu o
// servidor terminava primeiro e o fechava (visto e reproduzido em 23/12/2026).
const running = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = running ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  // Na chamada, os avisos esperam 3 segundos de lista parada: com os 5 do padrão, uma máquina lenta não chega.
  expect: { timeout: 10_000 },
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
    // O Mural (14): a equipe no "desktop"; o portal nos dois.
    // As aulas sem chamada (15): inteiras nos dois.
    // "Ainda não vieram" (15): a equipe no "desktop"; a lista cheia, só no "mobile".
    // A conferência das mensalidades (15): a tela nos dois; as regras no "desktop".
    // Convidar para o portal (16): os dois fluxos inteiros nos dois; as regras no "desktop", as medidas no "mobile".
    // A chamada com o sinal ruim (16): inteira nos dois.
    // O dia a dia na Visão geral e nas Ações (18): inteiro nos dois.
    // A busca do Financeiro com 500 alunos (18): nos dois.
    // O que o ensaio da primeira semana achou, com o mestre e os professores (18): nos dois.
    // Cada um com a sua conta, os formulários compridos e o envio sem resposta (18): nos dois.
    // O financeiro e o portal na primeira semana do piloto: nos dois.
    // Os dias da academia (19b): inteiros nos dois.
    // O aplicativo da academia (20a): inteiro nos dois.
    // O Caixa, Vence em breve, o recibo e o primeiro mês da cobrança (19a): nos dois.
    // O professor que registra pagamentos (19c): nos dois. As regras pela API (receive-rules): só no "desktop".
    // Os avisos no celular e quem atrasou (20b), e o recado para o aluno (20c): nos dois.
    // O contrato da assinatura (21b): inteiro nos dois.
    // As faturas da BeltFlow, com a personalização e os e-mails (21c): inteiro nos dois.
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
        /(responsive|tap-targets|mural|missed-rolls|photo-batch|import-undo|reported-baseline|attendance-mobile|finance-mobile|certificates-mobile|graduation|audit|portal|portal-mobile|site-mobile|actions-mobile|championships-mobile|billing-mobile|never-came|invoice-review|portal-invites|roll-offline|new-student|batch-payments|home-day|own-account|long-forms|no-answer|finance-search|pilot-week|pilot-week-finance|days-off|cash|contract|platform-invoices|academy-app|receive-payments|notices|student-message)\.spec\.ts/,
    },
  ],
  webServer: running
    ? undefined
    : {
        command: "npm run build && npm run start",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 240_000,
      },
});
