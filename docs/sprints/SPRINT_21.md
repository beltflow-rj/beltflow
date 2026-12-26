# Sprint 21 — O pacote de vendas (relatório)

> Plano: `docs/sprints/SPRINT_21_PLAN.md`, aprovado em 26/12/2026. Este relatório cresce a cada parte.

## 21a — Saber do erro antes do mestre (em `develop` desde 26/12/2026, PR #79, merge `5b74b81`)
| Item | O que foi feito | Onde |
|---|---|---|
| 1 | E-mail de erro: academia, tela, tipo e código. Nunca a mensagem do erro, a busca, o endereço concreto nem nome. Vale para erro de tela, gravação recusada pelo banco sem explicação e parte de página que não abriu | `src/lib/alerts/`, `src/instrumentation.ts`, `src/lib/errors.ts`, `src/lib/sections.ts` |
| 2 | O vigia: `/login` responde 200 e um site que não existe responde 404 (a página pergunta ao banco). Três tentativas | `ops/uptime/` |
| 3 | E-mail de mensagem nova, depois de gravar e depois da resposta | `src/lib/alerts/support-message.ts` |

Sem migration, sem dependência nova.

**Provado no computador, em 26/12/2026, com o build de produção e um Resend de mentira:**
- banco desligado de propósito: 15 pedidos de três academias mandaram **um** e-mail, sem nada do que estava na busca;
- com o Resend demorando 2 segundos, a tela respondeu em milésimos, e o envio ficou registrado para a função da Vercel esperar;
- o vigia deu verde com o banco de pé e acusou o banco quando ele caiu.

**A revisão independente achou nove pontos, todos tratados.** Os dois graves: o Next não espera o envio num erro de tela, e a Vercel poderia parar a função no meio; e o mesmo erro, vindo de academias diferentes, ocupava as vagas e calava outro erro. O desenho das vagas mudou por causa disso (VP11).

**Não vira e-mail:** erro que só acontece no navegador; erro no `proxy.ts`; o 503 do ícone do aplicativo (`/a/<slug>/aplicativo/manifest`); e o que outras rotas já registram com frase própria (avisos, exportação, arquivos). Todos menos o primeiro ficam no registro da Vercel. Banco fora do ar é visto pelo vigia.

**Não provado:** o Resend de verdade, a função da Vercel esperando o envio e o e-mail de falha do GitHub (passos 6c do `docs/CLOUD_RUNBOOK.md`).

**Conferido na documentação do Resend em 26/12/2026:** a chave de repetição vale 24 horas; o mesmo texto não sai de novo, e outro texto é recusado com 409 (https://resend.com/docs/dashboard/emails/idempotency-keys). Ela não diz se um pedido repetido conta no limite do dia; por isso cada servidor também guarda o que já perguntou.

## 21b, 21c e 21d
Em construção ou à espera, fora do `develop` até a subida (VP14).
