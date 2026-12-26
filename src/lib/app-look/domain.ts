// Sprint 20a — o aplicativo de cada academia (docs/sprints/sprint-20/CONTRACT.md). Só textos, caminhos e o manifest:
// nada aqui lê o banco. Os limites são os dos CHECKs de academy_app_looks.

export const APP_LOOK_LIMITS = { shortName: 12, appName: 60 } as const;
export const APP_COLOR = /^#[0-9a-f]{6}$/;

export const APP_LOOK_STATUSES = ["draft", "waiting", "published", "replaced"] as const;
export type AppLookStatus = (typeof APP_LOOK_STATUSES)[number];
export const APP_LOOK_STATUS_LABELS: Record<AppLookStatus, string> = {
  draft: "Rascunho",
  waiting: "Esperando o dono",
  published: "Publicado",
  replaced: "Fora de uso",
};

/** Os arquivos de cada ícone, na pasta <academy_id>/<icon_set> do bucket app-icons. */
export const APP_ICON_FILES = ["source", "192", "512", "maskable-512", "apple-180"] as const;
export type AppIconFile = (typeof APP_ICON_FILES)[number];

/** O que aparece no celular. Os ícones já são endereços completos, ou caminhos deste site. */
export type AppLook = {
  shortName: string;
  appName: string;
  color: string;
  icons: Record<Exclude<AppIconFile, "source">, string>;
};

/** Quem não tem aparência própria usa a da BeltFlow, com tudo funcionando igual (PG0). */
export const BELTFLOW_LOOK: AppLook = {
  shortName: "BeltFlow",
  appName: "BeltFlow",
  color: "#1b3a6b",
  icons: {
    "192": "/brand/beltflow-icone-app-192.png",
    "512": "/brand/beltflow-icone-mascaravel-512.png",
    "maskable-512": "/brand/beltflow-icone-mascaravel-512.png",
    "apple-180": "/apple-icon.png",
  },
};

/** `?para=equipe`: o mesmo aplicativo, com a área do painel. */
export const APP_FOR_PARAM = "para";
export const APP_FOR_TEAM = "equipe";

const forTeam = (path: string, team: boolean) =>
  team ? `${path}?${APP_FOR_PARAM}=${APP_FOR_TEAM}` : path;

/** A página pública "Baixe o aplicativo". */
export const appPagePath = (slug: string, team = false) => forTeam(`/a/${slug}/aplicativo`, team);
export const appManifestPath = (slug: string, team = false) =>
  forTeam(`/a/${slug}/aplicativo/manifest`, team);
/** O ícone do iPhone, num endereço que não muda com a aparência. */
export const appIconPath = (slug: string) => `/a/${slug}/aplicativo/icone`;
export const appSheetPath = (slug: string) => `/a/${slug}/aplicativo/folha`;
/** Por onde o aplicativo abre: quem é da equipe vai ao painel, quem é aluno, ao portal. */
export const appDoorPath = (slug: string) => `/portal/${slug}/abrir`;
export const teamAppPath = (slug: string) => `/app/${slug}/students/app`;
export const platformAppPath = (slug: string) => `/platform/academies/${slug}/app`;

/**
 * O navegador é o da Apple (iPhone, iPad ou o Safari do Mac)? Nele cabem vários aplicativos do mesmo site, e o
 * aplicativo pode cobrir o site inteiro. No Chrome, o primeiro que cobrisse tudo impediria os outros.
 */
export function isAppleBrowser(userAgent: string | null | undefined): boolean {
  const ua = userAgent ?? "";
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrom(e|ium)\//.test(ua);
}

/** O iPad se apresenta como um Mac: o toque na tela é o que diz que não é. */
export const isTouchMac = (userAgent: string, touchPoints: number): boolean =>
  /Macintosh/.test(userAgent) && touchPoints > 1;

