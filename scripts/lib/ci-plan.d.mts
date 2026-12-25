// Tipos de scripts/lib/ci-plan.mjs, para o teste em TypeScript.

export type Job = "app" | "database" | "browser";

export type Facts = {
  /** Só `true` quando o evento diz, com todas as letras, que o repositório é privado. */
  isPrivate: boolean;
  event: string;
  /** Para onde vai o PR, ou a branch que recebeu o envio. */
  target: string | undefined;
  /** As etiquetas que o PR tem agora. */
  labels: string[];
  /** A etiqueta que acabou de ser posta, só no evento "labeled". */
  newLabel?: string;
  /** O que muda no destino. Só falta quando há dúvida. */
  files: string[];
  /** Por que não dá para confiar na lista de arquivos nem na rodada anterior. */
  doubt?: string;
  /** Depois do merge: o que entrou é, arquivo por arquivo, o que o PR testou, e ele passou. */
  provenByPr?: boolean;
};

export const BROWSER_LABEL: string;
export const MAX_FILES: number;
export const JOBS: Job[];

export function affects(job: Job, path: string): boolean;
export function passed(runs: { conclusion: string | null }[]): boolean;
export function decide(job: Job, facts: Facts): { run: boolean; why: string };
