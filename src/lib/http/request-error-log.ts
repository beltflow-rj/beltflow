// Sprint 10a — a linha de log de um erro do servidor (plano, seção 7, "Erros"; contrato 10a,
// seção 2). A tela de erro mostra o `digest` do Next ("Código do erro"); a pessoa manda o código
// pelo "Fale com a BeltFlow", e a equipe acha a linha no log do servidor por ele.
//
// O que entra: o digest, o método, a ROTA (o arquivo, ex.: /app/[academySlug]/students/[studentId]),
// o tipo da rota (render, route, action, proxy), o nome da classe do erro (TypeError, Error) e o slug
// da academia (só letras minúsculas, números e hífen). O que NUNCA entra: a mensagem do erro (pode
// carregar dado do banco ou do formulário), a pilha, o caminho concreto e a query (o convite do
// portal leva o token na URL; a ficha leva o id do aluno), o corpo, os cabeçalhos e os cookies,
// e-mail ou nome de ninguém.

export type RequestErrorInfo = { path: string; method: string };
export type RequestErrorContext = { routePath?: string; routeType?: string };

const DIGEST = /^[A-Za-z0-9_-]{1,64}$/;
const METHOD = /^[A-Z]{1,10}$/;
const ROUTE_PATH = /^[A-Za-z0-9_\-/[\]().@]{1,200}$/;
const ROUTE_TYPE = /^(render|route|action|proxy)$/;
const ERROR_NAME = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;
const ACADEMY_PATH = /^\/(?:app|portal|a)\/([a-z0-9-]{1,63})(?:[/?#]|$)/;

function digestOf(error: unknown): string {
  if (error === null || typeof error !== "object" || !("digest" in error)) return "-";
  const digest = String((error as { digest: unknown }).digest);
  return DIGEST.test(digest) ? digest : "-";
}

function nameOf(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  return ERROR_NAME.test(error.name) ? error.name : "Error";
}

/** O slug da academia do caminho pedido (/app/<slug>, /portal/<slug> ou /a/<slug>), ou "-". */
export function academySlugOf(path: string): string {
  return ACADEMY_PATH.exec(path)?.[1] ?? "-";
}

const pick = (value: string | undefined, pattern: RegExp) =>
  value !== undefined && pattern.test(value) ? value : "-";

/**
 * O que qualquer pessoa de fora provoca, ou que sai a cada publicação: um formulário torto, de outro site, ou de uma página de
 * versão antiga. Fica no log; não vira e-mail, senão um robô gastaria as vagas dos erros de verdade.
 */
const OUTSIDE_NOISE =
  /^(Failed to find Server Action|Invalid Server Actions request|Failed to parse body as FormData|Unexpected end of form|Malformed part header)/;
export function isOutsideNoise(error: unknown): boolean {
  return error instanceof Error && OUTSIDE_NOISE.test(error.message);
}

/** O que o log e o aviso por e-mail podem levar, já conferido campo a campo. */
export function requestErrorFields(
  error: unknown,
  request: RequestErrorInfo,
  context: RequestErrorContext,
) {
  return {
    digest: digestOf(error),
    method: pick(request.method, METHOD),
    route: pick(context.routePath, ROUTE_PATH),
    type: pick(context.routeType, ROUTE_TYPE),
    error: nameOf(error),
    academy: academySlugOf(request.path),
  };
}

/** A linha do log, sem dado pessoal. */
export function formatRequestError(
  error: unknown,
  request: RequestErrorInfo,
  context: RequestErrorContext,
): string {
  const fields = Object.entries(requestErrorFields(error, request, context));
  return ["[request-error]", ...fields.map(([name, value]) => `${name}=${value}`)].join(" ");
}
