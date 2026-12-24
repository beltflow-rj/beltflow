import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";

import { PATHNAME_HEADER } from "@/lib/request-path";
import { DEFAULT_THEME, isPublicSitePath, parseTheme, THEME_COOKIE, type Theme } from "@/lib/theme";

/** A versão visual deste pedido, para o <html> já sair do servidor na cor certa, sem piscar. */
export const currentTheme = cache(async (): Promise<Theme> => {
  if (isPublicSitePath((await headers()).get(PATHNAME_HEADER))) return DEFAULT_THEME;
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value) ?? DEFAULT_THEME;
});
