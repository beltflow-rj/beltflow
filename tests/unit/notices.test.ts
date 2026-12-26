import { createECDH, createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { combineResults, dispatchNotices } from "@/lib/notices/dispatch";
import {
  inviteText,
  NOTICE_KINDS,
  NOTICE_LABELS,
  type NoticeKind,
  noticePath,
  noticeText,
} from "@/lib/notices/domain";
import {
  emailDailyLimit,
  type NoticeEmail,
  renderEmail,
  resendProvider,
} from "@/lib/notices/email";
import type {
  ClaimedNotices,
  NoticeDelivery,
  NoticeGateway,
  NoticeReport,
} from "@/lib/notices/gateway";
import { readUnsubscribeToken, unsubscribeToken } from "@/lib/notices/unsubscribe";
import { retryAfterSeconds, type SendOutcome } from "@/lib/push/send";
import { loadVapid } from "@/lib/push/vapid";

import { fakePhone, fakePushService } from "./support/fake-push";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20270101002900_notices.sql"),
  "utf8",
);
const facts = (
  kind: NoticeKind,
  total = 1,
  onDate: string | null = null,
  untilDate: string | null = null,
) => noticeText({ kind, total, onDate, untilDate, today: "2026-12-31" });

describe("os textos", () => {
  it("a lista de avisos é a do banco, na mesma ordem", () => {
    const body =
      /function private\.notice_kinds\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)?.[1] ?? "";
    expect([...body.matchAll(/\('(\w+)', \d/g)].map((m) => m[1])).toEqual([...NOTICE_KINDS]);
    expect(Object.keys(NOTICE_LABELS).sort()).toEqual([...NOTICE_KINDS].sort());
  });

  it("diz o que houve, com um ou com vários", () => {
    expect(facts("staff_overdue", 2).body).toBe("2 mensalidades atrasaram.");
    expect(facts("staff_overdue").body).toBe("Uma mensalidade atrasou.");
    expect(facts("invoice_due_soon", 1, "2027-01-02").body).toBe(
      "Uma mensalidade vence em 2 dias.",
    );
    expect(facts("invoice_due_soon", 1, "2027-01-01").body).toBe("Uma mensalidade vence amanhã.");
    expect(facts("invoice_due_soon", 3, "2027-01-01").body).toBe(
      "3 mensalidades vencem nos próximos dias.",
    );
    expect(facts("no_class", 1, "2026-12-31", "2027-01-01").body).toBe(
      "Sem aula de 31/12 a 01/01.",
    );
    expect(facts("no_class", 1, "2027-01-02", "2027-01-02").body).toBe("Sem aula em 02/01.");
    expect(facts("announcement", 3).body).toBe("3 recados novos no Mural.");
  });

  it("cada um cabe numa tela bloqueada e leva a uma página daquela academia", () => {
    const student = randomUUID();
    for (const kind of NOTICE_KINDS)
      for (const total of [1, 12]) {
        const { body, action } = facts(kind, total, "2027-01-01", "2027-01-05");
        expect(`${body} ${action}`.length, kind).toBeLessThanOrEqual(90);
        expect(`${body} ${action}`, kind).not.toMatch(/R\$|undefined|null|—/);
        expect(noticePath(kind, "aviso-a", student)).toMatch(/^\/(app|portal)\/aviso-a\/[a-z/-]+/);
      }
    expect(noticePath("student_message", "aviso-a", student)).toBe(
      `/portal/aviso-a/recados?aluno=${student}#para-voce`,
    );
    expect(noticePath("staff_overdue", "aviso-a", student)).toBe("/app/aviso-a/finance/overdue");
  });
});

