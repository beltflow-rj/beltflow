# Sprint 05 — Mensalidades e painel da academia: relatório
**Data:** 19/12/2026. **Branch:** `feature/sprint-05-finance`, em cima da `feature/attendance-ordering` (defesa da chamada), que está em cima de `develop` com a Sprint 04. **Status:** concluída localmente, **esperando o fundador** (aprovar a sprint, confirmar as decisões abaixo e autorizar push e PR; a defesa da chamada entra antes, no seu próprio PR).

## Objetivo
O dono e o financeiro cobram as mensalidades sem planilha: planos, plano de cada aluno com desconto ou bolsa, geração das mensalidades do mês, pagamento manual (inteiro ou parcial), estorno e cancelamento com motivo. E o início mostra o painel da academia com números reais do banco, cada um com a fonte e o período.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| F1 | Valores sempre corretos em centavos (desconto percentual, fixo, bolsa, arredondamento, dia 31) | ✅ | pgTAP 21 e 22 (exemplos com datas e valores fixos: fevereiro comum e bissexto, meses de 30 dias, meio centavo); unitários de `money.ts`; sabotagem S42 |
| F2 | Gerar mensalidades é idempotente e respeita início e fim da assinatura | ✅ | pgTAP 21 e 22; E2E (gerar duas vezes: "Nada a gerar", uma mensalidade por aluno) |
| F3 | Pagamento e estorno imutáveis, com quem, quando e motivo; status recalculado na mesma transação | ✅ | pgTAP 21 e 24 (UPDATE e DELETE recusados, id do envio imutável); sabotagem S34 |
| F4 | Matriz de papéis nos dois lados; professor sem acesso a dinheiro | ✅ | pgTAP 21 e 22; db-mirror (RPCs e RLS das quatro tabelas); mutações F01 a F07; E2E (menu, 404, nenhum "R$" para o professor, admin só consulta) |
| F5 | Isolamento entre academias nas quatro tabelas e nas RPCs | ✅ | pgTAP 21 e 22 por UUID conhecido; `reverse_payment`, `cancel_invoice`, `set_plan_archived`, `update_finance_settings`, a edição de plano e a leitura direta de `payments` só ganharam teste na revisão antes do piloto (pgTAP 59) |
| F6 | Painel com dados reais do banco, a fonte e o período de cada número | ✅ | E2E compara a tela Financeiro e o card do início com a RPC `finance_summary`, e a frequência com `academy_attendance_rate` |
| F7 | No celular, o financeiro registra um pagamento em poucos toques | ✅ | E2E no projeto mobile: 4 toques, valor, data e Pix já preenchidos, alvos de 44 px, sem rolagem horizontal em 9 páginas |
| F8 | Dois registros de pagamento ao mesmo tempo na mesma mensalidade não passam do valor | ✅ | E2E com dois clientes e com duas chamadas à RPC; trava da linha na RPC |
| F9 | Lint, tipos, testes, build, revisão de segurança e de UX, documentação | ✅ local / ⏳ CI | seções abaixo; o CI roda no push |

## Testes executados
Verificação completa em 19/12/2026, na `feature/sprint-05-finance`:

| Verificação | Resultado |
|---|---|
| `npm run check` | lint sem problemas, tipos ok, **1659 testes unitários** em 58 arquivos, build ok |
| `npm run test:db` | **1116 asserções pgTAP** em 25 arquivos (os arquivos 21 a 24 são do financeiro e da frequência da academia) |
| `npx supabase db lint --schema public,private --level warning --fail-on error` | nenhum erro nem aviso |
| `node scripts/db-mirror-mutations.mjs` | **106 mutações** (7 novas), 0 escaparam |
| `node scripts/pgtap-sabotage.mjs` | **42 sabotagens** (11 novas, S32 a S42), todas pegas, schema intacto |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `npx playwright test` (duas vezes seguidas no mesmo servidor, depois de `db:reset`) | **107 passaram e 1 pulado** em cada rodada (108 testes; 23 novos do financeiro e do painel, no computador e no celular) |

