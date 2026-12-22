export type AdvisorList = Record<string, string[]>;
export const LINTS: { name: string; title: string; why: string }[];
export function groupRows(rows: string[]): AdvisorList;
export function renderDoc(expected: AdvisorList, migration: string): string;
export function parseDoc(text: string): AdvisorList;
export function parseAdvisors(text: string): AdvisorList;
export function compareAdvisors(
  expected: AdvisorList,
  found: AdvisorList,
): { unexpected: string[]; missing: string[]; auth: string[] };
