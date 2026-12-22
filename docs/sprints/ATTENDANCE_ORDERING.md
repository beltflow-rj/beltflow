# Relatório — Defesa no banco contra a inversão de marcações da chamada

**Branch:** `feature/attendance-ordering` (local, sem push), em cima do `develop` com a Sprint 04.
**Plano:** `docs/sprints/ATTENDANCE_ORDERING_PLAN.md` (opção A, decidida pelo fundador em 18/12/2026).
**Data:** 19/12/2026.

## O que mudou
- **Banco** (migration `20261222000100_attendance_ordering.sql`):
  - tabela técnica `attendance_mark_clock`, com RLS e sem acesso direto;
  - `record_attendance` aceita `tab_id` e `seq` por marcação, ignora uma marcação mais velha (ou igual) da mesma aba para o mesmo aluno e recusa outra conta com o mesmo `tab_id` (`session_changed`);
  - `attendance_tab_clock`, para a aba recomeçar o contador acima do último aplicado.
- **Navegador:**
  - cada aba tem um id e um contador no `sessionStorage`;
  - a fila não trava mais atrás de uma requisição presa;
  - as marcações sem confirmação sobrevivem a recarregar a página;
  - o "Sair" apaga tudo isso.
- **Rede:** as marcações vão pela rota própria `POST /app/[slug]/attendance/[sessionId]/marks`. O motivo: o Next 16 processa as Server Actions uma por vez. A rota tem as mesmas checagens da Server Action e mais estas: conferência de origem, só JSON, corpo até 128 KB e `no-store`.

## Critérios de aceitação
| # | Critério | Prova | Resultado |
|---|---|---|---|
| O1 | Marcação antiga da mesma aba que chega depois nunca sobrescreve a nova | pgTAP 20; E2E "gravação presa além do tempo-limite…" | ok |
| O2 | Conexão presa não trava a chamada | mesmo E2E (requisição segurada pelo teste) | ok |
| O3 | Recarregar não perde a fila | E2E "recarregar a página com marcações a caminho…" | ok |
| O4 | Outra conta na mesma aba não grava marcações da anterior | pgTAP 20 (`session_changed`); unit `sign-out-storage`; E2E do "Sair" | ok |
| O5 | Nada muda no uso normal | E2E completo e teste de modelo da chamada | ok |
| O6 | Suítes verdes, revisão de segurança | números abaixo | ok |

## Verificação
- `npm run check`: lint, tipos, **1454 unitários** e build.
- **990 asserções pgTAP** e `supabase db lint` limpo.
- **31 sabotagens** pegas (S29 a S31 são novas).
- **99 mutações** do espelho SQL ↔ TypeScript pegas. Quatro mutações da Sprint 03 (S19, S21, S29, S35) escapavam porque a `record_attendance` foi redefinida, e agora apontam para a definição nova (commit `6248089`).
- **E2E:** depois de um `db:reset`, 84 passaram e 1 pulado duas vezes seguidas (computador e celular). O 1 teste pulado depende do horário.

## Revisão de segurança
Foi feita por um revisor independente e achou 3 itens baixos, todos corrigidos no `2a26703`:
- **SEC-AO-01:** o "Sair" apaga o que a chamada guardou na aba;
- **SEC-AO-02:** corpo da rota limitado a 128 KB (413 acima disso);
- **SEC-AO-03:** mensagens próprias do Zod para o `seq`.

## Decisões para o fundador confirmar (`docs/DECISIONS.md`)
1. As marcações vão por uma **rota própria**, em vez de Server Action.
2. **"Tentar de novo" usa o mesmo `seq`.** Se a gravação original já chegou, o reenvio é ignorado, e a linha fica em dúvida até um retrato novo da página. Exceção desde 22/12/2026: em cima de um "Desfazer marcações", o pedido é novo e leva outro `seq`.

## Riscos e próximos passos
- **Entre abas ou aparelhos diferentes, vale a ordem de chegada**, como antes. A tela avisa quando o retrato do servidor difere do que a aba mostrava.
- **Os relógios de aulas antigas não são limpos.** Uma rotina de limpeza (aulas com mais de 60 dias) fica para depois.
- **Integração:** push e PR para `develop` só com a autorização do fundador. Depois do merge, rebase da `feature/sprint-05-finance` em `develop`.
