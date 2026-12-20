# Sprint 08a — Ações e Resultados: relatório

**Data:** 20/12/2026. **Branch:** `feature/sprint-08a-actions`, a partir do `develop` (`fc6a1ac`) com o plano (`feature/sprint-08-plan`).
**Status:** concluída localmente, **esperando o fundador**. Ele precisa aprovar a sprint, confirmar as decisões abaixo e autorizar o push e o PR. Feita durante a noite com a autorização dele para seguir o plano sem consulta; nada foi enviado ao GitHub.
**Plano:** `docs/sprints/SPRINT_08_PLAN.md`, aprovado em 20/12/2026 "como está" (D-S8-0 a D-S8-14 como recomendadas). **Contrato entre as frentes:** `docs/sprints/sprint-08/CONTRACT_08A.md`. **Revisões e lista de correção:** `docs/sprints/sprint-08/REVIEWS_08A.md`.

## Objetivo
- Transformar os dados que o app já tem em **avisos acionáveis** na página **Ações**:
  - aluno sem treinar há 7 dias e "possível abandono" aos 15;
  - mensalidade vencida há 3 dias;
  - interessado novo sem contato há 24 h;
  - aluno que cumpre os critérios para avaliação;
  - certificado pendente há 7 dias;
  - turma abaixo de 50% de frequência em 4 semanas.
- Cada aviso tem quem vê (por papel), ação sugerida, mensagem pronta pelo WhatsApp ou telefone do aparelho, registro do contato, silenciar, dispensar com motivo e fechamento automático com evidência.
- Mostrar na página **Resultados** o que mudou desde que a academia usa o BeltFlow, com cada número conferível numa lista de prova.

## Como foi feito
- **Três frentes em paralelo, pelo contrato:**
  - banco: migrations, pgTAP, sabotagens e desempenho;
  - app: camada de dados, permissões, ações do servidor e textos;
  - telas: Ações, aviso, Resultados, configurações e a integração na Visão geral, no menu, na ficha do aluno e no CRM.
- **Integração e E2E:** `actions.spec.ts` e `actions-mobile.spec.ts`.
- **Três revisões independentes:** segurança, banco adversarial e UX com capturas.
- **Uma rodada de correção em duas frentes:**
  - FIX-BANCO: itens 1 a 25, migration `20261228000400`;
  - FIX-TELAS: itens 26 a 41.

## Critérios de aceitação
| # | Critério | Status | Evidência |
|---|---|---|---|
| A1 | Cada sinal abre no cenário certo e não abre nas bordas (afastado, experimental, nunca treinou, fatura cancelada) | ✅ | pgTAP 34 e 37 com relógio fixo, inclusive casos exatamente na borda de cada prazo |
| A2 | Deduplicação: duas rodadas e duas sessões ao mesmo tempo não duplicam; episódio novo cria aviso novo | ✅ | pgTAP; corrida de duas sessões em `supabase/tests/perf/actions_refresh.mjs` |
| A3 | Fechamento automático com evidência (presença, pagamento, etapa, certificado, graduação) | ✅ | pgTAP 34 e 37; evidências conferidas na revisão de banco |
| A4 | Silenciar e dispensar voltam na data certa; dispensa exige motivo ("outro" exige nota) | ✅ | pgTAP, E2E |
| A5 | Histórico completo do aviso: sinal, ação, responsável, data, situação, resultado e evidência | ✅ | pgTAP, E2E, capturas |
| A6 | Cada papel vê só os avisos dele; professor não vê aluno de turma alheia nem de matrícula futura | ✅ | pgTAP positivo e negativo; espelho SQL e TS (`db-mirror`) |
| A7 | Menor recebe pelo responsável; "Não contatar pelo app" esconde WhatsApp e Ligar; só o "Sim, mandei" registra | ✅ | unitários de `messages.ts`, E2E |
| A8 | Cada indicador bate com o cálculo à mão e a lista de prova tem exatamente os registros do número | ✅ | pgTAP 35 e 37 (pesos `num_weight` e `den_weight`) |
| A9 | Rodada com 2 mil alunos, 100 mil presenças e 20 mil faturas abaixo de 500 ms | ✅ | ver tabela de desempenho |
| A10 | Isolamento entre academias em todas as tabelas e funções novas | ✅ | pgTAP por UUID conhecido; funções de um aviso recebem a academia da URL |
| G1 | check, `test:db`, sabotagens, mutações, `db lint`, E2E duas vezes | ✅ local / ⏳ CI | seção abaixo |
| G2 | Documentos | ✅ | DATABASE, SECURITY, DEPLOYMENT, ARCHITECTURE, DATA_INVENTORY, DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY |
| G3 | Três revisões e rodada de correções | ✅ | `REVIEWS_08A.md` |

