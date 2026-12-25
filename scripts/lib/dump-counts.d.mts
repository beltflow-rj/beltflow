// Tipos de scripts/lib/dump-counts.mjs (Sprint 10b), para o teste em TypeScript.
export const COUNTED_SCHEMAS: string[];
export const COPY_LINE: RegExp;
export const COUNT_ROWS_SQL: string;
export function countCopyRows(sql: string): Record<string, number>;
export function parseCounts(output: string): Record<string, number>;
export function compareCounts(
  expected: Record<string, number>,
  found: Record<string, number>,
): { tables: number; rows: number; diffs: string[] };
