# Roadmap — 90 dias
Datas propostas a partir de 18/12/2026, condicionadas a testes e dedicação. Não sacrificar segurança para cumprir prazo.
| Janela | Entrega |
|---|---|
|18–24/12|Entrevista, escopo, marca, GitHub, Supabase, Vercel, documentação|
|25–31/12|Auth, academias, permissões|
|01–07/01|Alunos, responsáveis, turmas, frequência|
|08–12/01|Graduação e mensalidades|
|13–16/01|Dashboard, certificados básicos, testes MVP|
|17/01–15/02|Piloto, treinamento, feedback, correções, portal, site e CRM|
|16/02–02/03|Intelligence, alertas, relatórios, certificados e campeonatos|
|03–17/03|Landing comercial, assinaturas, onboarding, estudo de caso, vendas|

## Sprints para Claude
1. Fundação: Next.js, Supabase, auth, memberships, RLS. Aceite: login, criação de academia, teste negativo entre tenants. **✅ Concluída em 18/12/2026** (ver `docs/sprints/SPRINT_01.md`). Pendente fora do código: push/CI remoto, projetos Supabase/Vercel.
2. Academias (configurações/timezone), alunos, professores, responsáveis. Aceite: CRUD validado, vínculo verificado, permissões. **✅ Concluída e integrada em `develop` em 18/12/2026** (PR #4, CI verde; ver `docs/sprints/SPRINT_02.md`). Pendente: confirmação das decisões tomadas sem o fundador.
3. Turmas, horários, sessões e frequência. Aceite: chamada mobile, registro único por aluno/sessão, histórico. **✅ Concluída e integrada em `develop` em 19/12/2026** (PR #5, CI verde; ver `docs/sprints/SPRINT_03.md`).
4. Graduação (usa a frequência da Sprint 03). Aceite: adulto/infantil, graus, critérios, histórico, aprovação autorizada, sem promoção automática. **✅ Concluída e integrada em `develop` em 19/12/2026** (PR #6, CI verde; ver `docs/sprints/SPRINT_04.md`). Depois dela, a defesa no banco contra a inversão de marcações da chamada (`docs/sprints/ATTENDANCE_ORDERING_PLAN.md`, em andamento).
5. Financeiro e dashboard. Aceite: valores corretos, pagamentos manuais, pendências e dados reais do banco. **✅ Concluída e integrada em `develop` em 19/12/2026** (PR #8, CI verde; ver `docs/sprints/SPRINT_05.md`). A defesa da chamada entrou antes, pelo PR #7.
6. Certificados básicos e auditoria MVP. Aceite: PDF válido, acesso restrito, testes, build, revisão de segurança. Dividida em **06a (certificados)** e **06b (histórico de alterações)** pelo fundador em 19/12/2026. **06a** (PR #9) e **06b** (PR #10) concluídas e integradas em `develop` em 20/12/2026 (relatórios `docs/sprints/SPRINT_06A.md` e `SPRINT_06B.md`).
7. Portais, site e CRM. Aceite: acesso próprio, vínculo responsável, página publicada, lead no funil. Dividida em **07a (portais)** e **07b (site e CRM)** pelo fundador em 19/12/2026. **07a** (PR #12) e **07b** (PR #13) concluídas e integradas em `develop` em 20/12/2026 (relatórios `docs/sprints/SPRINT_07A.md` e `docs/sprints/SPRINT_07B.md`).
8. Intelligence e campeonatos. Aceite: alertas deduplicados, métricas verificáveis, links oficiais. **Plano aprovado pelo fundador em 20/12/2026** (`docs/sprints/SPRINT_08_PLAN.md`: 08a ações e resultados, 08b campeonatos). 08a e 08b integradas em `develop` em 20/12/2026 (PRs #14 e #15; relatórios `SPRINT_08A.md` e `SPRINT_08B.md`). 
9. Evolução comercial: assinaturas, editor avançado, avaliação técnica, pagamentos e Super Admin conforme capacidade; não bloquear piloto por recursos avançados. **Plano aprovado pelo fundador em 20/12/2026** (`docs/sprints/SPRINT_09_PLAN.md`): **09a (assinaturas com cobrança manual)** integrada em `develop` pelo PR #17 em 20/12/2026 (relatório `docs/sprints/SPRINT_09A.md`); **09b (gateway)** depois do piloto; editor avançado e avaliação técnica em sprints próprias.
10. Prontidão para o piloto (gate do piloto). **Plano aprovado pelo fundador em 20/12/2026** (`docs/sprints/SPRINT_10_PLAN.md`): **10a (importar alunos, exportar dados, primeiros passos, Fale com a BeltFlow, CSP, limite de tentativas, backup testado) integrada em `develop` pelo PR #19 em 21/12/2026** (relatório `docs/sprints/SPRINT_10A.md`); **10c (ajustes antes do piloto: matrícula retroativa, um Beltinho no portal, atalho do financeiro e 44 px) integrada em `develop` pelo PR #21 em 21/12/2026** (relatório `docs/sprints/SPRINT_10C.md`); 10b (nuvem e `main`): plano aprovado em 21/12/2026, **10b-1 (preparação no repositório) integrada em `develop` pelo PR #23 em 21/12/2026** (relatório `docs/sprints/SPRINT_10B.md`); 10b-2 (o dia da subida, `docs/CLOUD_RUNBOOK.md`) uma semana antes do piloto, com o fundador. Antes dela, em 22/12/2026: **revisão geral do sistema inteiro** (`docs/sprints/PRE_PILOT_REVIEW.md`) e **10d (turma, plano e faixa a partir da planilha)** (`docs/sprints/SPRINT_10D.md`), prontas no computador, esperando a autorização do fundador para enviar.

Prompt recorrente: Leia CLAUDE.md e docs/, implemente somente a sprint N após apresentar plano e critérios. Execute testes, lint, typecheck e build; atualize documentação e informe limitações. Aguarde aprovação para a próxima sprint.

## Gates
MVP: fluxos essenciais + isolamento. Piloto: autorização de dados, treinamento, backup, feedback e baseline. Lançamento: revisão jurídica/técnica, cobrança testada, suporte, termos, onboarding, estudo de caso autorizado. Se gate falhar, adiar lançamento.

## Status por sprint
| Sprint | Status | Data | Relatório |
|---|---|---|---|
| 01 Fundação | Concluída e integrada em `develop` (PR #1, CI verde) | 18/12/2026 | `docs/sprints/SPRINT_01.md` |
| 02 Alunos, professores, responsáveis | Concluída e integrada em `develop` (PR #4, CI verde) | 18/12/2026 | `docs/sprints/SPRINT_02.md` |
| 03 Turmas e frequência | Concluída e integrada em `develop` (PR #5, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_03.md` |
| 04 Graduação | Concluída e integrada em `develop` (PR #6, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_04.md` |
| 05 Financeiro e painel | Concluída e integrada em `develop` (PR #8, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_05.md` |
| 06a Certificados | Concluída e integrada em `develop` (PR #9, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_06A.md` |
| 06b Histórico de alterações | Concluída e integrada em `develop` (PR #10, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_06B.md` |
| Design v2 claro | Concluído e integrado em `develop` (PR #11, CI verde) | 19/12/2026 | `docs/sprints/DESIGN_V2_REPORT.md` |
| 07a Portais do aluno e do responsável | Concluída e integrada em `develop` (PR #12, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_07A.md` |
| 07b Site da academia e CRM | Concluída e integrada em `develop` (PR #13, CI verde) | 19/12/2026 | `docs/sprints/SPRINT_07B.md` |
| 08a Ações e Resultados | Concluída e integrada em `develop` (PR #14, CI verde) | 20/12/2026 | `docs/sprints/SPRINT_08A.md` |
| 08b Campeonatos | Concluída e integrada em `develop` (PR #15, CI verde) | 20/12/2026 | `docs/sprints/SPRINT_08B.md` |
| 09a Assinaturas com cobrança manual | Concluída e integrada em `develop` (PR #17, CI verde) | 20/12/2026 | `docs/sprints/SPRINT_09A.md` |
| 11 Cadastro mais rápido (fotos em lote e desfazer importação) | Concluída e integrada em `develop` (PRs #50 e #51, CI verde) | 24/12/2026 | `docs/sprints/SPRINT_11A.md` e `SPRINT_11B.md` |
| 12 Os números de antes (linha de base informada) | Concluída e integrada em `develop` (PR #53, CI verde) | 24/12/2026 | `docs/sprints/SPRINT_12.md` |
| 13 Três versões visuais (Claro, Escuro e Azul) | Concluída e integrada em `develop` (PR #57, CI verde) | 24/12/2026 | `docs/sprints/SPRINT_13.md` |
| 14 Mural de recados | Concluída e integrada em `develop` (PR #59, CI verde) | 24/12/2026 | `docs/sprints/SPRINT_14.md` |
| 15 Da primeira chamada à primeira cobrança | Concluída e integrada em `develop` (PR #61, CI verde) | 25/12/2026 | `docs/sprints/SPRINT_15.md` |
| 16 Do cadastro ao portal | Concluída e integrada em `develop` (PR #63, CI verde) | 25/12/2026 | `docs/sprints/SPRINT_16.md` |
| 17 Da matrícula ao pagamento | Concluída e integrada em `develop` (PR #67, CI verde nos obrigatórios) | 25/12/2026 | `docs/sprints/SPRINT_17.md` |
| 18 O primeiro mês sem atrito | Concluída e integrada em `develop` (PR #68, CI verde) | 25/12/2026 | `docs/sprints/SPRINT_18.md` |
| 19 O dinheiro do dia e os dias da academia | Concluída e integrada em `develop` (PRs #73, #74 e #75, CI verde nos obrigatórios) | 26/12/2026 | `docs/sprints/SPRINT_19.md` |
| 20 O aplicativo da academia, avisos e recado | Concluída e integrada em `develop` (PR #76, CI verde). Falta a prova no celular | 26/12/2026 | `docs/sprints/SPRINT_20.md` |
| 21 O pacote de vendas | Aprovada em 26/12/2026. 21a (aviso de erro) em `develop` (PR #79). 21b (contrato, PR #82), 21c sem a Stripe (cobrança, PR #84) e 21d (página de vendas, PR #81) prontas, em rascunho até a subida. A Stripe espera as chaves de teste | — | `docs/sprints/SPRINT_21.md` |
| 09b Pagamento online | Depois do piloto | — | `docs/sprints/SPRINT_09_PLAN.md` |
| 10a Pronto para o piloto | Concluída e integrada em `develop` (PR #19, CI verde) | 21/12/2026 | `docs/sprints/SPRINT_10A.md` |
| 10c Ajustes antes do piloto | Concluída e integrada em `develop` (PR #21, CI verde) | 21/12/2026 | `docs/sprints/SPRINT_10C.md` |
| 10b-1 Preparação da nuvem | Concluída e integrada em `develop` (PR #23, CI verde) | 21/12/2026 | `docs/sprints/SPRINT_10B.md` |
| Revisão geral antes do piloto | Integrada em `develop` (PR #27) | 22/12/2026 | `docs/sprints/PRE_PILOT_REVIEW.md` |
| 10d Turma, plano e faixa pela planilha | Integrada em `develop` (PR #27) | 22/12/2026 | `docs/sprints/SPRINT_10D.md` |
| 10b-2 O dia da subida | Com o fundador; primeiro dia do piloto em 18/01/2027 | 08/01/2027 (meta) | `docs/CLOUD_RUNBOOK.md` |
