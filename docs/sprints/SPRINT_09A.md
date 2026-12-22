# Sprint 09a — Assinaturas da BeltFlow com cobrança manual: relatório

**Data:** 20/12/2026. **Branch:** `feature/sprint-09a-billing`, a partir do `develop` (`513087d`).
**Status:** concluída; **PR #17** mergeado em `develop` em 20/12/2026 com a autorização do fundador (merge `cab190b`; CI verde, só o check externo da Vercel falha). As decisões tomadas sem ele estão em `docs/DECISIONS.md` ("Sprint 09a — assinaturas") e esperam a confirmação.
**Plano:** `docs/sprints/SPRINT_09_PLAN.md`, aprovado em 20/12/2026 com todas as recomendações da seção 13.
**Contrato:** `docs/sprints/sprint-09/CONTRACT_09A.md`.
**Revisões e decisões da rodada de correção:** `docs/sprints/sprint-09/REVIEWS_09A.md`.

## Objetivo
- Registrar, no banco e com histórico, o **contrato de cada academia com a BeltFlow**: plano, preço, teste, desconto, faturas, pagamentos e situação.
- A equipe BeltFlow cuida de tudo pela plataforma. O dono acompanha a própria assinatura.
- A **suspensão passa a ter efeito real**: a academia fica somente leitura, sem perder nada.
- **Cobrança manual:** nenhum gateway, nenhuma chave, nenhum botão "Pagar". O pagamento online é a 09b, depois do piloto.
- **Não confundir:** a Sprint 05 é a academia cobrando o aluno. Nada dela mudou.

## Como foi feito
- **Três frentes em paralelo pelo contrato:** banco (migrations, guarda de escrita, seed, pgTAP, sabotagens, mutações, perf, tipos), app (domínio, leitura, ações, erros, permissões) e telas (plataforma, assinatura do dono, faixa de aviso, menu, E2E).
- **Três revisões independentes:** segurança (só leitura do código), banco adversarial (transações desfeitas, duas conexões de verdade para a concorrência) e UX (232 capturas a 1440x900 e 375x812).
- **Uma rodada de correção em duas frentes:** FIX-BANCO (migration `20261230000300`, pgTAP 41) e FIX-TELAS. O coordenador corrigiu ainda o histórico com centavos crus e o link da faixa que não sumia na navegação dentro do app.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| B1 | Cada situação no cenário certo, com relógio fixo | ✅ | pgTAP 39 e 41 (`beltflow.test_today`) |
| B2 | Gerar o mês duas vezes ou em duas sessões não duplica; valor com desconto; mudar o catálogo não muda fatura | ✅ | pgTAP 39 e 41; `supabase/tests/perf/billing_concurrency.mjs` |
| B3 | Parcial, total, cancelar pagamento; nada apagado; centavos inteiros | ✅ | pgTAP 39 e 41 |
| B4 | Suspensa: amostra de cada módulo recusada com `academy_suspended`; leitura continua; reativar devolve a escrita | ✅ | pgTAP 40; E2E `billing` |
| B5 | Toda função que grava passa pelo guarda; exceções explícitas | ✅ | pgTAP 40 (endurecido na correção) |
| B6 | Só a plataforma grava; o dono lê só a dele; os outros papéis não leem | ✅ | pgTAP 39 |
| B7 | Isolamento por UUID conhecido | ✅ | pgTAP 39 |
| B8 | Plataforma só com contagem de alunos | ✅ | pgTAP 39 e revisão de segurança |
| B9 | Todo ato gera evento imutável e aparece como "Equipe BeltFlow" no Histórico do dono | ✅ | pgTAP 39 e 41; `tests/unit/audit-map.test.ts` |
| B10 | Sem chave de gateway, host de pagamento nem botão "Pagar" | ✅ | `tests/unit/billing-no-gateway.test.ts` |
| B11 | Lista da plataforma com 1.000 academias e 24 meses em menos de 300 ms | ✅ | `platform_overview.mjs`: lista 16 ms, resumo 34 ms, prévia 9 ms, geração do mês 95 ms, faixa 0,2 ms |
| G1 | check, test:db, sabotagens, mutações, db lint, E2E duas vezes | ✅ | Seção seguinte |
| G2 | Documentos | ✅ | DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, DATA_INVENTORY (4.10f), DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY |
| G3 | Revisões e correções | ✅ | `REVIEWS_09A.md` |