/** O manifest da academia. `team` só faz diferença fora dos aparelhos da Apple, onde um aplicativo serve a todos. */
export function buildAppManifest({
  slug,
  look,
  team,
  apple,
}: {
  slug: string;
  look: AppLook;
  team: boolean;
  apple: boolean;
}) {
  const teamApp = team && !apple;
  return {
    // A identidade do aplicativo instalado: não muda nunca, senão quem já instalou fica com dois.
    id: appPagePath(slug, teamApp),
    name: look.appName,
    short_name: look.shortName,
    lang: "pt-BR",
    display: "standalone",
    start_url: teamApp ? `/app/${slug}` : appDoorPath(slug),
    scope: apple ? "/" : teamApp ? `/app/${slug}` : `/portal/${slug}`,
    background_color: look.color,
    theme_color: look.color,
    icons: [
      { src: look.icons["192"], sizes: "192x192", type: "image/png", purpose: "any" },
      { src: look.icons["512"], sizes: "512x512", type: "image/png", purpose: "any" },
      { src: look.icons["maskable-512"], sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** De onde a pessoa abriu a página, pelo navegador: o aparelho decide os passos, e o resto, o que dizer antes deles. */
export type InstallDevice = {
  device: "iphone" | "ipad" | "android" | "computer";
  /** Dentro de outro aplicativo (Instagram, WhatsApp, Facebook): dali não dá para instalar. */
  inside: boolean;
  /** iPhone ou iPad, num navegador que não é o Safari. */
  otherBrowser: boolean;
  /** O navegador da Samsung, com o menu em outro lugar e outros nomes. */
  samsung: boolean;
};

const INSIDE_APP =
  /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|LinkedInApp|Snapchat|musical_ly|BytedanceWebview|; wv\)/;
const OTHER_ON_APPLE = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|Brave/;

/** `touchMac`: o iPad se apresenta como um Mac, e só o toque na tela, visto no navegador, diz que não é. */
export function installDevice(
  userAgent: string | null | undefined,
  { touchMac = false } = {},
): InstallDevice {
  const ua = userAgent ?? "";
  const inside = INSIDE_APP.test(ua);
  const mac = /Macintosh/.test(ua);
  const device = /iPhone|iPod/.test(ua)
    ? "iphone"
    : // Nenhum desses aplicativos abre links num Mac.
      /iPad/.test(ua) || (mac && (touchMac || inside))
      ? "ipad"
      : /Android/.test(ua)
        ? "android"
        : "computer";
  if (device !== "iphone" && device !== "ipad")
    return { device, inside, otherBrowser: false, samsung: /SamsungBrowser/.test(ua) };
  const otherBrowser = OTHER_ON_APPLE.test(ua);
  // Todo navegador do iPhone diz "Safari"; a janela dentro de um aplicativo, não.
  return {
    device,
    inside: inside || (!otherBrowser && !/Safari\//.test(ua)),
    otherBrowser,
    samsung: false,
  };
}

/** A mensagem que o mestre cola no grupo. O texto cabe numa tela, e o link fica sozinho no fim, para virar toque. */
export function groupMessage({
  academyName,
  look,
  url,
}: {
  academyName: string;
  look: AppLook;
  url: string;
}): string {
  const icon =
    look.appName === BELTFLOW_LOOK.appName
      ? "Ele aparece no celular com o nome BeltFlow."
      : `Ele aparece no celular com o nome ${look.shortName}.`;
  return `Oss! O aplicativo da ${academyName} já pode ir para o seu celular. Nele você vê treinos, horários, mensalidades e recados. ${icon} Não precisa de loja: toque no link e siga os passos.\n\n${url}`;
}

/** O pedido de material ao mestre, para a equipe BeltFlow copiar. */
export function materialRequest(academyName: string): string {
  return `Oss! Vamos preparar o aplicativo da ${academyName}, com a cara da academia. Preciso de quatro coisas:

1. O logo em boa qualidade. O melhor é o arquivo do designer, em PNG com fundo transparente. Foto do quadro ou print não serve.
2. O nome curto, que fica debaixo do ícone: até 12 letras, contando os espaços.
3. A cor de fundo do ícone.
4. Quem aprova. No sistema, quem aprova é a conta do dono.

Quando estiver pronto, eu mando a prévia para aprovar.`;
}

/** O aviso ao dono, com o link de onde ele aprova. */
export function approvalMessage(academyName: string, url: string): string {
  return `Oss! O aplicativo da ${academyName} está pronto para você conferir. Veja o ícone, o nome e a cor, e toque em Aprovar:\n\n${url}`;
}

/** O que ainda falta para a academia ter o próprio aplicativo. */
export function missingForApp(
  open: { iconSet: string | null; status: AppLookStatus } | null,
  published: boolean,
): string[] {
  if (!open) return published ? [] : ["O logo, o nome curto e a cor"];
  if (!open.iconSet) return ["O logo em boa qualidade", "Mandar para o dono aprovar"];
  return open.status === "draft" ? ["Mandar para o dono aprovar"] : ["O dono aprovar"];
}
