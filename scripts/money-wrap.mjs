// "R$" numa linha e o número na outra, ou o valor para fora do cartão: 320, 360 e 390 px, em todas as telas que uma
// conta de teste alcança pelos links. Só o app LOCAL. No Git Bash do Windows, antes: export MSYS_NO_PATHCONV=1.
//   node scripts/money-wrap.mjs http://localhost:3000 demo.dono@beltflow.test /app/academia-demo
import { chromium } from "@playwright/test";

const [base, email, ...start] = process.argv.slice(2);
if (
  !base ||
  new URL(base).hostname !== "localhost" ||
  !email?.endsWith("@beltflow.test") ||
  !start.length
)
  throw new Error("Uso: money-wrap.mjs http://localhost:<porta> <conta>@beltflow.test /tela ...");

const kind = (p) =>
  p
    .replace(/\?.*/, "")
    .replace(/(assinatura-e2e|academia)-[^/]+/, "SLUG")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "ID")
    .replace(/\d{4}-\d{2}(-\d{2})?/g, "DATA");
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: 320, height: 800 } });
const p = await c.newPage();
const open = async (t, x) => {
  await t.goto(base + x);
  await t.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
};
await open(p, "/login");
await p.getByLabel("E-mail").fill(email);
await p.getByLabel("Senha").fill("BeltFlow2026");
await p.getByRole("button", { name: "Entrar" }).click();
await p.waitForURL((u) => !u.pathname.startsWith("/login"));
const seen = new Map(),
  q = [...start],
  bad = new Set();
let values = 0;
let busy = 0;
async function work(p) {
  for (;;) {
    const x = q.shift();
    if (!x) {
      if (!busy) return;
      await new Promise((r) => setTimeout(r, 50));
      continue;
    }
    if (seen.has(kind(x))) continue;
    seen.set(kind(x), x);
    busy++;
    try {
      await open(p, x);
      for (const w of [320, 360, 390]) {
        await p.setViewportSize({ width: w, height: 800 });
        const r = await p.evaluate(() => {
          document.querySelectorAll("details").forEach((d) => (d.open = true));
          const out = [];
          let n = 0;
          const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (tw.nextNode()) {
            const t = tw.currentNode;
            for (const m of t.data.matchAll(/R\$\s[\d.,]*\d/g)) {
              const g = document.createRange();
              g.setStart(t, m.index);
              g.setEnd(t, m.index + m[0].length);
              const rs = [...g.getClientRects()].filter((r) => r.width > 1);
              if (!rs.length) continue;
              n++;
              if (new Set(rs.map((r) => Math.round(r.top))).size > 1)
                out.push("PARTIDO " + t.data.trim().slice(0, 90));
              const k = t.parentElement.closest("[data-slot=card]");
              const lim = k
                ? k.getBoundingClientRect().right - parseFloat(getComputedStyle(k).paddingRight) + 1
                : innerWidth;
              if (rs.some((r) => r.right > lim)) out.push("FORA " + t.data.trim().slice(0, 90));
            }
          }
          if (document.documentElement.scrollWidth > innerWidth)
            out.push("ROLA " + document.documentElement.scrollWidth);
          return { out, n };
        });
        values += r.n;
        r.out.forEach((o) => bad.add(`${w} ${kind(x)} ${o}`));
      }
      for (const h of await p.$$eval("a[href]:not([download])", (a) => a.map((e) => e.href))) {
        const u = new URL(h);
        if (u.origin === base && !/^\/auth|export|pdf|print|certificate\/preview/.test(u.pathname))
          q.push(u.pathname + u.search);
      }
    } catch (e) {
      bad.add("ERRO " + x + " " + e.message.split("\n")[0]);
    } finally {
      busy--;
    }
  }
}
await Promise.all([p, ...(await Promise.all([1, 2, 3].map(() => c.newPage())))].map(work));
console.warn(email, "telas", seen.size, "valores", values);
console.warn([...bad].join("\n") || "nenhum problema");
await b.close();
if (bad.size > 0) process.exitCode = 1;
