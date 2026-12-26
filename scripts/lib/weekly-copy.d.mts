// Tipos de scripts/lib/weekly-copy.mjs, para o teste em TypeScript.
type Copy = {
  dir: string;
  createdAt: number;
  project: string;
  sha256: Record<string, string>;
  stamp: string;
};
type Folder = { name: string; dir: string; createdAt: number; overdue: boolean };
type NamedCopy = Copy & Folder;
export const LIMIT_DAYS: number;
export const RECORD_FILE: string;
export function readBitLocker(output: string): "on" | "off" | "unknown";
export function projectByName(output: string, name: string): string;
export function isSignedOut(attempt: { code: number | null; text: string }): boolean;
export function isShortcut(place: string): boolean;
export function inspectCopy(dir: string): { copy?: Copy; why?: string };
export function sortCopies(
  root: string,
  record: string,
  now: number,
): {
  due: NamedCopy[];
  kept: NamedCopy[];
  future: NamedCopy[];
  strange: (Folder & { why?: string })[];
  photos: Folder[];
};
export function dueDate(copy: { createdAt: number }): Date;
export function removeCopy(copy: { dir: string; createdAt: number; stamp: string }): void;
export function isYes(answer: string): boolean;
export function day(date: Date): string;
export function recordLine(entry: {
  at: Date;
  result: string;
  ms: number;
  folder?: string;
}): string;
export function takeTurn(root: string): Promise<boolean>;
