import type { Instrumentation } from "next";

import { formatRequestError } from "@/lib/http/request-error-log";

// Sprint 10a — registro dos erros do servidor (node_modules/next/dist/docs/app/api-reference/
// file-conventions/instrumentation.md, `onRequestError`). Uma linha por erro no log do servidor, com
// o código (`digest`) que a tela de erro mostra, sem nenhum dado pessoal: o que entra e o que nunca
// entra está em src/lib/http/request-error-log.ts. Nada é mandado para serviço de fora.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(formatRequestError(error, request, context));
};
