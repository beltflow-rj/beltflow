import type { Instrumentation } from "next";

import { installFailureHook, reportFailure } from "@/lib/alerts/hook";
import {
  formatRequestError,
  isOutsideNoise,
  requestErrorFields,
} from "@/lib/http/request-error-log";

// Sprint 21a — o aviso por e-mail à equipe BeltFlow (src/lib/alerts). Sem as chaves, fica só o log.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { createFailureAlerts, keepAlive } = await import("@/lib/alerts/failure");
  const alertFailure = createFailureAlerts();
  installFailureHook((failure) => keepAlive(alertFailure(failure)));
}

// Sprint 10a — registro dos erros do servidor (node_modules/next/dist/docs/app/api-reference/
// file-conventions/instrumentation.md, `onRequestError`). Uma linha por erro no log do servidor, com
// o código (`digest`) que a tela de erro mostra, sem nenhum dado pessoal: o que entra e o que nunca
// entra está em src/lib/http/request-error-log.ts. Os mesmos campos vão no aviso por e-mail.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(formatRequestError(error, request, context));
  if (isOutsideNoise(error)) return;
  const { route, type, error: name, digest, academy } = requestErrorFields(error, request, context);
  reportFailure({
    where: route,
    what: `${name} (${type})`,
    ...(digest === "-" ? {} : { digest }),
    ...(academy === "-" ? {} : { academy }),
  });
};
