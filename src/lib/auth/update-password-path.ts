import { safeNextPath } from "@/lib/validations/schemas";

// Quem esqueceu a senha no meio de um convite volta para ele depois de criar a nova. O destino viaja
// dentro do endereço da tela da senha nova (/update-password?next=/invite/...), que é o `next` do link
// do e-mail e o do login. Tudo passa por safeNextPath: nenhum destino sai do site.

/** A tela da senha nova. */
export const UPDATE_PASSWORD_PATH = "/update-password";

/**
 * Para onde a pessoa vai no fim. Se `next` já é a tela da senha nova, vale o destino que ela carrega:
 * sem isto, pedir o link duas vezes poria uma tela dentro da outra, e salvar a senha levaria a
 * criar outra.
 */
export function afterUpdatePassword(next: unknown): string {
  let path = safeNextPath(next);
  // Cada volta tira uma camada do endereço, que fica menor: acaba sempre.
  for (;;) {
    const url = new URL(path, "http://beltflow.invalid");
    if (url.pathname !== UPDATE_PASSWORD_PATH) return path;
    path = safeNextPath(url.searchParams.get("next"));
  }
}

/** A tela da senha nova que, depois de salvar, segue para `next`. */
export function updatePasswordPath(next: unknown): string {
  const destination = afterUpdatePassword(next);
  return destination === "/app"
    ? UPDATE_PASSWORD_PATH
    : `${UPDATE_PASSWORD_PATH}?next=${encodeURIComponent(destination)}`;
}
