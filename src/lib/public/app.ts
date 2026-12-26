import "server-only";

import { cache } from "react";

import { type AppIconFile, type AppLook, APP_COLOR, BELTFLOW_LOOK } from "@/lib/app-look/domain";
import { publicEnv } from "@/lib/env";
import { anonClient, publicSlug } from "@/lib/public/anon";

// Sprint 20a — o que qualquer pessoa vê do aplicativo de uma academia: o nome dela e, com aparência publicada, os nomes,
// a cor e o ícone. Sempre pelo cliente sem sessão, e só `.rpc("public_app")` (teste estático em
// tests/unit/app-look-public.test.ts). Não depende do site publicado.

export const APP_ICONS_BUCKET = "app-icons";

const ICON_FOLDER = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;

/** URL pública de um arquivo do ícone. `folder`: <academy_id>/<icon_set>. */
export function appIconUrl(folder: string, file: AppIconFile): string {
  return new URL(
    `/storage/v1/object/public/${APP_ICONS_BUCKET}/${folder}/${file}.png`,
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
  ).toString();
}

/** A aparência a partir da pasta do ícone, com os quatro tamanhos. */
export function lookFrom(
  shortName: string,
  appName: string,
  color: string,
  folder: string,
): AppLook {
  return {
    shortName,
    appName,
    color,
    icons: {
      "192": appIconUrl(folder, "192"),
      "512": appIconUrl(folder, "512"),
      "maskable-512": appIconUrl(folder, "maskable-512"),
      "apple-180": appIconUrl(folder, "apple-180"),
    },
  };
}

export type PublicApp = {
  slug: string;
  academyName: string;
  look: AppLook;
  /** false: vale o nome e o ícone da BeltFlow. */
  own: boolean;
};

/** Confere cada campo que veio do banco: qualquer coisa fora do formato vale a aparência da BeltFlow. */
function readLook(value: unknown): AppLook | null {
  if (value === null || typeof value !== "object") return null;
  const { short_name, app_name, color, icon } = value as Record<string, unknown>;
  if (typeof short_name !== "string" || typeof app_name !== "string") return null;
  if (typeof color !== "string" || !APP_COLOR.test(color)) return null;
  if (typeof icon !== "string" || !ICON_FOLDER.test(icon)) return null;
  return lookFrom(short_name, app_name, color, icon);
}

/** O aplicativo da academia, ou `null` (não existe, suspensa ou endereço inválido: o mesmo 404). */
export const getPublicApp = cache(async (slug: string): Promise<PublicApp | null> => {
  const normalized = publicSlug(slug);
  if (!normalized) return null;
  const { data, error } = await anonClient().rpc("public_app", { p_slug: normalized });
  if (error) throw new Error("Falha ao carregar o aplicativo da academia.");
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const { name, look } = data;
  if (typeof name !== "string") return null;
  const own = readLook(look);
  return { slug: normalized, academyName: name, look: own ?? BELTFLOW_LOOK, own: own !== null };
});
