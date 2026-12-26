// Sprint 21a — por onde um erro que não sobe chega ao aviso por e-mail. src/lib/errors.ts também vai no pacote do navegador,
// e por isso não importa o envio: chama o que o servidor pôs em globalThis ao subir (src/instrumentation.ts). No navegador e nos
// testes não há nada lá, e a chamada não faz nada.

/** Só valores já conferidos: nada que a pessoa digitou, nem mensagem de erro do banco. */
export type Failure = {
  /** A tela (o arquivo da rota) ou a parte do sistema. */
  where: string;
  what: string;
  academy?: string;
  digest?: string;
};
type Holder = { [key: symbol]: ((failure: Failure) => void) | undefined };
const HOOK = Symbol.for("beltflow.team-alert");

export function installFailureHook(report: (failure: Failure) => void) {
  (globalThis as Holder)[HOOK] = report;
}
export function reportFailure(failure: Failure): void {
  (globalThis as Holder)[HOOK]?.(failure);
}
