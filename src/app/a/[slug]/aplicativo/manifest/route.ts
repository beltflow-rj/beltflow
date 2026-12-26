import type { NextRequest } from "next/server";

import {
  APP_FOR_PARAM,
  APP_FOR_TEAM,
  buildAppManifest,
  isAppleBrowser,
} from "@/lib/app-look/domain";
import { getPublicApp } from "@/lib/public/app";

/**
 * O manifest do aplicativo da academia. Sem sessão e sem cache, como todo /a/*. Muda conforme o navegador (`Vary`): no
 * iPhone, o aplicativo cobre o site inteiro; no Chrome, só a área da academia (docs/sprints/sprint-20/CONTRACT.md, 3).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const headers = { "Cache-Control": "no-store", Vary: "User-Agent" };
  const app = await getPublicApp(slug).catch(() => undefined);
  // Falha do banco: o celular tenta de novo depois, e o aplicativo instalado fica como está.
  if (app === undefined) return new Response(null, { status: 503, headers });
  if (app === null) return new Response(null, { status: 404, headers });
  const manifest = buildAppManifest({
    slug: app.slug,
    look: app.look,
    team: request.nextUrl.searchParams.get(APP_FOR_PARAM) === APP_FOR_TEAM,
    apple: isAppleBrowser(request.headers.get("user-agent")),
  });
  return new Response(JSON.stringify(manifest), {
    headers: { ...headers, "Content-Type": "application/manifest+json; charset=utf-8" },
  });
}