## Evidências visuais
Capturas em `docs/sprints/sprint-05/` (script `capture.mjs`, só leitura, dados fictícios do seed). Lista no `README.md` da pasta.

## O que foi entregue
- **Banco** (migrations `20261223000100` a `20261223000400`): planos, plano do aluno com desconto ou bolsa e vencimento próprio, mensalidades copiadas na geração, pagamentos imutáveis com estorno, 10 RPCs com papéis literais e travas de linha, auditoria nas quatro tabelas, `academy_attendance_rate` para o painel e pagamento idempotente pelo id do envio. Detalhes em `docs/DATABASE.md`.
- **Telas** (visual atual; o design v2 espera as escolhas do fundador):
  - **Financeiro** (`/finance`): mês, resumo (previsto, recebido, em aberto, vencido e inadimplência com a fórmula), filtros, busca, lista com situação em ícone e texto, registrar pagamento numa folha (celular), cancelar com motivo e gerar as mensalidades do mês com a contagem antes.
  - **Planos** (`/finance/plans`): criar, editar, arquivar e desarquivar, e o vencimento padrão da academia.
  - **Ficha do aluno:** seção "Mensalidades" (plano atual, totais, últimas mensalidades com pagamentos e estornos, planos anteriores; ligar, trocar e encerrar o plano, registrar pagamento e estornar). O professor não vê a seção nem recebe os dados.
  - **Início:** "Painel da academia" para dono, admin e financeiro (Mensalidades, Alunos e Frequência média, com fonte e período). O financeiro vê só o percentual da frequência. O professor fica com o início de antes.
  - **Menu:** "Financeiro" para dono, admin e financeiro.
- **Seed:** planos, assinaturas (com desconto, bolsa e um aluno sem plano), mensalidades dos últimos meses com pagas, abertas, vencidas, uma parcial, um estorno e um cancelamento.

## Revisões
- **Banco (revisor adversarial independente):** 2 achados altos e 1 médio, reproduzidos no banco local, todos corrigidos (`20261223000200`, pgTAP 22):
  - **H1:** um aluno podia ser cobrado duas ou três vezes no mesmo mês (troca de plano no meio do mês, assinaturas sobrepostas, encerramento depois de mês cobrado). Agora: uma mensalidade não cancelada por aluno e mês (índice único), sem sobreposição, e encerrar ou trocar antes de um mês cobrado é recusado.
  - **H2:** a geração travava a linha da academia, o que segurava pagamentos, chamadas e auditoria da academia inteira e podia dar deadlock. Agora usa uma trava consultiva, e todas as travas de linha do financeiro são `FOR NO KEY UPDATE`.
  - **M1:** o teste do dia 31 dependia do mês de hoje; trocado por exemplos com datas fixas.
  - Baixos corrigidos: nome e descrição do plano conferidos na função (sem erro bruto); plano relido com trava ao ligar o aluno.
- **Camada do app (revisor de segurança independente):** nenhum achado alto nem médio. Três baixos, corrigidos:
  - totais do aluno lidos em todas as páginas (antes podiam sair cortados acima de 1000 linhas);
  - função de busca sem uso removida;
  - **pagamento idempotente:** o mesmo formulário enviado duas vezes (dois toques, nova tentativa depois de a resposta se perder) devolve o pagamento já gravado em vez de gravar outro (`20261223000400`, pgTAP 24).
- **UX e marca (revisor independente, com 24 capturas no computador e no celular):** 1 achado alto, 6 médios e 4 baixos, todos corrigidos:
  - **Alto:** no celular, o seletor de mês da tela Financeiro quebrava em três linhas e cortava o nome do mês. Agora fica numa linha só.
  - **Médios:** um selo de situação só para a tela e a ficha (havia dois, com ícones diferentes); o mesmo nome e os mesmos textos no pagamento da tela e da ficha ("Registrar pagamento" e "Voltar", em vez de "Cancelar" ao lado de "Cancelar mensalidade"); o total "Em aberto" virou "A receber" (o mesmo termo do filtro e da ficha), porque "Em aberto" também é a situação de uma mensalidade; mês sem mensalidades mostra uma frase, não cinco cartões zerados; o cartão de geração fica compacto quando não há nada a gerar; o nome do aluno na lista abre a ficha direto na seção "Mensalidades".
  - **Baixos:** valores sem quebra de linha; contagem de parciais só quando há alguma; link "Ver vencidas" no cartão do início.
  - **Ficou como está:** a mensalidade parcialmente paga e vencida mostra só "Vencida" (as linhas "Pago" e "Falta" já mostram os números).

