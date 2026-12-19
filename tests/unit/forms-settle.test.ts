import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { NETWORK_ERROR } from "@/lib/errors";
import { type ActionState, settledAction, settleFormAction } from "@/lib/forms";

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

describe("settledAction: todo formulário do app fica de pé sem conexão (ux-UX3-07)", () => {
  it("sem resposta, o erro fica no formulário com os campos digitados (senha nunca)", async () => {
    const offline = settledAction<undefined>(
      () => Promise.reject(new TypeError("Failed to fetch")),
      ["body"],
    );
    const form = new FormData();
    form.set("body", "Observação digitada sem conexão (fictício)");
    form.set("password", "nunca-volta");
    await expect(offline({ status: "idle" }, form)).resolves.toEqual({
      status: "error",
      message: NETWORK_ERROR,
      values: { body: "Observação digitada sem conexão (fictício)" },
    });
    const ok = settledAction<undefined>(async () => ({ status: "success", message: "Feito." }));
    await expect(ok({ status: "idle" }, form)).resolves.toEqual({
      status: "success",
      message: "Feito.",
    });
    const toLogin = thrownBy(() => redirect("/login"));
    await expect(
      settledAction<undefined>(() => Promise.reject(toLogin))({ status: "idle" }, form),
    ).rejects.toBe(toLogin);
  });

  it("nenhum useActionState do app usa a ação crua: sem conexão, a página inteira viraria a tela de erro", () => {
    // Antes: 22 formulários (login, conta, observação do aluno…) derrubavam a página sem conexão, e
    // o texto digitado se perdia.
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".tsx")) files.push(path);
      }
    };
    walk(join(process.cwd(), "src"));
    const raw: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      // O primeiro argumento de cada useActionState<…>(…), até o estado inicial.
      for (const match of source.matchAll(
        /useActionState<[^>]*(?:>[^>(]*)*>\(([\s\S]*?)\n {2}\);/g,
      )) {
        const call = match[1] ?? "";
        if (!/settledAction\(|settleFormAction\(/.test(call))
          raw.push(`${file}: ${call.trim().slice(0, 80)}`);
      }
    }
    expect(files.length).toBeGreaterThan(20);
    expect(raw).toEqual([]);
  });
});
