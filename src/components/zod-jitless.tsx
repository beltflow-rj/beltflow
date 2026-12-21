"use client";

import { z } from "zod";

// Sprint 10a (CSP): na primeira validação, o Zod testa se pode compilar código com `Function("")`.
// A CSP do app não tem 'unsafe-eval' (src/lib/http/csp.ts), então o navegador barra e registra uma
// violação a cada página, mesmo com o erro tratado pelo Zod. O modo `jitless` (documentado no
// próprio Zod: "Useful in environments that disallow eval") pula esse teste e valida sem compilar.
// Fica no escopo do módulo para valer antes de qualquer formulário do navegador validar algo.
z.config({ jitless: true });

/** Liga o modo sem eval do Zod no navegador. Não desenha nada. */
export function ZodJitless() {
  return null;
}