## Decisões para o fundador confirmar
- **Troca de plano no meio do mês** (`docs/DECISIONS.md`): o mês fica com o plano em vigor no dia 1 e o seguinte já vem com o plano novo. Efeito a saber: se o plano antigo era bolsa, o mês da troca fica sem mensalidade.
- **Frequência média da academia para o financeiro:** o painel mostra a ele só o percentual da academia (sem contagens), por uma função nova no banco, na linha da D-S3-10.
- **Painel no início:** para dono, admin e financeiro, o card "Alunos" do painel substitui o antigo "Alunos ativos". O professor continua com o início de antes.

## Riscos e pendências
- **Achados baixos que ficaram** (`docs/DATABASE.md`): quem não é da academia distingue um id existente de outra academia de um inexistente (ids são aleatórios; mesmo padrão das sprints anteriores); a conta interna do Supabase (`service_role`) ainda pode dar TRUNCATE em pagamentos e mensalidades; uma mensalidade cancelada por engano não é gerada de novo para a mesma assinatura e mês (resolvido em 22/12/2026, migration `20270101000700`).
- **`received_cents`** é o pago contra as mensalidades do mês, não o caixa do período. Um relatório de caixa por data de pagamento fica para depois, se o piloto pedir.
- **Regras da academia do piloto** (valores, vencimento, multa, bolsas) vêm da entrevista com o mestre (D10). Multa e juros (D-S5-3) pedem migration se forem ligados.
- **Cobranças avulsas** (taxa de exame, uniforme) ficam para a próxima sprint, se o piloto pedir (D-S5-6).
- **Rodar o E2E duas vezes com `npx playwright test` em sequência imediata** pode derrubar a segunda rodada: ela reaproveita o servidor da primeira enquanto ele ainda está desligando (`ERR_CONNECTION_REFUSED` no meio). Aconteceu duas vezes nesta verificação. Para as duas rodadas seguidas, subir o app uma vez (`npx next build` e `npx next start -p 3000`) e rodar os testes em cima dele.
- **Teste de turmas da Sprint 03 corrigido:** a checagem do celular abria a primeira aula da lista "Últimas aulas", que os testes da chamada podem lotar de aulas extras canceladas. Agora abre a aula não cancelada mais recente, lida no banco.
- **Ambiente:** a cópia de trabalho da sprint (`wt05`) agora tem um `node_modules` próprio (o Turbopack recusa o atalho para outra pasta) e um `.env.local` copiado da pasta principal (ignorado pelo Git).

## Depois do relatório (19/12, madrugada)
- **Inventário de dados pessoais (LGPD)** em `docs/legal/DATA_INVENTORY.md`, para a parte jurídica.
- **Correções de privacidade que ele apontou:** aviso de dado de saúde nas observações (e o motivo do status não manda mais para elas); foto de menor sem responsável legal agora é recusada também ao desvincular o último responsável e ao mudar a data de nascimento (migration `20261223000500`, pgTAP 25, sabotagens S43 e S44). Verificação depois delas: 1123 pgTAP, 1659 unitários, 106 mutações, 44 sabotagens, E2E 107 passaram e 1 pulado, duas vezes.

## Próximos passos
1. O fundador aprova a defesa da chamada e a Sprint 05, confirma as decisões e autoriza push e PRs (primeiro a defesa, depois a Sprint 05).
2. Escolhas do design v2 (4 perguntas em `docs/design/DESIGN_V2.md`) para aplicar o visual novo em todas as telas, inclusive as do financeiro.
3. Sprint 06, conforme o `docs/ROADMAP.md`.
