// Os testes de celular no motor do Safari (iPhone 13). A suíte de sempre (playwright.config.ts) roda no
// Chromium: um defeito que só existe no Safari passaria por ela sem ninguém ver.
// Uma vez por máquina: npx playwright install webkit. Depois: npm run test:e2e:safari
import { type Page, defineConfig, devices, webkit } from "@playwright/test";

import base from "./playwright.config";

// No WebKit do Playwright, page.goto falha com um destes dois textos quando a página anterior ainda
// termina de redirecionar (depois do login, por exemplo). É do Playwright, não do app: só nesse caso a
// visita é repetida. Qualquer outro erro passa direto.
const INTERRUPTED = /interrupted by another navigation|Frame load interrupted/;
const MAX_RETRIES = 5;

function retryInterruptedGoto(page: Page) {
  const goto = page.goto.bind(page);
  page.goto = async (...args) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await goto(...args);
      } catch (error) {
        if (attempt >= MAX_RETRIES || !INTERRUPTED.test(String(error))) throw error;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  };
}

const launch = webkit.launch.bind(webkit);
webkit.launch = async (options) => {
  const browser = await launch(options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      retryInterruptedGoto(page);
      return page;
    };
    return context;
  };
  return browser;
};

const mobile = base.projects?.find(({ name }) => name === "mobile");
if (!(mobile?.testMatch instanceof RegExp)) {
  throw new Error('playwright.config.ts: o projeto "mobile" mudou de nome ou de testMatch.');
}

// Espalhado, e não defineConfig(base, ...): esse junta os projetos, e "desktop" e "mobile" rodariam junto.
export default defineConfig({
  ...base,
  // O WebKit do Playwright no Windows é bem mais lento que o Chromium.
  timeout: 180_000,
  projects: [
    {
      name: "safari",
      use: { ...devices["iPhone 13"] },
      // Os do projeto "mobile" e os dois que rodam no "desktop" com a tela de 375 px.
      testMatch: [mobile.testMatch, /(phone-feedback|pilot-mobile)\.spec\.ts/],
    },
  ],
});
