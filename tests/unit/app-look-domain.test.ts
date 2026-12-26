import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  APP_LOOK_LIMITS,
  APP_LOOK_STATUS_LABELS,
  type AppLook,
  BELTFLOW_LOOK,
  buildAppManifest,
  groupMessage,
  installDevice,
  isAppleBrowser,
  missingForApp,
} from "@/lib/app-look/domain";
import { can, ROLE_LABELS, type AcademyRole } from "@/lib/permissions/roles";

// Sprint 20a — o manifest de cada academia e o reconhecimento do aparelho (docs/sprints/sprint-20/CONTRACT.md, seção 3).

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.0",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  android:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  androidInside:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
};

const LOOK: AppLook = {
  ...BELTFLOW_LOOK,
  shortName: "Time A",
  appName: "Time A Jiu-Jitsu",
  color: "#aa0000",
};
const manifest = (slug: string, team = false, apple = false) =>
  buildAppManifest({ slug, look: LOOK, team, apple });

describe("o manifest de cada academia", () => {
  it("leva o nome, a cor e os ícones que o Android pede", () => {
    const m = manifest("time-a");
    expect(m).toMatchObject({
      name: "Time A Jiu-Jitsu",
      short_name: "Time A",
      theme_color: "#aa0000",
      background_color: "#aa0000",
      display: "standalone",
    });
    expect(m.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
  });

  it("no Android, duas academias são dois aplicativos: outro id, e áreas que não se cruzam", () => {
    const all = [
      manifest("time-a"),
      manifest("time-b"),
      manifest("time-a", true),
      manifest("time-b", true),
    ];
    expect(new Set(all.map((m) => m.id)).size).toBe(4);
    for (const one of all) {
      expect(one.start_url.startsWith(one.scope), one.id).toBe(true);
      for (const other of all)
        if (one !== other)
          expect(other.scope.startsWith(one.scope), `${one.id} ${other.id}`).toBe(false);
    }
  });

  it("no iPhone, um aplicativo por academia, que cobre o site todo e serve à equipe e ao aluno", () => {
    const student = manifest("time-a", false, true);
    expect(student.scope).toBe("/");
    expect(student.start_url).toBe("/portal/time-a/abrir");
    expect(manifest("time-a", true, true)).toEqual(student);
    expect(manifest("time-b", false, true).id).not.toBe(student.id);
  });
});

describe("o aparelho de quem abriu", () => {
  const [inside, otherBrowser] = [true, true];
  it.each([
    ["iphone", { device: "iphone" }],
    ["iphoneChrome", { device: "iphone", otherBrowser }],
    ["iphoneInstagram", { device: "iphone", inside }],
    ["android", { device: "android" }],
    ["androidInside", { device: "android", inside }],
    ["samsung", { device: "android", samsung: true }],
    ["mac", { device: "computer" }],
    ["windows", { device: "computer" }],
  ] as const)("%s: %o", (ua, seen) =>
    expect(installDevice(UA[ua])).toEqual({
      ...{ inside: false, otherBrowser: false, samsung: false },
      ...seen,
    }),
  );

  it("dentro de outro aplicativo, o aparelho continua sendo o dele", () => {
    const apps = ["Instagram 390.0", "[FBAN/FBIOS;FBAV/480.0]", "WhatsApp/2.25", "LinkedInApp"];
    for (const app of apps) {
      expect(installDevice(`${UA.iphone} ${app}`), app).toMatchObject({ device: "iphone", inside });
      expect(installDevice(`${UA.android} ${app}`)).toMatchObject({ device: "android", inside });
      // O iPad se apresenta como Mac, também lá dentro.
      expect(installDevice(`${UA.mac} ${app}`)).toMatchObject({ device: "ipad", inside });
    }
    // A janela que não se identifica: no iPhone, só o navegador de verdade diz Safari.
    const bare = UA.iphone.replace(/ Version.*$/, " Mobile/15E148");
    expect(installDevice(bare)).toMatchObject({ device: "iphone", inside });
  });

  it("iPad: pelo nome antigo ou, com cara de Mac, pelo toque na tela", () => {
    const old = UA.iphone.replace("iPhone; CPU iPhone OS", "iPad; CPU OS");
    expect(installDevice(old)).toMatchObject({
      device: "ipad",
      inside: false,
      otherBrowser: false,
    });
    const touch = (ua: string) => installDevice(ua, { touchMac: true });
    expect(touch(UA.mac)).toMatchObject({ device: "ipad", inside: false, otherBrowser: false });
    expect(touch(UA.mac.replace("Version/26.0", "CriOS/140.0"))).toMatchObject({ otherBrowser });
    expect(touch(UA.windows).device).toBe("computer");
  });

  it("sem user-agent: computador, e não navegador da Apple", () => {
    expect(installDevice(null).device).toBe("computer");
    expect(isAppleBrowser(undefined)).toBe(false);
  });

  it("navegador da Apple: iPhone em qualquer navegador e o Safari do Mac", () => {
    const apple = Object.entries(UA).filter(([, ua]) => isAppleBrowser(ua));
    expect(apple.map(([name]) => name)).toEqual([
      "iphone",
      "iphoneChrome",
      "iphoneInstagram",
      "mac",
    ]);
  });
});

describe("os textos", () => {
  it("a mensagem do grupo diz o nome que aparece no celular e termina no link", () => {
    const url = "https://beltflow.test/a/time-a/aplicativo";
    const own = groupMessage({ academyName: "Time A", look: LOOK, url });
    expect(own).toContain("com o nome Time A.");
    expect(own.endsWith(`\n\n${url}`)).toBe(true);
    expect(groupMessage({ academyName: "Time A", look: BELTFLOW_LOOK, url })).toContain(
      "com o nome BeltFlow.",
    );
    expect(own).not.toMatch(/[—–]/);
  });

  it("o que falta segue a situação", () => {
    expect(missingForApp(null, false)).toEqual(["O logo, o nome curto e a cor"]);
    expect(missingForApp({ iconSet: null, status: "draft" }, false)).toHaveLength(2);
    expect(missingForApp({ iconSet: "x", status: "draft" }, true)).toEqual([
      "Mandar para o dono aprovar",
    ]);
    expect(missingForApp({ iconSet: "x", status: "waiting" }, false)).toEqual(["O dono aprovar"]);
    expect(missingForApp(null, true)).toEqual([]);
  });
});

describe("o espelho do banco", () => {
  const sql = readFileSync("supabase/migrations/20270101002700_academy_app.sql", "utf8");
  it("os limites e as situações são os do banco", () => {
    expect(sql).toContain(`char_length(short_name) between 2 and ${APP_LOOK_LIMITS.shortName} `);
    expect(sql).toContain(`char_length(app_name) between 2 and ${APP_LOOK_LIMITS.appName} `);
    for (const [status, label] of Object.entries(APP_LOOK_STATUS_LABELS))
      expect(sql).toContain(`('app_look_status', '${status}', '${label}')`);
  });
  it("só o dono aprova", () => {
    const roles = Object.keys(ROLE_LABELS) as AcademyRole[];
    expect(roles.filter((role) => can.approveAppLook(role))).toEqual(["owner"]);
  });
});
