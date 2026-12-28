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

**O vigia no GitHub (26/12/2026, com o "pode" do fundador):** repositório público https://github.com/beltflow-rj/beltflow-uptime, sem chave nem dado. A rodada à mão tentou três vezes e ficou vermelha, como devia: a produção ainda publica o kit de planejamento, e `/login` responde 404. O agendamento está desligado até a subida (passo 6c.3). A rodada verde no GitHub só dá para provar com o app no ar.

**Não provado:** o Resend de verdade, e a função da Vercel esperando o envio (passos 6c do `docs/CLOUD_RUNBOOK.md`). **O e-mail de falha do GitHub chegou** (rodada de 26/12, conferido na caixa de entrada em 28/12/2026).

**Conferido na documentação do Resend em 26/12/2026:** a chave de repetição vale 24 horas; o mesmo texto não sai de novo, e outro texto é recusado com 409 (https://resend.com/docs/dashboard/emails/idempotency-keys). Ela não diz se um pedido repetido conta no limite do dia; por isso cada servidor também guarda o que já perguntou.

## 21b, 21c e 21d (em rascunho até a subida, VP14)
| Parte | PR | O que tem | Migrations |
|---|---|---|---|
| 21b | #82 | O dono aceita o contrato no app, com as condições da academia gravadas. Nada muda enquanto a equipe não publicar uma versão; o piloto fica de fora | `20270101003000` |
| 21c, sem a Stripe | #84 (inclui a 21b) | Faturas que saem sozinhas, os R$ 100 da personalização e os lembretes ao dono. A geração só liga com `supabase/production/08_invoices.sql` | `20270101003100` a `003300` |
| 21d | #81 | Página de vendas e política de privacidade, desligadas por `SALES_PAGE` | Nenhuma |

Cada uma passou por revisão independente, e os achados foram corrigidos. Regras, decisões, números e o que não foi provado estão em `docs/sprints/sprint-21/`, na branch de cada parte: `CONTRACT_21B.md`, `CONTRACT_21C.md` e `SITE.md`.

**Atenção ao publicar a 21c:** se os avisos da seção 6b do roteiro já estiverem ligados, os e-mails de cobrança começam com a publicação. Academia em piloto não recebe.

**Falta:** o pagamento pela Stripe (itens 9, 10, 11 e 13 do plano), que espera a conta e as chaves de teste.

## As telas novas no Escuro e no Azul (26/12/2026)
Medido no computador, a 390 px, com a 21b e a 21c juntas e a 21d à parte:
- todas as telas que o dono, o professor, o financeiro, o aluno, o responsável e o Super Admin alcançam pelos links, a página de vendas e a política de privacidade: **nenhum texto abaixo do contraste** (WCAG AA);
- as jornadas do contrato, das faturas, do Caixa, do Receber, dos dias sem aula, dos avisos, do recado e do portal, medidas **durante o uso**, com folhas abertas e confirmações: só botão apagado enquanto salva, que a norma dispensa;
- capturas das telas novas olhadas uma a uma, sem defeito de cor.

O medidor ficou em `scripts/theme-contrast.mjs`. **Achado e corrigido:** "R$" numa linha e o número na outra no Caixa, na mensalidade com desconto e nos Resultados. Em 27/12, também no Financeiro em 320 px (a lista desce para baixo do anel quando não cabe) e no histórico da assinatura, no Super Admin; medidor em `scripts/money-wrap.mjs`. **Não provado:** leitor de tela e celular de verdade.

## Achado no caminho: o aviso de outra conta na chamada
O teste do Safari dos PRs #81 e #82 mostrou um defeito antigo: o aviso "Outra conta entrou neste aparelho" sumia quando a página se atualizava. Corrigido no PR #83 (merge `f57e13c`), em `develop`.
