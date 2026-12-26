/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Ensaio dos avisos (Sprint 20b) de ponta a ponta, só neste computador: login de verdade, aparelho registrado pela API, a rota
// do disparo no app, e um serviço de mentira que decifra a mensagem como o celular faria. Nenhum pedido sai do computador
// (notices-fetch.cjs).
//
// Só numa pilha do Supabase à parte, com o seed: ele troca private.notice_hour por "sempre" e grava dados. Uso:
//   npx supabase status -o env --workdir <pasta> > <arquivo>    (fora do repositório)
//   node --env-file=<arquivo> scripts/rehearsal/notices-e2e.mjs <contêiner do banco> [porta do app]
// Saída 1 se algo falhar.
import { execFileSync, spawn } from "node:child_process";
import { createECDH, randomBytes } from "node:crypto";
import path from "node:path";

import { fakePhone, fakePushService } from "../../tests/unit/support/fake-push.ts";

const [container = "", port = "3150"] = process.argv.slice(2);
const { API_URL = "", PUBLISHABLE_KEY = "", SECRET_KEY = "" } = process.env;
if (
  !/^supabase_db_beltflow-[a-z0-9-]+$/.test(container) ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(API_URL) ||
  API_URL.endsWith(":55321")
) {
  console.error(
    "Só numa pilha à parte: diga o contêiner supabase_db_beltflow-<nome> e o arquivo do `supabase status`.",
  );
  process.exit(1);
}
const SLUG = "academia-demo";
const APP = `http://127.0.0.1:${port}`;
const psql = (sql) =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: sql, encoding: "utf8" },
  ).trim();

let problems = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
}

