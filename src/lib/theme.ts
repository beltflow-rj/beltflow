/**
 * As três versões visuais (Sprint 13). As cores ficam em src/app/globals.css, por `data-theme`; aqui só a
 * lista, o cookie e a leitura da escolha. É preferência de aparência: nunca decide acesso a nada.
 */
export const THEMES = ["light", "dark", "blue"] as const;
export type Theme = (typeof THEMES)[number];

/** Quem nunca escolheu vê o Claro, seja qual for o modo do aparelho (decisão T1 do fundador). */
export const DEFAULT_THEME: Theme = "light";

export const THEME_LABEL: Record<Theme, string> = { light: "Claro", dark: "Escuro", blue: "Azul" };

/** O --background de cada versão (o teste confere com o CSS). */
export const THEME_COLOR: Record<Theme, string> = {
  light: "#ffffff",
  dark: "#17181b",
  blue: "#0b1424",
};

/** Guardado no aparelho (decisão T2), sem dado da pessoa. */
export const THEME_COOKIE = "beltflow-theme";
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Valor de fora (cookie ou formulário): o que não for uma das três volta `null`. */
export function parseTheme(value: unknown): Theme | null {
  return THEMES.find((theme) => theme === value) ?? null;
}

/** O site público da academia (/a/<slug>) não lê cookie nenhum e fica sempre no Claro (ADR-0011). */
export function isPublicSitePath(pathname: string | null | undefined): boolean {
  return pathname === "/a" || Boolean(pathname?.startsWith("/a/"));
}