describe("o convite do Início diz só o que chegaria", () => {
  const all = (over: Partial<Record<NoticeKind, [boolean, boolean]>> = {}) =>
    NOTICE_KINDS.map((kind) => {
      const [academyOn, wanted] = over[kind] ?? [kind !== "invoice_overdue", true];
      return { kind, academyOn, wanted };
    });
  const off: [boolean, boolean] = [false, true];

  it("os padrões da academia", () => {
    expect(inviteText(all(), false)).toBe(
      "Mensalidade perto de vencer, dia sem aula, graduação e recados. Você escolhe quais.",
    );
  });

  it("o que a academia desligou, ou a pessoa, não é prometido", () => {
    const some = all({ invoice_due_soon: off, graduation: [true, false], announcement: off });
    expect(inviteText(some, false)).toBe("Dia sem aula e recados. Você escolhe quais.");
    const one = { ...{ invoice_due_soon: off, no_class: off, graduation: off }, announcement: off };
    expect(inviteText(all(one), false)).toBe("Recados. Desligue quando quiser.");
    expect(inviteText(all({ ...one, student_message: off }), false)).toBeNull();
  });

  it("só o e-mail, ou só o da equipe, não convida o aluno; e o da equipe segue a academia", () => {
    expect(inviteText([{ kind: "email", academyOn: true, wanted: true }], false)).toBeNull();
    const staff = { kind: "staff_overdue" as const, academyOn: true, wanted: true };
    expect(inviteText([staff], false)).toBeNull();
    expect(inviteText([staff], true)).toMatch(/^Quando uma mensalidade atrasar/);
    expect(inviteText([{ ...staff, academyOn: false }], true)).toBeNull();
  });
});

describe("o link de parar de receber", () => {
  const secret = "segredo-ficticio-do-link-0123456789abcdef";
  const [academy, user] = [randomUUID(), randomUUID()];
  it("só vale com a assinatura do servidor", () => {
    const token = unsubscribeToken(academy, user, secret);
    expect(readUnsubscribeToken(token, secret)).toEqual({ academyId: academy, userId: user });
    expect(readUnsubscribeToken(token, `${secret}x`)).toBeNull();
    expect(readUnsubscribeToken(token.replace(user, randomUUID()), secret)).toBeNull();
    for (const bad of [null, "", "a.b.c", `${academy}.${user}.`, `${token}x`, ` ${token}`])
      expect(readUnsubscribeToken(bad, secret)).toBeNull();
  });
});

const email: NoticeEmail = {
  id: randomUUID(),
  to: "mae@beltflow.test",
  academyName: 'Tatame "<b>&\nBcc: x y',
  body: "Uma mensalidade vence em 2 dias.",
  url: "https://app.beltflow.test/portal/x/mensalidades",
  unsubscribeUrl: "https://app.beltflow.test/notices/unsubscribe?t=abc",
};