## Testes executados (verificação final, 20/12/2026)
| Verificação | Resultado |
|---|---|
| `npm run check` (lint, typecheck, unitários, build) | verde; 2844 unitários em 116 arquivos |
| pgTAP (`npm run test:db`) | 2325 asserções em 37 arquivos, todas passaram (34, 35 e 37 da 08a; 37: 112) |
| Sabotagens (`scripts/pgtap-sabotage.mjs`) | 347 pegas (S247 a S347 da 08a), 0 pendentes, schema intacto |
| Mutações (`scripts/db-mirror-mutations.mjs`) | 200 pegas (K01 a K31 da 08a), nenhuma escapou |
| `supabase db lint` | só o erro interno conhecido `extensions.apply_pg_net_grants` (não é nosso) |
| Desempenho (`supabase/tests/perf/actions_refresh.mjs`) | rodada forçada 109 ms e de todo dia 123 ms (medianas); corrida de duas sessões sem duplicata; ação gravada durante o fechamento termina "feito" |
| E2E completo (`next build` + `next start`, mesmo servidor, banco resetado antes de cada) | rodada 1: 188 passaram, 15 pulados; rodada 2: 188 passaram, 15 pulados; nenhuma falha |

Os pulados são testes restritos a um tamanho de tela (computador ou celular), de propósito.

### Desempenho (A9, banco local)
| Medida | Antes das correções | Depois |
|---|---|---|
| Rodada forçada | 416 ms (com a elegibilidade) | 122 ms |
| Rodada de todo dia | 98 ms | 120 ms |
| "Pronto para avaliação" (rodada à parte, uma vez por dia) | — | 337 ms |
| Lista completa (4.285 avisos) | 541 ms | 282 ms |
| Aviso mais urgente da Visão geral (`p_limit` 1) | — | 59 ms |

Na primeira rodada da verificação final, quatro rodadas seguidas levaram cerca de 4 s logo depois de abrir 4.285 avisos de uma vez (provável estatística desatualizada da tabela `alerts` até o autoanalyze). Não se repetiu em três execuções seguintes nem em 20 chamadas seguidas na mesma sessão (110 a 137 ms). Testei forçar plano novo a cada chamada (`plan_cache_mode`): piorou a primeira rodada (2,1 s) e a elegibilidade (740 ms), então ficou como está. Em produção os avisos crescem aos poucos; vale observar no piloto.

**Ambiente:** o servidor do E2E caía no meio da suíte quando subia via `cmd` ou como tarefa de segundo plano do terminal; subindo o `node` direto como processo próprio, as duas rodadas passaram sem queda. Não é defeito do app.

## O que foi entregue
- **Banco** (migrations `20261228000100` a `000400`):
  - tabelas `alert_settings`, `alerts`, `alert_events` (só acréscimo, sem `TRUNCATE`) e `message_templates`, mais as colunas `contact_opt_out` de alunos e responsáveis;
  - rodada leve `refresh_academy_alerts` (trava de 10 minutos, `p_force` no máximo uma vez por minuto, falha registrada em `last_refresh_error_at`), `refresh_graduation_alerts` (uma vez por dia, só dono e aprovador) e `refresh_alerts_nightly` para o `pg_cron` em produção;
  - `list_alerts` numa consulta só, com paginação e ordem de urgência; `alert_counts`, `get_alert`, `alert_history`, `act_on_alert`, `snooze_alert` e `dismiss_alert`;
  - `academy_results` e `academy_results_rows` (lista de prova com pesos, data relacionada, "em observação" e meses apagados);
  - `purge_old_alerts` (guarda de 13 meses); notas de interessado apagadas com "Excluir dados" e com a anonimização de 180 dias.
