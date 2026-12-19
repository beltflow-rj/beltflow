/* eslint-disable no-console -- script de verificação: imprime o progresso */
// Capturas "-depois" das correções de UX da Sprint 07a. Escreve só no banco LOCAL (convites e uma
// conta de teste); o coordenador roda `npm run db:reset` no fim.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";

const ROOT = "C:/Users/lucas/beltflow";
const require = createRequire(path.join(ROOT, "package.json"));
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

const BASE = "http://localhost:3000";
const OUT = path.join(ROOT, "docs/sprints/sprint-07/captures");
const PASSWORD = "BeltFlow2026";
const SLUG = "academia-demo";
const ACADEMY = "d0000000-0000-4000-8000-000000000001";
const LIA = "c7a00000-0000-4000-8000-000000000035";
const DAVI = "c7a00000-0000-4000-8000-000000000036";
const CAIO = "c7a00000-0000-4000-8000-000000000038";
const G_RAMOS = "e7a00000-0000-4000-8000-000000000001";
const G_UNVERIFIED = "e7a00000-0000-4000-8000-000000000002";
const G_LIMIT = "e7a00000-0000-4000-8000-000000000003";

const env = Object.fromEntries(
  execSync("npx supabase status -o env", { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL_ = env.API_URL;
const ANON = env.PUBLISHABLE_KEY || env.ANON_KEY;
const SERVICE = env.SECRET_KEY || env.SERVICE_ROLE_KEY;

async function as(email) {
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return c;
}

const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false },
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const browser = await chromium.launch();
async function ctx(kind) {
  const c = await browser.newContext({ ...VIEWS[kind], locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  return c;
}
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
async function shot(page, name, kind, opts = {}) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  const file = path.join(OUT, `${name}-${kind}-depois.png`);
  await page.screenshot({ path: file, fullPage: opts.fullPage ?? false });
  console.log("ok", path.basename(file));
}

/** Para cada tamanho, uma sessão nova com o login e as telas. */
async function each(email, fn) {
  for (const kind of ["desktop", "mobile"]) {
    const c = await ctx(kind);
    const page = await c.newPage();
    if (email) await login(page, email);
    await fn(page, kind);
    await c.close();
  }
}

// ---------------------------------------------------------------- dados (banco local)
const owner = await as("demo.dono@beltflow.test");
// Convite do Caio (adulto, sem conta): o anônimo e a conta errada.
const caioInv = await owner.rpc("create_portal_invitation", { p_academy_id: ACADEMY, p_kind: "student", p_target_id: CAIO });
if (caioInv.error) throw caioInv.error;
const caioToken = caioInv.data[0].token;

// Responsável Limite: conta confirmada + convite novo (o do seed não tem token conhecido).
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
await admin.auth.admin.createUser({
  email: "resp.limite@beltflow.test",
  password: PASSWORD,
  email_confirm: true,
  user_metadata: { full_name: "Responsável Limite (fictício)" },
});
const { data: pend } = await owner
  .from("portal_invitations")
  .select("id")
  .eq("guardian_id", G_LIMIT)
  .is("accepted_at", null)
  .is("revoked_at", null);
for (const p of pend ?? []) await owner.rpc("revoke_portal_invitation", { p_invitation_id: p.id });
const limitInv = await owner.rpc("create_portal_invitation", { p_academy_id: ACADEMY, p_kind: "guardian", p_target_id: G_LIMIT });
if (limitInv.error) throw limitInv.error;
const limitToken = limitInv.data[0].token;

// ---------------------------------------------------------------- convite
await each(null, async (page, kind) => {
  await page.goto(`${BASE}/invite/portal/${caioToken}`);
  await shot(page, "convite-portal-anonimo", kind);
  await page.goto(`${BASE}/invite/portal/curto-demais`);
  await shot(page, "convite-portal-link-invalido", kind);
  await page.goto(`${BASE}/login?next=${encodeURIComponent(`/invite/portal/${caioToken}`)}`);
  await shot(page, "convite-portal-login", kind);
});
await each("demo.aluno@beltflow.test", async (page, kind) => {
  await page.goto(`${BASE}/invite/portal/${caioToken}`);
  await shot(page, "convite-portal-outra-conta", kind);
  await page.getByText("Estes termos podem ser atualizados").scrollIntoViewIfNeeded();
  await shot(page, "convite-portal-termos", kind);
});
// Aceite pela tela (só uma vez: o convite é de uso único) e depois "já aceito".
{
  const c = await ctx("mobile");
  const page = await c.newPage();
  await login(page, "resp.limite@beltflow.test");
  await page.goto(`${BASE}/invite/portal/${limitToken}`);
  await page.getByLabel("Li e aceito os termos de uso e a política de privacidade da BeltFlow.").check();
  await page.getByRole("button", { name: "Aceitar convite" }).click();
  await page.waitForURL((u) => u.pathname.startsWith(`/portal/${SLUG}`));
  await page.getByText("Pronto, acesso liberado.").waitFor();
  await shot(page, "convite-portal-depois-do-aceite", "mobile");
  await page.goto(`${BASE}/invite/portal/${limitToken}`);
  await shot(page, "convite-portal-ja-aceito", "mobile");
  await c.close();
}
await each("resp.limite@beltflow.test", async (page, kind) => {
  if (kind !== "desktop") return;
  await page.goto(`${BASE}/invite/portal/${limitToken}`);
  await shot(page, "convite-portal-ja-aceito", kind);
});

// ---------------------------------------------------------------- portal do aluno
await each("demo.aluno@beltflow.test", async (page, kind) => {
  await page.goto(`${BASE}/portal/${SLUG}`);
  await shot(page, "portal-inicio-aluno", kind);
  await page.goto(`${BASE}/account`);
  await shot(page, "portal-minha-conta-aluno", kind);
  await page.goto(`${BASE}/portal/${SLUG}?aluno=${LIA}`);
  await shot(page, "portal-aluno-invalido", kind);
  await page.goto(`${BASE}/portal/outra-academia`);
  await shot(page, "portal-404-outra-academia-aluno", kind);
  await page.goto(`${BASE}/portal/${SLUG}/graduacao`);
  await shot(page, "portal-graduacao-aluno", kind);
  await page.goto(`${BASE}/portal/${SLUG}/certificados`);
  await shot(page, "portal-certificados-aluno", kind);
  await page.goto(`${BASE}/portal/${SLUG}/horarios`);
  await shot(page, "portal-horarios-aluno", kind);
});

// ---------------------------------------------------------------- portal do responsável
await each("demo.responsavel@beltflow.test", async (page, kind) => {
  await page.goto(`${BASE}/portal/${SLUG}?aluno=${LIA}`);
  await shot(page, "portal-inicio-responsavel-lia", kind);
  await page.goto(`${BASE}/portal/${SLUG}/mensalidades?aluno=${LIA}`);
  await shot(page, "portal-mensalidades-responsavel-lia", kind);
  await page.goto(`${BASE}/portal/${SLUG}/frequencia?aluno=${DAVI}`);
  await shot(page, "portal-frequencia-responsavel-davi", kind, { fullPage: true });
  await page.goto(`${BASE}/portal/${SLUG}/certificados?aluno=${LIA}`);
  await shot(page, "portal-certificados-responsavel-lia", kind);
  await page.goto(`${BASE}/portal/${SLUG}/horarios?aluno=${DAVI}`);
  await shot(page, "portal-horarios-responsavel-davi", kind);
  await page.goto(`${BASE}/account`);
  await shot(page, "portal-minha-conta-responsavel", kind);
});
// Responsável com um filho só (o Limite: o Rui; o Caio já tem 18).
await each("resp.limite@beltflow.test", async (page, kind) => {
  await page.goto(`${BASE}/portal/${SLUG}`);
  await shot(page, "portal-inicio-responsavel-um-filho", kind);
});

// ---------------------------------------------------------------- equipe
await each("demo.dono@beltflow.test", async (page, kind) => {
  const section = page.locator("#portal");
  // Caio: convite pendente (criado acima); depois de revogar, o vencido seria só "Convidar".
  await page.goto(`${BASE}/app/${SLUG}/students/${LIA}`);
  await section.scrollIntoViewIfNeeded();
  await shot(page, "equipe-ficha-menor-acompanhado", kind);
  await page.goto(`${BASE}/app/${SLUG}/guardians/${G_RAMOS}/edit`);
  await page.locator("#vinculos").scrollIntoViewIfNeeded();
  await shot(page, "equipe-responsavel-conferido-vinculos", kind);
  await page.goto(`${BASE}/app/${SLUG}/guardians/${G_UNVERIFIED}/edit`);
  const links = page.locator("#vinculos");
  await links.scrollIntoViewIfNeeded();
  await links.getByRole("button", { name: /Confirmar vínculo com/ }).first().click();
  await shot(page, "equipe-responsavel-confirmar-vinculo-pergunta", kind);
  await page.goto(`${BASE}/app/${SLUG}/students?portal=pending`);
  await shot(page, "equipe-lista-alunos-filtro-pendente", kind);
});
// Convite vencido (Caio) e o convite novo com a mensagem: revoga o convite do Caio e vence um.
{
  const { data } = await owner.from("portal_invitations").select("id").eq("student_id", CAIO).is("accepted_at", null).is("revoked_at", null);
  for (const p of data ?? []) await owner.rpc("revoke_portal_invitation", { p_invitation_id: p.id });
}
await each("demo.dono@beltflow.test", async (page, kind) => {
  await page.goto(`${BASE}/app/${SLUG}/students/${CAIO}`);
  const section = page.locator("#portal");
  await section.scrollIntoViewIfNeeded();
  await shot(page, "equipe-ficha-caio-antes-de-convidar", kind);
  const invite = section.getByRole("button", { name: "Convidar" });
  await page.waitForTimeout(800);
  await invite.click();
  await section.getByRole("status").filter({ hasText: "Convite criado" }).waitFor();
  await section.scrollIntoViewIfNeeded();
  await shot(page, "equipe-ficha-caio-convite-criado", kind);
  // Revoga para o próximo tamanho poder convidar de novo.
  const { data } = await owner.from("portal_invitations").select("id").eq("student_id", CAIO).is("accepted_at", null).is("revoked_at", null);
  for (const p of data ?? []) await owner.rpc("revoke_portal_invitation", { p_invitation_id: p.id });
});

await browser.close();
