import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { APP_UPDATED_ERROR, NETWORK_ERROR, UNANSWERED_ERROR } from "@/lib/errors";
import { type ActionState, failedReadMessage, settledAction, settleFormAction } from "@/lib/forms";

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
      message: UNANSWERED_ERROR,
      unanswered: true,
      values: { reason: "Chuva forte" },
    });
    await expect(settleFormAction(offline)).resolves.toEqual({
      status: "error",
      message: UNANSWERED_ERROR,
      unanswered: true,
    });
  });

  it("ação que não grava (entrar, prévia): sem resposta, o texto é o de conexão, sem falar em salvar", async () => {
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(
      settleFormAction(offline, { email: "a@exemplo.test" }, { saves: false }),
    ).resolves.toEqual({
      status: "error",
      message: NETWORK_ERROR,
      values: { email: "a@exemplo.test" },
    });
    const form = new FormData();
    form.set("email", "a@exemplo.test");
    const signIn = settledAction<undefined>(offline, ["email"], { saves: false });
    await expect(signIn({ status: "idle" }, form)).resolves.toMatchObject({
      message: NETWORK_ERROR,
      values: { email: "a@exemplo.test" },
    });
    expect(NETWORK_ERROR).not.toMatch(/salv/);
  });

  it("sem resposta, a frase não manda só repetir: o envio pode ter sido gravado", () => {
    expect(UNANSWERED_ERROR).toContain("veja se já foi salvo antes de tentar de novo");
  });

  it("aba aberta antes de uma publicação: manda recarregar, com o que foi digitado, e sem dúvida", async () => {
    // O servidor novo não conhece a ação antiga: repetir falha sempre, e nada foi gravado.
    const outdated = () =>
      Promise.reject(
        new UnrecognizedActionError('Server Action "abc" was not found on the server.'),
      );
    await expect(settleFormAction(outdated, { amount: "50,00" })).resolves.toEqual({
      status: "error",
      message: APP_UPDATED_ERROR,
      values: { amount: "50,00" },
    });
    expect(APP_UPDATED_ERROR).toContain("Recarregue a página");
  });

  it("resposta do servidor, certa ou recusada, nunca sai marcada como sem resposta", async () => {
    const refused: ActionState = {
      status: "error",
      message: "Você não tem permissão para esta ação.",
    };
    const state = await settleFormAction(async () => refused, { reason: "x" });
    expect(state).toBe(refused);
    expect(state.unanswered).toBeUndefined();
  });

  it("redirect e notFound do Next seguem para o Next (sessão expirada, acesso removido)", async () => {
    const toLogin = thrownBy(() => redirect("/login"));
    await expect(settleFormAction(() => Promise.reject(toLogin))).rejects.toBe(toLogin);
    const missing = thrownBy(() => notFound());
    await expect(settleFormAction(() => Promise.reject(missing))).rejects.toBe(missing);
  });
});

describe("failedReadMessage: busca e Carregar mais que não voltaram", () => {
  it("sem rede, a frase é a de conexão, ou a da própria tela", () => {
    const offline = new TypeError("Failed to fetch");
    expect(failedReadMessage(offline)).toBe(NETWORK_ERROR);
    expect(failedReadMessage(offline, "Não foi possível buscar alunos.")).toBe(
      "Não foi possível buscar alunos.",
    );
  });

  it("aba aberta antes de uma publicação: manda recarregar, mesmo com frase própria", () => {
    const outdated = new UnrecognizedActionError("Server Action was not found on the server.");
    expect(failedReadMessage(outdated, "Não foi possível buscar alunos.")).toBe(APP_UPDATED_ERROR);
  });

  it("redirect e notFound do Next seguem para o Next", () => {
    const toLogin = thrownBy(() => redirect("/login"));
    expect(() => failedReadMessage(toLogin)).toThrow();
    const missing = thrownBy(() => notFound());
    expect(() => failedReadMessage(missing)).toThrow();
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
      message: UNANSWERED_ERROR,
      unanswered: true,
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