- **Telas:**
  - **Ações** (`/app/<slug>/actions`): grupos por urgência, pílulas por tipo, uma linha que diz o que o papel vê, cartão com o fato e o último contato, botão principal e "Registrar contato", menu "Mais" (Ligar, Ver a ficha, Lembrar depois, Dispensar, Histórico);
  - **página do aviso** com histórico e registro de contato;
  - **Resultados** (`/app/<slug>/results` e `/results/<indicador>`): indicadores do mês contra "Antes do BeltFlow", "Como é calculado" e a lista de prova com totais; 404 de verdade para quem não pode ver;
  - **Configurações → Ações:** prazos, sinais ligados, início do uso do BeltFlow e textos das mensagens (aluno e responsável, com prévia);
  - **integrações:** destaque do aviso mais urgente na Visão geral, contador no menu, avisos na ficha do aluno e do interessado, "Não contatar pelo app" na ficha.

## Revisões
- **Segurança:** nada crítico nem alto. Corrigidos:
  - M1: notas de interessado sobreviviam à exclusão e à anonimização;
  - B1: a página do aviso mostrava histórico de outra academia;
  - B2: matrícula futura dava visibilidade ao professor;
  - B3: `p_force` sem limite;
  - B4: caracteres aceitos diferentes no banco e no app;
  - B5: `purge` sem documentação nem agendamento.
- **Banco adversarial:** 4 altos, 8 médios e 11 baixos, todos corrigidos. Os altos eram:
  - dispensar ou silenciar calava a escalada para "possível abandono";
  - a volta de afastamento abria "possível abandono" na hora;
  - turma fechava como recuperada sem ter recuperado;
  - testes fracos (mutações que passavam).
- **UX:** 3 altos corrigidos (alcance por papel, último contato no cartão, lista de prova sem valores), mais os médios e baixos dos itens 29 a 41.

## Evidências visuais
`docs/sprints/sprint-08/captures-08a/`, a 1440x900 e a 375x812, dos cinco papéis: 136 capturas da revisão e 76 `-depois`, com os scripts. Nenhuma tela tem rolagem lateral.

## Decisões para o fundador confirmar
Estão em `docs/DECISIONS.md`, seção "Sprint 08a". As principais:
- **F7 da Sprint 05:** registrar um pagamento a partir da Visão geral, no celular, passou de 4 para 5 toques (3 a partir do Financeiro). O fundador decide se aceita ou se o destaque mantém um atalho.
- **Botão principal azul-marinho**, não laranja, para manter uma ação laranja por tela.
- **"Não contatar pelo app"** esconde mensagem e ligação; só dono e admin marcam.
- **`{nome}`** nos textos passa a ser quem recebe (o responsável, no caso de menor).
- **Elegibilidade** calculada uma vez por dia (madrugada em produção); quem fica pronto no meio do dia aparece no dia seguinte.
- Regras de **episódio, fechamento e reabertura**, **retenção** (arquivado sai na data do arquivamento) e **matrículas** (a volta de afastamento não conta).
- **404 de Resultados** via cabeçalho `x-beltflow-pathname` gravado pelo `proxy.ts`. Ele nunca decide acesso a dado e vale uma olhada.

## Riscos e pendências
- **Produção:** agendar `refresh_alerts_nightly` e `purge_old_alerts` no `pg_cron` (`docs/DEPLOYMENT.md`, item 11). Não foi testado aqui porque o Supabase de nuvem ainda não existe.
- **Textos das mensagens:** provisórios até o advogado (menores, LGPD).
- **Lista de prova:** os registros de mensalidade, presença e graduação ainda não viram link para a ficha, porque `academy_results_rows` não devolve o id do aluno. Isso entra na primeira migration da 08b.
- **Calibrar com o mestre no piloto:** prazos e quantidade de avisos, para não virar ruído.

## Próximos passos
1. O fundador aprova a 08a, confirma as decisões e autoriza o push e o PR (`feature/sprint-08a-actions` → `develop`).
2. Sprint 08b — Campeonatos (`docs/sprints/sprint-08/CONTRACT_08B.md`), a partir desta branch.
