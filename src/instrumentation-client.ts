import { z } from "zod";

// Sprint 10a (CSP): na primeira montagem de um esquema de objeto, o Zod testa se pode compilar código
// com `Function("")`. A CSP do app não tem 'unsafe-eval' (src/lib/http/csp.ts), então o navegador
// barra e registra uma violação, mesmo com o erro tratado pelo Zod. O modo `jitless` (documentado no
// próprio Zod: "Useful in environments that disallow eval") pula esse teste e valida sem compilar.
//
// Fica aqui, e não num componente, porque este arquivo roda antes da hidratação do React e antes de
// qualquer módulo de componente montar um esquema (docs do Next: instrumentation-client.md,
// "Execution timing"). Num componente, a ordem de carga dos módulos decidia se valia ou não.
z.config({ jitless: true });