## Testes executados (verificação final, 20/12/2026)
| Comando | Resultado |
|---|---|
| `npm run check` | verde: lint sem erro (2 avisos fora do app: um script da pasta `brand/social/BeltFlow_Social` do fundador e um script de captura), typecheck, **3.332 testes unitários em 129 arquivos**, build |
| `npm run test:db` | **2.935 asserções em 42 arquivos** |
| `node scripts/pgtap-sabotage.mjs` | **540 sabotagens**, todas pegas, schema intacto |
| `node scripts/db-mirror-mutations.mjs` | **261 mutações**, nenhuma escapou |
| `npx supabase db lint` | só o erro interno aceito `extensions.apply_pg_net_grants` |
| E2E (`npm run test:e2e`, duas vezes no mesmo servidor, reset antes de cada uma) | **203 passaram e 17 pulados nas duas rodadas** (desktop e celular), depois da última mudança de código. **Correção de 22/12/2026:** os 2 testes de `billing-mobile` estavam entre os pulados e nenhum projeto os escolhia. Rodaram pela primeira vez na revisão antes do piloto, e passaram |

## O que foi entregue
- **Banco:** `platform_plans`, `platform_subscriptions`, `platform_invoices`, `platform_payments`, `platform_subscription_events`, `platform_settings`; situação efetiva calculada; 14 funções de escrita da plataforma, leituras da plataforma e do dono, prévia de faturas e a faixa de aviso; guarda `private.require_writable_academy` em todas as portas de escrita e nas policies (inclusive Storage), com a porta de leitura `private.require_read_role`; `create_academy` cria a assinatura em teste; academias antigas entram como piloto. Migrations `20261230000100` a `000300`.
- **Seed:** a Academia Demo em "Piloto" e academias sintéticas em teste, teste vencido, em dia, atrasada, suspensa, encerrada e acima do limite (logins `teste.dono@`, `atrasada.dono@`, `suspensa.dono@`, `suspensa.professor@`, `limite.dono@beltflow.test`).
- **Plataforma:** `/platform/academies`, `/platform/academies/<slug>/subscription`, `/platform/plans`, `/platform/billing-settings`.
- **Dono:** Configurações → Assinatura e a faixa de aviso no topo do app.
- **Somente leitura no app:** na academia suspensa ou encerrada, as ações de criar somem e os botões que gravam viram o aviso; os pedidos de titular da LGPD continuam.

## Revisões
- **Segurança:** nenhum achado alto. 1 médio (SEG-M1, faturas de meses antigos) e 6 baixos; todos corrigidos, menos o SEG-B2 (janela de milissegundos entre o guarda e a suspensão), aceito e documentado.
- **Banco adversarial:** nenhum achado alto. 4 médios (autor apagado travando registros imutáveis, teste pago que nunca virava "Em dia", estender teste sem mover a fatura, fatura cancelada travando o mês), 7 baixos e 11 lacunas de teste; corrigidos e cobertos pelo pgTAP 41.
- **UX:** 3 altos (fatura nascendo vencida, academia suspensa convidando a gravar, dono suspenso sem caminho para pagar), 7 médios e 5 baixos; corrigidos na FIX-TELAS.

## Evidências visuais
- `docs/sprints/sprint-09/captures-09a/`: 232 capturas da revisão de UX e os scripts.

## Decisões para o fundador confirmar
Estão em `docs/DECISIONS.md` ("Sprint 09a — assinaturas"). As que mais pesam:
- **Teste vencido conta como "Em dia"** e entra na receita contratada.
- **Fatura gerada depois do dia de vencimento vence em hoje + 7 dias.**
- **O vencimento padrão é o dia seguinte ao fim do teste** (até 28).
- **Todos os planos incluem todos os recursos na 09a**; o Elite soma o suporte prioritário.
- **Na academia suspensa, aceitar convite da equipe é recusado**, mas os pedidos de titular (LGPD) continuam.
- **Reativar volta para a situação de antes** (piloto, teste ou em dia).

## Riscos e pendências
- **Função de leitura nova com a porta errada:** se usar `require_role` em vez de `require_read_role`, a academia suspensa deixa de ler; o teste de catálogo pega o caso contrário, não esse.
- **Tipos:** as chamadas da cobrança no app vão sem o tipo gerado (`untyped`), com Zod validando cada retorno.
- **Fiscal e contrato:** nota fiscal, contrato e termos de uso ficam com o fundador e o contador antes de cobrar de verdade.
- **Produção:** escrever as instruções de pagamento e o contato de suporte, e conferir os preços dos planos (`docs/DEPLOYMENT.md`, item 12).

## Próximos passos
1. O fundador confirma as decisões da 09a (o PR #17 já foi mergeado).
2. A 09b (gateway) depois do piloto, com a decisão D-S9-10 e a conta da BeltFlow criada por ele.
3. Editor avançado de certificados e avaliação técnica em sprints próprias (D-S9-14).
