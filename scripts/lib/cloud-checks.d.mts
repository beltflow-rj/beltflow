// Tipos de scripts/lib/cloud-checks.mjs (Sprint 10b), para o teste em TypeScript.

export type CheckResult = { name: string; ok: boolean; why?: string };
export type MigrationList = { migrations: { local?: string; remote?: string }[] };

export const LOCAL_SECRET_KEY_SHA256: string;
export const LOCAL_PUBLISHABLE_KEY: string;

export const PRODUCTION_SITE_URL: string;
export function checkCloudEnv(
  env: Record<string, string | undefined>,
  expected?: { projectRef?: string; siteUrl?: string; localSecretKeySha256?: string },
): Required<CheckResult>[];
export function parseMigrationList(output: string): MigrationList;
export function checkMigrations(
  listed: MigrationList,
  repoVersions: string[],
): { ok: boolean; missing: string[]; unknown: string[] };
export function migrationVersions(fileNames: string[]): string[];
export function checkSecurityHeaders(
  headers: Record<string, string>,
  opts: { https: boolean },
): CheckResult[];
