// Tipos de scripts/lib/api-compat.mjs, para o teste em TypeScript.

export type Finding = { id: string; text: string; breaks: boolean };
export function compareApi(before: string, after: string): Finding[];
export function applyExceptions(
  findings: Finding[],
  exceptions: Record<string, unknown>,
): { breaks: Finding[]; notes: Finding[]; accepted: Finding[]; unused: string[] };
