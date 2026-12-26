import { config } from "zod/v4/core";

import { noteNavigation } from "@/lib/answer-limit";

// Sprint 10a (CSP): na primeira montagem de um esquema de objeto, o Zod testa se pode compilar código
// com `Function("")`. A CSP do app não tem 'unsafe-eval' (src/lib/http/csp.ts), então o navegador
// barra e registra uma violação, mesmo com o erro tratado pelo Zod. O modo `jitless` (documentado no
// próprio Zod: "Useful in environments that disallow eval") pula esse teste e valida sem compilar.
//
// Fica aqui, e não num componente, porque este arquivo roda antes da hidratação do React e antes de
// qualquer módulo de componente montar um esquema (docs do Next: instrumentation-client.md,
// "Execution timing"). Num componente, a ordem de carga dos módulos decidia se valia ou não.
//
// Só o `config`, e não o `z`: este arquivo entra em toda rota, e o Zod inteiro iria junto para quem
// nem valida formulário no navegador (login, portal). A configuração mora no objeto global do Zod, e
// vale para qualquer parte dele que a página carregar depois.
config({ jitless: true });

/** O Next avisa cada página pedida: quem corta um envio preso não pode desfazer a ida (answer-limit.ts). */
export const onRouterTransitionStart = (url: string, type: string) => noteNavigation(url, type);