async function login(email) {
  const response = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password: "BeltFlow2026" }),
  });
  const { access_token: token } = await response.json();
  if (!token) throw new Error(`login de ${email}`);
  const headers = {
    apikey: PUBLISHABLE_KEY,
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
  return {
    rpc: async (name, body = {}) => {
      const answer = await fetch(`${API_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const text = await answer.text();
      return { status: answer.status, body: text ? JSON.parse(text) : null };
    },
    table: async (name) => (await fetch(`${API_URL}/rest/v1/${name}`, { headers })).status,
    logout: () => fetch(`${API_URL}/auth/v1/logout?scope=local`, { method: "POST", headers }),
  };
}

const pair = createECDH("prime256v1");
pair.generateKeys();
const secret = randomBytes(32).toString("hex");
let gone = false;
const service = await fakePushService(() => ({ status: gone ? 410 : 201 }));
const app = spawn(
  process.execPath,
  [path.join("node_modules", "next", "dist", "bin", "next"), "dev", "-p", port],
  {
    env: {
      ...process.env,
      NODE_OPTIONS: `--require ${JSON.stringify(path.resolve("scripts/rehearsal/notices-fetch.cjs").replaceAll("\\", "/"))}`,
      NOTICE_FAKE_PORT: String(service.port),
      NEXT_PUBLIC_SITE_URL: APP,
      NEXT_PUBLIC_SUPABASE_URL: API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: SECRET_KEY,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.getPublicKey("base64url"),
      VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()])
        .subarray(-32)
        .toString("base64url"),
      VAPID_SUBJECT: "mailto:ensaio@beltflow.test",
      NOTICE_DISPATCH_SECRET: secret,
      NOTICE_LINK_SECRET: randomBytes(32).toString("hex"),
      RESEND_API_KEY: "chave-ficticia-do-ensaio",
      NOTICE_EMAIL_FROM: "avisos@beltflow.test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let log = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", (chunk) => (log += chunk));

const dispatch = async (authorization = `Bearer ${secret}`) => {
  const before = service.received.length;
  const response = await fetch(`${APP}/notices/dispatch`, {
    method: "POST",
    headers: { authorization },
  });
  return {
    status: response.status,
    cookie: response.headers.get("set-cookie"),
    body: await response.json(),
    sent: service.received.slice(before),
  };
};

try {
  for (let i = 0; ; i += 1) {
    if (/Ready in/.test(log)) break;
    if (i > 120 || app.exitCode !== null) throw new Error(`o app não subiu:\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  psql(
    "create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable as $$ select true $$;",
  );

  const guardian = await login("demo.responsavel@beltflow.test");
  const teacher = await login("demo.professor@beltflow.test");
  const phone = fakePhone();
  const endpoint = "https://web.push.apple.com/ensaio-do-aparelho";
  const device = {
    p_academy_slug: SLUG,
    p_endpoint: endpoint,
    p_p256dh: phone.keys.p256dh,
    p_auth: phone.keys.auth,
  };
  check(
    (await guardian.rpc("register_push_device", device)).status === 204,
    "o responsável liga o aparelho, com o login de verdade",
  );
  check(
    (await guardian.rpc("push_device_status", { p_academy_slug: SLUG, p_endpoint: endpoint }))
      .body === true,
    "e o app diz que está ligado",
  );
  check(
    (await guardian.rpc("register_push_device", { ...device, p_endpoint: "https://127.0.0.1/x" }))
      .body?.message === "push_device_invalid",
    "endereço fora da lista é recusado pela API",
  );
  check(
    (await guardian.table("push_devices")) === 403 && (await teacher.table("notices")) === 403,
    "ninguém lê os aparelhos nem o registro pela API",
  );
  check(
    (await teacher.rpc("claim_notices", { p_since: new Date().toISOString(), p_push: true }))
      .status === 403,
    "nem pede o envio",
  );

  check(
    (await dispatch("Bearer errado")).status === 401,
    "o disparo sem o segredo certo é recusado",
  );
  await dispatch();
  const quiet = await dispatch();
  check(
    quiet.status === 200 && quiet.sent.length === 0 && quiet.cookie === null,
    "sem novidade, a rodada não manda nada nem grava cookie",
  );

  const { body: contexts } = await guardian.rpc("portal_contexts");
  const child = contexts.find((c) => c.academy_slug === SLUG && c.relation === "guardian");
  const TEXT = "Traga o quimono azul na sexta.";
  const sent = await teacher.rpc("send_student_message", {
    p_student_id: child.student_id,
    p_body: TEXT,
  });
  check(sent.status === 200, "o professor manda um recado para o aluno");
  const round = await dispatch();
  const [got] = round.sent.filter((r) => r.path === "/ensaio-do-aparelho");
  const notice = JSON.parse(phone.open(got?.body ?? Buffer.alloc(0)));
  console.log(`     o celular mostrou: ${JSON.stringify(notice)}`);
  check(
    notice.body === "A academia mandou um recado. Toque para ler.",
    "o celular decifra o aviso",
  );
  const page = `/portal/${SLUG}/recados?aluno=${child.student_id}#para-voce`;
  check(notice.url === page, "o toque leva ao recado daquele aluno");
  const names = child.student_name.split(" ").filter((word) => word.length > 3);
  check(
    ![TEXT, ...names].some((text) => JSON.stringify(notice).includes(text)),
    "sem o nome da criança nem o texto do recado",
  );
  const portal = await guardian.rpc("portal_student_messages", {
    p_academy_slug: SLUG,
    p_student_id: child.student_id,
  });
  check(portal.body[0]?.body === TEXT, "que ele lê no portal");
  check((await dispatch()).sent.length === 0, "a rodada seguinte não repete");

  await teacher.rpc("send_student_message", {
    p_student_id: child.student_id,
    p_body: "Outro recado.",
  });
  const [one, two] = await Promise.all([dispatch(), dispatch()]);
  const total = one.body.sent + two.body.sent;
  check(
    total === 1,
    `dois disparos ao mesmo tempo mandam uma vez só (${one.body.sent} e ${two.body.sent})`,
  );

  gone = true;
  await teacher.rpc("send_student_message", {
    p_student_id: child.student_id,
    p_body: "Mais um recado.",
  });
  await dispatch();
  gone = false;
  check(
    psql(`select count(*) from public.push_devices where endpoint = '${endpoint}'`) === "0",
    "o serviço disse que o aparelho não existe mais: ele sai do cadastro",
  );

  await guardian.rpc("register_push_device", device);
  await guardian.logout();
  await teacher.rpc("send_student_message", {
    p_student_id: child.student_id,
    p_body: "Depois de sair.",
  });
  check((await dispatch()).sent.length === 0, "saiu da conta, mesmo sem avisar o app: não recebe");

  // Sem aparelho: a mensalidade que vence em 2 dias vai por e-mail.
  psql(`with chosen as (select i.id from public.invoices i where i.student_id = '${child.student_id}' and i.status in ('open', 'partial') limit 1)
    update public.invoices i set due_on = private.today_in(i.academy_id) + 2, competence = date_trunc('month', private.today_in(i.academy_id) + 2)::date
    from chosen where i.id = chosen.id;`);
  const mails = (await dispatch()).sent
    .filter((r) => r.host === "api.resend.com")
    .map((r) => JSON.parse(r.body.toString()));
  const mail = mails.find((m) => m.to[0] === "demo.responsavel@beltflow.test");
  check(
    /vence em 2 dias/.test(mail?.subject ?? ""),
    `sem aparelho, o lembrete vai por e-mail: "${mail?.subject}"`,
  );
  const link = /<(.+)>/.exec(mail?.headers["List-Unsubscribe"] ?? "")?.[1] ?? APP;
  const asked = await fetch(link);
  const muted = () =>
    psql(
      "select count(*) from public.notice_preferences p join auth.users u on u.id = p.user_id where u.email = 'demo.responsavel@beltflow.test' and 'email' = any (p.muted)",
    );
  check(
    asked.status === 200 && muted() === "0",
    "abrir o link de parar de receber só mostra o botão",
  );
  const stopped = await fetch(link, {
    method: "POST",
    body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
  });
  check(
    stopped.status === 200 && stopped.headers.get("set-cookie") === null && muted() === "1",
    "o botão desliga, sem login",
  );
  check(
    !log.includes("web.push.apple.com") && !log.includes("@beltflow.test"),
    "nenhum endereço nem e-mail no log do app",
  );
} catch (error) {
  console.error(error);
  problems += 1;
} finally {
  app.kill();
  await service.close();
}
console.log(problems === 0 ? "\nConferido." : `\n${problems} problema(s).`);
process.exit(problems === 0 ? 0 : 1);
