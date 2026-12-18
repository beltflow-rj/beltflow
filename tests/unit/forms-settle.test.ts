import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { NETWORK_ERROR } from "@/lib/errors";
import { type ActionState, settleFormAction } from "@/lib/forms";

// Ações de formulário do navegador (useActionState) que nunca rejeitam (roll-R3): sem resposta do
// servidor, o useActionState relançaria o erro na renderização, e a página da chamada inteira
// virava a tela de erro. O redirect() e o notFound() do Next continuam passando.

/** O erro que uma função do Next lança (redirect, notFound). */
function thrownBy(fn: () => never): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("a função não lançou");
}

describe("settleFormAction", () => {
  it("devolve o resultado da ação quando ela responde", async () => {
    const result: ActionState<{ absences: number }> = {
      status: "success",
      message: "Chamada fechada.",
      data: { absences: 2 },
    };
    await expect(settleFormAction(async () => result)).resolves.toBe(result);
  });

  it("sem resposta do servidor (fetch rejeitado), vira o erro de conexão com o que foi enviado", async () => {
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(settleFormAction(offline, { reason: "Chuva forte" })).resolves.toEqual({
      status: "error",
      message: NETWORK_ERROR,
      values: { reason: "Chuva forte" },
    });
    await expect(settleFormAction(offline)).resolves.toEqual({
      status: "error",
      message: NETWORK_ERROR,
    });
  });

  it("redirect e notFound do Next seguem para o Next (sessão expirada, acesso removido)", async () => {
    const toLogin = thrownBy(() => redirect("/login"));
    await expect(settleFormAction(() => Promise.reject(toLogin))).rejects.toBe(toLogin);
    const missing = thrownBy(() => notFound());
    await expect(settleFormAction(() => Promise.reject(missing))).rejects.toBe(missing);
  });
});
