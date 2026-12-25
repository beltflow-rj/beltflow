// Tipos de scripts/lib/backup-check.mjs, para o teste em TypeScript.
export function folderRefusal(
  dir: string,
  forbidden: { repo: string; oneDrive: (string | undefined)[] },
  path?: {
    relative(from: string, to: string): string;
    isAbsolute(p: string): boolean;
    sep: string;
  },
): "" | "repo" | "onedrive";
export function fingerprint(bytes: Uint8Array | string): string;
export function decodeText(bytes: Uint8Array): string;
export function isWhole(file: "data.sql" | "schema.sql", text: string): boolean;
export function copySource(
  meta: { source?: unknown } | null | undefined,
): "cloud" | "local" | "unknown";
export function buildCheck(
  schema: string,
  data: string,
): { sql: string; skipped: string[]; unknown: string[] };
export function readCheck(
  stdout: string,
  stderr: string,
): {
  finished: boolean;
  last: string;
  links: number;
  counts: Record<string, number>;
  error: string;
};
export function explainStop(result: { last: string; error: string }): string;