describe("o e-mail de reserva", () => {
  it("escapa o nome da academia no texto e o limpa no assunto e no remetente", async () => {
    const { subject, html, text } = renderEmail(email);
    expect(subject).toBe("Tatame b & Bcc x y: Uma mensalidade vence em 2 dias.");
    expect(html).toContain("Tatame &quot;&lt;b&gt;&amp;");
    expect(html).not.toContain("<b>");
    for (const part of [html, text]) expect(part).toContain(email.unsubscribeUrl);
  });

  it.each([
    "premio-gratis.com",
    "Pix em www.x.test",
    "http://x",
    "ganhe@premio",
    "Tatame．com．br",
    "bit.ly/abc agora",
  ])("nome com cara de endereço não vai no e-mail: %s", (academyName) => {
    const { from, subject, html, text } = renderEmail({ ...email, academyName });
    expect([from, subject]).toEqual([
      "Sua academia",
      "Sua academia: Uma mensalidade vence em 2 dias.",
    ]);
    for (const part of [html, text]) expect(part).not.toContain(academyName);
  });
  it.each(["Gracie Jr. Centro", "Equipe 5.0", "Tatame & Cia."])(
    "e nome comum continua: %s",
    (academyName) => {
      expect(renderEmail({ ...email, academyName }).subject.startsWith(academyName)).toBe(true);
    },
  );

  it("manda pelo Resend com a chave que impede repetir e o cancelamento de um toque", async () => {
    const fake = await fakePushService(() => ({ status: 200 }));
    const provider = resendProvider(
      { RESEND_API_KEY: "chave-ficticia", NOTICE_EMAIL_FROM: "avisos@beltflow.test" },
      { fetch: fake.fetch },
    );
    expect((await provider?.send(email))?.outcome).toBe("sent");
    const [got] = fake.received;
    expect(got).toMatchObject({ host: "api.resend.com", path: "/emails" });
    expect(got?.headers["idempotency-key"]).toBe(email.id);
    expect(got?.headers.authorization).toBe("Bearer chave-ficticia");
    expect(JSON.parse(got?.body.toString() ?? "")).toMatchObject({
      from: "Tatame b & Bcc x y <avisos@beltflow.test>",
      to: ["mae@beltflow.test"],
      headers: {
        "List-Unsubscribe": `<${email.unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    await fake.close();
  });

  it.each([
    [401, "blocked"],
    [403, "blocked"],
    [422, "failed"],
    [429, "retry"],
    [500, "retry"],
  ] as const)("o Resend responde %i: %s", async (status, outcome) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const provider = resendProvider(
      { RESEND_API_KEY: "chave-ficticia", NOTICE_EMAIL_FROM: "avisos@beltflow.test" },
      { fetch: () => Promise.resolve(new Response("{}", { status })) },
    );
    const answer = await provider?.send({
      id: "a",
      to: "p@beltflow.test",
      academyName: "Academia",
      body: "Sem aula em 20/01.",
      url: "https://x.test/",
      unsubscribeUrl: "https://x.test/",
    });
    expect(answer?.outcome).toBe(outcome);
    // Só a chave recusada vai para o log, sem a chave nem o endereço.
    expect(log.mock.calls).toEqual(
      outcome === "blocked"
        ? [[`e-mail: Resend refused the key or the domain, status ${status}`]]
        : [],
    );
    log.mockRestore();
  });

  it("a mesma chave com outro texto (409): o primeiro pode ter saído, e não se repete", async () => {
    const fake = await fakePushService(() => ({ status: 409 }));
    const env = { RESEND_API_KEY: "chave-ficticia", NOTICE_EMAIL_FROM: "avisos@beltflow.test" };
    expect((await resendProvider(env, { fetch: fake.fetch })?.send(email))?.outcome).toBe(
      "unknown",
    );
    await fake.close();
  });

  it("sem chave ou sem remetente, fica desligado; o limite do dia tem padrão", () => {
    expect(resendProvider({})).toBeNull();
    expect(resendProvider({ RESEND_API_KEY: "x" })).toBeNull();
    expect(
      resendProvider({ RESEND_API_KEY: "x", NOTICE_EMAIL_FROM: "BeltFlow <a@b.test>" }),
    ).toBeNull();
    expect(emailDailyLimit({})).toBe(40);
    expect(emailDailyLimit({ NOTICE_EMAIL_DAILY_LIMIT: "0" })).toBe(0);
    expect(emailDailyLimit({ NOTICE_EMAIL_DAILY_LIMIT: "muitos" })).toBe(40);
  });
});

describe("a rodada", () => {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  const vapid = loadVapid({
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.getPublicKey("base64url"),
    VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()])
      .subarray(-32)
      .toString("base64url"),
    VAPID_SUBJECT: "mailto:avisos@beltflow.test",
  });
  const closers: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const close of closers.splice(0)) await close();
  });

  function delivery(over: Partial<NoticeDelivery> = {}): NoticeDelivery {
    return {
      id: randomUUID(),
      channel: "push",
      kind: "student_message",
      total: 1,
      student_id: null,
      on_date: null,
      until_date: null,
      today: "2027-01-18",
      academy_id: randomUUID(),
      academy_name: "Academia Aviso",
      academy_slug: "aviso-a",
      user_id: randomUUID(),
      dedupe_key: randomUUID(),
      ttl: 3600,
      email: null,
      devices: [],
      ...over,
    };
  }
  /** Um banco de mentira: entrega os lotes na ordem e guarda o que ouviu. */
  function gateway(batches: NoticeDelivery[][]) {
    const claims: { push: boolean; emailLimit: number }[] = [];
    const reports: NoticeReport[] = [];
    const fake: NoticeGateway = {
      claim: (options): Promise<ClaimedNotices> => {
        claims.push(options);
        const deliveries = batches.shift();
        return Promise.resolve({ done: !deliveries, deliveries: deliveries ?? [] });
      },
      report: (report) => Promise.resolve(Boolean(reports.push(report))),
      stopEmails: () => Promise.resolve(true),
    };
    return { fake, claims, reports };
  }
  const base = {
    siteUrl: (path: string) => `https://app.beltflow.test${path}`,
    vapid,
    email: null,
  };

  it("o celular recebe o título, o texto e o destino; nada além disso", async () => {
    const service = await fakePushService();
    closers.push(service.close);
    const phone = fakePhone();
    const d = delivery({
      devices: [{ id: randomUUID(), endpoint: "https://web.push.apple.com/a", ...phone.keys }],
    });
    const { fake, reports } = gateway([[d], []]);
    const summary = await dispatchNotices({ ...base, gateway: fake, fetch: service.fetch });
    expect(summary).toEqual({
      sent: 1,
      unknown: 0,
      retry: 0,
      failed: 0,
      unreported: 0,
      unsent: 0,
      finished: true,
    });
    expect(JSON.parse(phone.open(service.received[0]?.body ?? Buffer.alloc(0)))).toEqual({
      title: "Academia Aviso",
      body: "A academia mandou um recado. Toque para ler.",
      url: "/portal/aviso-a/recados#para-voce",
      tag: "aviso-a:student_message",
    });
    const child = randomUUID();
    await dispatchNotices({
      ...base,
      gateway: gateway([[{ ...d, student_id: child }]]).fake,
      fetch: service.fetch,
    });
    const second = JSON.parse(phone.open(service.received[1]?.body ?? Buffer.alloc(0)));
    expect(second.tag, "o recado de um filho não toma o lugar do outro").toBe(
      `aviso-a:student_message:${child}`,
    );
    expect(service.received[0]?.headers.topic).toMatch(/^[\w-]{32}$/);
    expect(service.received[0]?.headers.topic).not.toBe(
      createHash("sha256").update("aviso-a:student_message").digest("base64url").slice(0, 32),
    );
    expect(reports).toEqual([{ id: d.id, outcome: "sent", gone: [], retryAfter: null }]);
  });

  it("o serviço vê o mesmo tamanho em todo aviso, e o Topic não diz o assunto, a pessoa nem o dia", async () => {
    const service = await fakePushService();
    closers.push(service.close);
    const devices = [
      { id: randomUUID(), endpoint: "https://fcm.googleapis.com/a", ...fakePhone().keys },
    ];
    const user = { user_id: randomUUID(), devices };
    const all = NOTICE_KINDS.map((kind) =>
      delivery({ ...user, kind, on_date: "2027-01-20", student_id: randomUUID() }),
    );
    const same = delivery({ ...user, kind: "graduation" });
    const again = { ...same, id: randomUUID() };
    const others = [
      { ...same, user_id: randomUUID() },
      { ...same, today: "2027-01-19" },
    ];
    for (const d of [...all, same, again, ...others])
      await dispatchNotices({ ...base, gateway: gateway([[d]]).fake, fetch: service.fetch });
    expect(new Set(service.received.map((r) => r.body.length))).toEqual(new Set([1127]));
    const topics = service.received.map((r) => r.headers.topic);
    expect(topics.at(-4)).toBe(topics.at(-3));
    expect(new Set(topics).size).toBe(topics.length - 1);
  });

  it("conta ao banco os aparelhos que não existem mais, e o aviso saiu se chegou em um", async () => {
    const service = await fakePushService(({ path }) => ({
      status: path === "/velho" ? 410 : 201,
    }));
    closers.push(service.close);
    const [old, current] = ["velho", "novo"].map((name) => ({
      id: randomUUID(),
      endpoint: `https://web.push.apple.com/${name}`,
      ...fakePhone().keys,
    }));
    if (!old || !current) throw new Error("cenário");
    const { fake, reports } = gateway([
      [delivery({ devices: [old, current] }), delivery({ devices: [old] })],
    ]);
    await dispatchNotices({ ...base, gateway: fake, fetch: service.fetch });
    expect(reports.map(({ outcome, gone }) => ({ outcome, gone }))).toEqual(
      expect.arrayContaining([
        { outcome: "sent", gone: [old.id] },
        { outcome: "retry", gone: [old.id] },
      ]),
    );
  });

  const mixed: [SendOutcome[], string][] = [
    [["sent", "retry"], "sent"],
    [["unknown", "retry"], "unknown"],
    [["retry", "failed"], "retry"],
    [["gone", "gone"], "retry"],
    [["gone", "failed"], "failed"],
  ];
  it.each(mixed)("%j vira %s", (outcomes, expected) => {
    const results = outcomes.map((outcome) => ({ outcome, status: null, retryAfter: null }));
    expect(combineResults(results).outcome).toBe(expected);
  });

  it("o e-mail vai um de cada vez, com o link da pessoa; provedor recusando, para na rodada", async () => {
    const sent: NoticeEmail[] = [];
    let answer: SendOutcome = "sent";
    const mails = [1, 2].map((n) =>
      delivery({
        channel: "email",
        kind: "no_class",
        on_date: "2027-01-20",
        until_date: "2027-01-20",
        email: `p${n}@beltflow.test`,
      }),
    );
    const { fake, claims } = gateway([[...mails], []]);
    const provider = {
      send: (message: NoticeEmail) => {
        sent.push(message);
        const outcome = answer;
        answer = "retry";
        return Promise.resolve({ outcome, status: null, retryAfter: null });
      },
    };
    const summary = await dispatchNotices({
      ...base,
      vapid: null,
      gateway: fake,
      email: { provider, dailyLimit: 40, unsubscribeUrl: (d) => `https://x.test/${d.user_id}` },
    });
    expect(summary).toMatchObject({ sent: 1, retry: 1 });
    expect(sent[0]?.id).toBe(mails[0]?.dedupe_key);
    expect(sent[0]).toMatchObject({
      to: "p1@beltflow.test",
      body: "Sem aula em 20/01.",
      url: "https://app.beltflow.test/portal/aviso-a/horarios",
      unsubscribeUrl: `https://x.test/${mails[0]?.user_id}`,
    });
    expect(claims.map(({ push, emailLimit }) => [push, emailLimit])).toEqual([
      [false, 40],
      [false, 0],
      [false, 0],
    ]);
  });

  it("e-mail lento: para no tempo, para no primeiro sem resposta, e o que não saiu volta sem gastar o limite", async () => {
    const mail = () =>
      delivery({
        channel: "email",
        kind: "no_class",
        on_date: "2027-01-20",
        email: "p@beltflow.test",
      });
    for (const [outcome, step, expected] of [
      ["sent", 16_000, ["sent", "sent", "sent", "unsent", "unsent"]],
      ["unknown", 6000, ["unknown", "unsent", "unsent", "unsent", "unsent"]],
      ["retry", 100, ["retry", "unsent", "unsent", "unsent", "unsent"]],
      // Chave ou domínio recusados pelo Resend: nada é dado como falho, e nenhum outro sai na rodada.
      ["blocked", 100, ["unsent", "unsent", "unsent", "unsent", "unsent"]],
    ] as const) {
      let clock = 0;
      const { fake, claims, reports } = gateway([Array.from({ length: 5 }, mail), []]);
      const provider = {
        send: () => {
          clock += step;
          return Promise.resolve({ outcome, status: null, retryAfter: null });
        },
      };
      const summary = await dispatchNotices({
        ...base,
        vapid: null,
        gateway: fake,
        now: () => clock,
        email: { provider, dailyLimit: 40, unsubscribeUrl: () => "https://x.test/" },
      });
      expect(
        reports.map((r) => r.outcome),
        outcome,
      ).toEqual(expected);
      expect(summary.unsent, outcome).toBe(expected.filter((e) => e === "unsent").length);
      expect(clock, "nada começa depois de 45 s: 48 s no pior caso daqui").toBeLessThanOrEqual(
        48_000,
      );
      if (outcome !== "sent") expect(claims[1]?.emailLimit, outcome).toBe(0);
    }
  });

  it("não começa outro lote depois do tempo", async () => {
    let clock = 0;
    const { fake, claims } = gateway(Array.from({ length: 50 }, () => []));
    const summary = await dispatchNotices({ ...base, gateway: fake, now: () => (clock += 5000) });
    expect(summary.finished).toBe(false);
    expect(claims.length).toBeLessThanOrEqual(7);
  });

  it("um relato que o banco não recebeu não derruba os outros", async () => {
    const { fake } = gateway([[delivery(), delivery()]]);
    fake.report = () => Promise.reject(new Error("caiu"));
    expect(await dispatchNotices({ ...base, gateway: fake })).toMatchObject({
      unreported: 2,
      finished: true,
    });
  });
});

it("o Retry-After em segundos ou em data", () => {
  const now = Date.parse("2027-01-18T12:00:00Z");
  const read = (value: string) => retryAfterSeconds(new Headers({ "retry-after": value }), now);
  expect(read("90")).toBe(90);
  expect(read("Mon, 18 Jan 2027 12:02:00 GMT")).toBe(120);
  expect(read("ontem")).toBeNull();
  expect(read("0")).toBeNull();
});
