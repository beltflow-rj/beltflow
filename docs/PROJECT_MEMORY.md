# BeltFlow — Memória do projeto

> **Para que serve:** é o ponto de retomada. Num chat novo ou depois de um `/clear`, leia este arquivo e o `CLAUDE.md` antes de qualquer coisa.
> **Regra do fundador:** toda vez que algo for construído, mudado ou atualizado, este arquivo é atualizado no fim da tarefa.
> **Última atualização:** 25/12/2026 — **Sprints 15 a 18 (o primeiro mês sem atrito) concluídas, em `develop`**; app no ar no ambiente de teste (só dados fictícios); contas de GitHub, Vercel e Supabase da BeltFlow criadas, no plano gratuito. A última revisão completa deste arquivo foi em 22/12/2026. Todo o código planejado para antes do piloto está em `develop`. **O que falta é a 10b-2 (o dia da subida para a nuvem)**, que depende da lista do fundador.

---

## 0. Onde paramos (leia primeiro) — 25/12/2026

**Em uma frase:** o sistema está pronto para o piloto e está no ar só para teste, com dados fictícios; falta a subida de verdade, com o fundador.

| Assunto | Situação |
|---|---|
| Código | Sprints 01 a 10a, 10b-1, 10c, 10d, 11 (a e b) e a revisão geral antes do piloto, todas em `develop` (PRs #1 a #71), inclusive as Sprints 12 a 18, as correções do ensaio e os consertos da subida |
| Próximo passo | **10b-2, o dia da subida:** `docs/CLOUD_RUNBOOK.md`. Só com o fundador, em **08/01/2027**. Primeiro dia do piloto: **18/01/2027**, meta dele de 26/12 ("o mais rápido possível"); **15/02/2027** é a data limite. Depende do domínio até 29/12, da conversa com o mestre até 08/01 e do termo assinado até 11/01; se um atrasar, anda uma semana (`docs/PILOT_CALENDAR.md`). A Sprint 20 não atrasa o primeiro dia |
| O que trava | A lista do fundador: `docs/FOUNDER_CHECKLIST.md` (domínio, Resend, advogado, mestre, data, Supabase Pro, Vercel Pro, repositório privado). Domínio e advogado são os que mais demoram |
| Decisões para confirmar | As de 24 a 26/12/2026, numa lista só e em linguagem simples: `docs/PENDING_DECISIONS.md` (N, M, F, G, K, L, V, Q, P, S, Y, W e PC1 a PC5 de `docs/DECISIONS.md`), mais T7 a T16 (19a) e Z1 a Z20 (19b), só em `docs/DECISIONS.md`. As anteriores, até E6, ele já confirmou |
| Sprint em andamento | **Sprint 19 (o dinheiro do dia e os dias sem aula),** aprovada em 25/12/2026 com as seis recomendações: plano `docs/sprints/SPRINT_19_PLAN.md`. **19a e 19b prontas e juntas na `feature/sprint-19b-screens`**, com a revisão independente das duas corrigida, sem push nem nuvem (migrations `20270101002200` a `002500`): relatório `docs/sprints/SPRINT_19.md`, contrato do banco em `docs/sprints/sprint-19/CONTRACT.md`. A 19c (professor que dá baixa) está em `feature/sprint-19c-screens`. A última integrada foi a **18**, PR #68, merge `a228d98` |
| Próxima sprint | Nenhuma escolhida. A fila está em `docs/sprints/sprint-17/STUDY.md` (19b, 19c, 19e e 19j a 19n), tudo raro |
| Lacunas que sobraram | Em `docs/research/PILOT_GAPS_24_12_2026.md`; dias de treino na ficha de cada aluno, só se o mestre disser que há muitas combinações |
| Em stand-by | **WhatsApp automático:** ele está resolvendo. Não propor de novo; a pesquisa está em `docs/WHATSAPP_STANDBY.md` |
| Depois do piloto | 09b (pagamento online) |
| Instagram e vídeos | Em outra sessão e outra branch (seção 0.3b) |

**App de teste:** cada merge no `develop` publica a prévia na Vercel, com o banco `beltflow-dev`. **Migration nova pede aplicar nele antes do merge, com o "pode" do fundador** (`docs/TEST_ENVIRONMENT.md`). Já tem uma academia, ainda sem alunos. O roteiro para ele testar é o `docs/TEST_SCRIPT.md`; em 24/12 pediu para seguir construindo e testar depois.

**Repositório:** `beltflow-rj/beltflow`, público e gratuito por enquanto. `main` e `develop` só aceitam PR com os dois checks verdes, sem force-push nem exclusão. Antes de dado real: a verificação em duas etapas conferida em todas as contas e, nesta ordem, GitHub Pro, teto de gasto e repositório privado. Quando ele avisar que ficou privado, conferir o CI na mesma hora (`docs/GITHUB_TRANSFER.md`, "Para o Claude"). O pacote do advogado está completo; falta o fundador mandar.

**Autorização (mudou em 23/12/2026):** push, PR, Auto-fix e merge no `develop` são feitos sem pedir, com os dois checks verdes. O `main`, o deploy, a nuvem, apagar, acessos, gastos e decisões de produto continuam com o "pode" do fundador. Texto completo no `CLAUDE.md`.

**Se ele pedir "siga o trabalho" sem dizer o quê:** a 10b-2 não começa sem ele. Dá para adiantar as pendências pequenas da seção 11, uma de cada vez.

### 0.1 Mapa das branches e das pastas
| Branch ou pasta | O que é |
|---|---|
| `develop` | Integração, com tudo. Toda branch nova sai daqui |
| `main` | Só o kit de planejamento. Vira produção na 10b-2, pelo PR descrito em `docs/sprints/sprint-10/PR_MAIN.md` |
| `feature/social-kit` (pasta `C:\Users\lucas\beltflow-social`) | Instagram, carrosséis e vídeos. **Só local, sem push.** É de outra sessão: não mexer |
| `wip/handoff` e as referências `refs/backup/*` | Roteiros e versões antigas da revisão. **Só locais, nunca enviar.** Podem ser apagadas, porque o PR #27 já foi mergeado; confirmar antes com o fundador |
| `backup/10b1-before-key-removal` | Contém uma chave padrão do Supabase local. **Nunca enviar.** Apagar só se o fundador disser que sim |
| `C:\Users\lucas\beltflow-06b` | Cópia antiga da Sprint 06b, já integrada. Pode sair quando ele quiser |
| Outras branches `feature/*`, `docs/*` e `fix/*` | Já integradas; são só histórico |

- **Fora do Git, de propósito:** `.impeccable/`, `brand/social/BeltFlow_Social/`, `.env.local` e `backups/`. Nunca adicionar.
- **Armadilha:** apagar no GitHub a branch base de um PR fecha o PR. Antes, mude a base com `gh pr edit N --base develop`. Mudar a base não roda os testes de novo: feche e reabra o PR antes do merge.
- **CI:** dois checks decidem o merge, `Lint, typecheck, unit tests, build` (uns 7 minutos) e `Database` (uns 12, com as sabotagens em paralelo). O check "Vercel" é o da prévia da BeltFlow e deve passar: não impede o merge, mas vermelho quer dizer que a prévia não montou. Ver o motivo antes de mesclar.
- **Navegador no GitHub (25/12/2026, PR #62):** os cinco checks "Browser tests" rodam a suíte inteira do Playwright, em quatro partes no Chromium (3 a 6 minutos de teste) e uma no motor do Safari (10 minutos), a cada PR com código. Não são obrigatórios, mas vermelho pede ver antes de mesclar. **Rodar a suíte inteira neste computador deixou de ser preciso:** ele fica para os specs do que se está mudando. É de graça enquanto o repositório é público; privado, gasta os 3.000 minutos por mês do GitHub Pro (cerca de 45 por rodada).
- **Merge:** `gh pr merge N --merge --match-head-commit <sha>`, só com os dois checks verdes. O commit do merge leva o e-mail da conta até o fundador ligar "Keep my email addresses private" no GitHub; `--author-email` com o noreply foi recusado em 24/12/2026 ("Invalid email address").

> As seções 0.2 a 0.4i contam cada entrega na ordem em que saiu. São **histórico**: o que vale hoje está acima.

### 0.2 Histórico: 06a, 06b e design v2 (integradas em 20/12, PRs #9 a #11)
- **06a — Certificados.** Relatório `docs/sprints/SPRINT_06A.md`; contrato `docs/sprints/sprint-06/CONTRACT_06A.md`; maquetes aprovadas `docs/design/certificado/`; capturas `docs/sprints/sprint-06/captures/`. PDF na hora (pdfkit 0.21, Manrope estática em `brand/fonts/`), 3 modelos (`classic`, `modern`, `minimal`, um arquivo por modelo em `src/lib/certificates/templates/`), o dono edita o modelo, emissão um a um e em lote, cancelamento com motivo, interruptor de graus na `/platform`. Migrations `20261224000100` a `000500`. Números: 1914 unitários, 1378 pgTAP, 130 mutações, 81 sabotagens, E2E 120 + 1 pulado duas vezes. Decisões a confirmar em `DECISIONS.md` (interpretação da D-S6-3, marca de graus vale na emissão, ninguém emite o próprio certificado, academia não pode mais ser apagada, paleta e cor padrão).
- **06b — Histórico de alterações** (na worktree). Relatório `docs/sprints/SPRINT_06B.md` (nela); contrato `docs/sprints/sprint-06/CONTRACT_06B.md`. `audit_logs` sem leitura direta; só o dono, pela RPC `audit_feed` e pela tela Configurações → Histórico de alterações; mapa de campos com negação por padrão (teste estático `tests/unit/audit-map.test.ts` falha se uma tabela auditada ficar fora). Migration `20261225000100`. Números: 1951 unitários, 1451 pgTAP, 106 sabotagens, 141 mutações, 8,9 ms com 100 mil linhas, E2E 128 + 9 pulados (por projeto, de propósito) duas vezes. Decisões a confirmar no relatório (nomes de pessoas só "alterado"; "Equipe BeltFlow" para quem é de fora; agrupamento dos tipos).
- **Design v2 claro.** Relatório `docs/sprints/DESIGN_V2_REPORT.md`; direção e peças `docs/design/DESIGN_V2.md`; capturas `docs/design/v2-implementation/` (por frente, `compartilhado/`, `claro/`); regras comuns `docs/design/v2-implementation/BRIEF_TELAS.md`. Barra lateral (folha abaixo de 1024 px), nomes "Visão geral", "Frequência", "Graduações", laranja `#E45735` só na ação principal, Beltinho no cartão de destaque. **Pedido do fundador depois:** blocos escuros viraram claros (branco a azul muito claro, linhas finas; azul-marinho só em detalhes). Peças: `AppShell`, `PageHeader`/`ActionLink`, `HighlightCard` (`compact`, `orange`), `StatCard`, `SectionCard`, `StatusPill`, `Beltinho`, `Sheet`, faixa única no `BeltChip`, `SubmitButton` em pílula, `SwitchTrack`. Números: 1958 unitários, E2E 120 + 1 pulado duas vezes. Fora por falta de dado real: formas de pagamento, gráficos históricos, "Frequência %", "Treinos", "Ações do dia", faixa na chamada; tema escuro depois.

### 0.3 Instagram @beltflow (pedido do fundador, 19/12)
- Peças em `brand/social/instagram/` (commit `1b8422d`, na branch da 07a): foto de perfil (3 opções; **recomendada a A**, busto do Beltinho no azul tatame), 3 carrosséis de 7 slides para fixar (apresentação; "a folha de chamada pode se aposentar"; "quem gradua é o mestre"), `LEGENDAS.md`, `PERFIL.md` (bio de 142 caracteres, nome "BeltFlow | Gestão de academia"), `CRITICA.md`, HTML-fonte e `scripts/render.mjs`. Nada publicado: o fundador posta.
- **O fundador decide antes de postar:** a resposta para quem mandar "PILOTO" no direct; suavizar ou não "Pensada com a LGPD desde o primeiro dia" e "nada de CPF, RG ou dado de saúde" (revisão jurídica pendente; CPF pode voltar no financeiro); perfil sem link por enquanto.

### 0.3b Carrosséis e vídeos (outra sessão, `feature/social-kit`)
- Pasta `C:\Users\lucas\beltflow-social`, commits só locais. A sessão "Integrar o manual social do Instagram" cuida disso.
- **Carrossel de 23/12:** pronto em `C:\Users\lucas\Downloads\CARROSSEL 23-12 - FIXAR`. A frase da legenda ("Foi ouvindo um mestre falar dessas perguntas que a BeltFlow começou") foi confirmada pelo fundador em 22/12. Quem publica é ele.
- **Skill `beltflow-historinha`:** teasers animados com o Beltinho, de 10 a 60 segundos.
- **Teaser "De quem é esse chinelo?" (15 s):** guia em `C:\Users\lucas\Downloads\TEASER 2 - CHINELO\GUIA.pdf`. O fundador gera as 7 imagens, começando pelo chinelo com teia e a aranhinha, e manda para conferir naquela sessão.
- Quando essa branch for para o `develop`, pode dar conflito neste arquivo: vale a versão do `develop`, mais o que for de social.

### 0.4 Sprint 07a — Portais do aluno e do responsável (CONCLUÍDA; integrada em `develop` pelo PR #12 em 20/12)
- Relatório `docs/sprints/SPRINT_07A.md`; contrato `docs/sprints/sprint-07/CONTRACT_07A.md`; capturas `docs/sprints/sprint-07/captures/` (sem sufixo = revisão; `-depois` = após as correções).
- Números finais: 2181 unitários, 1666 pgTAP (29 e 30), 164 sabotagens (S107–S164 da 07a), 151 mutações, E2E 147 + 15 pulados duas vezes no mesmo servidor.
- Migrations `20261226000100`, `000200` e `000300` (correções das revisões: ninguém confere o próprio vínculo nem antes de ligar a conta; quem cria o convite não aceita (`portal_invitation_own`); trocar e-mail desliga a conta, exceto quando o mesmo UPDATE troca e-mail e conta juntos (seed); revogar apaga a conferência; `not_found` para quem é de fora; frequência só recente; certificados de graduação anulada fora; professor-pai pelo e-mail; `create_portal_invitation` devolve `expires_at`).
- App: aceite sempre leva a `/portal` (com `?bem-vindo=1`), aviso neutro para conta sem acesso, "Minha conta" na moldura do portal para quem só tem portal, 404 do portal com "Voltar ao portal", convite com "Criar conta" em destaque, termos provisórios versão `2026-12-portal-provisorio-2`.
- Decisões para o fundador: `docs/DECISIONS.md`, seção "Sprint 07a" (+ e-mail mascarado na mensagem do convite; versão dos termos trocada; Beltinho 2x no Início).
- Pendências: checklist da produção (confirmação obrigatória também da troca de e-mail; SMTP); textos jurídicos provisórios.

### 0.4b Sprint 07b — Site da academia e CRM (CONCLUÍDA; integrada em `develop` pelo PR #13 em 20/12)
- Relatório `docs/sprints/SPRINT_07B.md`; contrato `docs/sprints/sprint-07/CONTRACT_07B.md`; capturas `docs/sprints/sprint-07/captures-07b/` (sem sufixo = revisão; `-depois` = após as correções de UX).
- Números finais: 2615 unitários, 1979 pgTAP em 34 arquivos (31: 202, 32: 68, 33: 43), 246 sabotagens (S165–S246 da 07b), 169 mutações (L01–L18 da 07b), S10 154 ms com 10 mil leads, E2E 171 + 16 pulados duas vezes no mesmo servidor.
- Migrations `20261227000100` (CRM e site), `000200` (envio do `site-assets`), `000300` (resultado do contato em lista fechada), `000400` (correções das revisões: enchente tira o mais antigo da quarentena, spam fora da auditoria, /48 com 60 por dia, deduplicação só com contato + "para quem" + primeiro nome da criança, versões de consentimento conhecidas, caracteres invisíveis recusados, chaves de erro da conversão, perdido reaberto sem aula) e `000500` (conversão de criança cria aluno, responsável e vínculo legal na mesma transação).
- App: site `/a/<slug>` sem cookies e `no-store` (só `public_site` para o `anon`); rota POST `/a/<slug>/interesse` (honeypot `hp_field`, tempo mínimo assinado, origem, 16 KB, Zod, HMAC do IP com `x-real-ip`/`x-forwarded-for` na Vercel; sem IP confiável em produção não grava); `src/lib/public/lead-intake.ts` é o único arquivo com `SUPABASE_SECRET_KEY`; CRM `/app/<slug>/leads` com ação laranja por etapa; Configurações → Site com prévia nos componentes do site; editor da plataforma; cartão "Interessados".
- `.env.local` (não versionado) tem a chave `service_role` local, `LEAD_IP_HMAC_SECRET` e `LEAD_ALLOW_FIXED_IP=1`.
- Decisões para o fundador: `docs/DECISIONS.md`, seções "Sprint 07b" (revisões e correções de UX) e ADRs 0010–0012.
- Pendências antes de publicar site real: agendar `anonymize_stale_leads`, textos jurídicos, segredos na Vercel e checar o cabeçalho de IP no preview; Turnstile se houver enchente (D-S7-9); conteúdo extra do site (D-S7-14) com o fundador.
- Teste intermitente antigo, fora da 07b: `responsive.spec.ts:231` falhou uma vez numa rodada intermediária.

### 0.4c Sprint 08 — 08a Ações e Resultados e 08b Campeonatos (as duas INTEGRADAS em `develop` em 20/12 pelos PRs #14 e #15)
- Plano `docs/sprints/SPRINT_08_PLAN.md` **aprovado como está** (D-S8-0 a D-S8-14 com a recomendação; registro em `docs/DECISIONS.md`). Contrato `docs/sprints/sprint-08/CONTRACT_08A.md`.
- Branches locais: `feature/sprint-08-plan` (plano, saiu do `develop` `fc6a1ac`) → `feature/sprint-08a-actions` (pasta principal).
- Frentes em paralelo (mesma pasta, arquivos separados): BANCO (migrations `20261228000100_actions.sql` e `000200_results.sql`, pgTAP 34 e 35, sabotagens do grupo `08a`, perf `actions_refresh.mjs`, tipos), APP (permissões, DAL, mensagens, métricas, Server Actions, erros), TELAS (Ações, Resultados, Configurações → Ações, menu, destaque da Visão geral, painéis nas fichas, E2E `actions*.spec.ts`). Só a BANCO usa o banco.
- **Feito:** as três frentes integradas; E2E corrigido (187 passaram, 15 pulados, duas vezes); revisões de segurança (0 crítico/alto, 1 médio), banco (4 altos, 8 médios) e UX (136 capturas em `docs/sprints/sprint-08/captures-08a/`). Achados e a lista de correção em `docs/sprints/sprint-08/REVIEWS_08A.md`; decisões em `docs/DECISIONS.md`, seção "Sprint 08a — ações e resultados".
- **FIX-BANCO concluída (20/12):** itens 1–25 na migration `20261228000400_actions_review_fixes.sql` (detalhes em `docs/DATABASE.md`, "Correções das revisões"): rodada leve na página + `refresh_graduation_alerts` (1x/dia, dono ou aprovador) + `refresh_alerts_nightly` (pg_cron, `docs/DEPLOYMENT.md` item 11); `list_alerts` numa consulta (visão `private.alert_list`, `p_limit`/`p_offset`, `fact_on`, `last_action`); RPCs de um aviso com `p_academy_id`; outcome `message_sent`; resultados com pesos, observação de 14 dias e `data_purged`. pgTAP 37 (112), sabotagens 347 (S301–S347 novas), mutações 200 (K21–K31), perf: página ~120 ms, lista da Visão geral ~60 ms, as duas corridas ok.
- **FIX-TELAS concluída (20/12):** itens 26–41 (alcance por papel, último contato, lista de prova com valores, menu "Mais", textos de aluno e responsável, 404 real em Resultados via `x-beltflow-pathname` no `proxy.ts`); 76 capturas `-depois`.
- **Verificação final (20/12):** check verde (2844 unitários), pgTAP 2325 em 37 arquivos, 347 sabotagens, 200 mutações, `db lint` ok, perf ok, E2E 188 passaram e 15 pulados, duas vezes. **Relatório: `docs/sprints/SPRINT_08A.md`.**
- **Pendência levada para a 08b:** `academy_results_rows` devolver o id do aluno (link da lista de prova para a ficha).
- **08b — Campeonatos (CONCLUÍDA; integrada pelo PR #15 em 20/12):** branch `feature/sprint-08b-championships` (saiu da 08a `e521503`). Migrations `20261229000100` a `000300`, pgTAP 36 e 38, sabotagens S348–S458, mutações M01–M38, E2E `championships*.spec.ts`. Revisões em `docs/sprints/sprint-08/REVIEWS_08B.md` (segurança 1 médio; banco 4 médios; UX 1 alto, o formulário "Novo interessado" da 07b, corrigido). Verificação final: check verde (3068 unitários), pgTAP 2561 em 39 arquivos, 458 sabotagens, 238 mutações, `db lint` ok, E2E 198 passaram e 15 pulados duas vezes. **Relatório: `docs/sprints/SPRINT_08B.md`.** Capturas em `docs/sprints/sprint-08/captures-08b/`.
- **O fundador autorizou (20/12, madrugada) seguir o plano sem consulta enquanto dorme**; push, PR e merge ficaram para ele decidir de manhã.

### 0.4d Sprint 09a — Assinaturas da BeltFlow com cobrança manual (CONCLUÍDA; integrada em `develop` pelo PR #17 em 20/12)
- Plano `docs/sprints/SPRINT_09_PLAN.md` aprovado com todas as recomendações (D-S9-0 a D-S9-16). Contrato `docs/sprints/sprint-09/CONTRACT_09A.md`. Branch `feature/sprint-09a-billing` (saiu do `develop` `513087d`), sem push.
- **Banco:** migrations `20261230000100_platform_billing.sql`, `000200_academy_write_guard.sql` e `000300_billing_review_fixes.sql`. Tabelas `platform_*` (planos versionados, assinatura, faturas, pagamentos, eventos imutáveis, configuração). Guarda `private.require_writable_academy` (erro `academy_suspended`) em todas as portas de escrita e nas policies, inclusive Storage; leitura pela porta `private.require_read_role`; pedidos de titular LGPD por porta própria. `private.platform_today()` aceita `beltflow.test_today` só em sessão `postgres`. pgTAP 39, 40 (inclui o teste de catálogo B5) e 41.
- **App e telas:** `src/lib/billing/domain.ts`, `src/lib/data/{platform-billing,subscription}.ts`, `src/features/billing/*`, `src/components/billing/*`, `src/components/app/academy-read-only.tsx`; rotas `/platform/academies`, `/platform/academies/<slug>/subscription`, `/platform/plans`, `/platform/billing-settings` e `/app/<slug>/settings/subscription`. As chamadas da cobrança usam `untyped` + Zod.
- **Seed:** Demo em "Piloto"; academias sintéticas em cada situação (logins `teste.dono@`, `atrasada.dono@`, `suspensa.dono@`, `suspensa.professor@`, `limite.dono@beltflow.test`, senha `BeltFlow2026`).
- **Revisões** em `docs/sprints/sprint-09/REVIEWS_09A.md` (segurança 1 médio; banco 4 médios; UX 3 altos), todas corrigidas na rodada FIX-BANCO e FIX-TELAS, com as decisões do coordenador no fim do arquivo e em `docs/DECISIONS.md` ("Sprint 09a — assinaturas"). 232 capturas em `docs/sprints/sprint-09/captures-09a/`.
- **Verificação final:** check verde (3.332 unitários), pgTAP 2.935 em 42 arquivos, 540 sabotagens, 261 mutações, `db lint` ok, perf B11 ok, E2E 203 passaram e 17 pulados, duas vezes. **Relatório: `docs/sprints/SPRINT_09A.md`.**
- **PR #17** mergeado em `develop` em 20/12 com a autorização do fundador (merge `cab190b`; CI verde, só o check externo da Vercel falha). A 09b (gateway) só depois do piloto. **Próximo:** o fundador confirma as decisões da 09a e diz o que vem agora.

### 0.4e Sprint 10a — Pronto para o piloto (CONCLUÍDA; integrada em `develop` pelo PR #19 em 21/12)
- Plano `docs/sprints/SPRINT_10_PLAN.md` aprovado com todas as recomendações (D-S10-0 a D-S10-8). Contrato `docs/sprints/sprint-10/CONTRACT_10A.md`. Branch `feature/sprint-10a-pilot-ready` (saiu do `develop` `f83c506`), integrada em `develop` pelo **PR #19** (merge `3f64143`) em 21/12/2026, com CI verde (só o check Vercel externo falha).
- **Banco:** migrations `20261231000100_pilot_readiness.sql` e `000200_pilot_review_fixes.sql`. Tabelas `student_imports`, `data_exports`, `onboarding_dismissals`, `support_messages`, `private.action_rate_limits`. Funções `import_students` (prévia e gravação; trava por academia; normalização `private.squish_text`), `export_academy_data` (só o dono, também na suspensa), `academy_onboarding`/`dismiss_onboarding`, `send_support_message`/`my_support_messages`/`platform_support_messages` (com o e-mail do autor)/`set_support_message_status`, `private.consume_rate_limit`; porta nova `private.require_unguarded_role` (vale na suspensa). pgTAP 42 a 45.
- **App e telas:** `src/lib/import/*` (CSV próprio), `src/lib/export/*` (CSV e ZIP próprios), rota `POST /app/<slug>/settings/export/download`, `/app/<slug>/students/import`, `/app/<slug>/settings/export`, `/platform/messages`, `src/components/{import,onboarding,support}`, código do erro nas telas de erro e `src/instrumentation.ts`. **CSP** com nonce (`src/lib/http/csp.ts`, `src/proxy.ts`), app todo `force-dynamic`, Zod `jitless` em `src/instrumentation-client.ts`. E2E com o fixture `tests/e2e/fixtures.ts` (todo spec importa `test` dele e falha em violação de CSP).
- **Seed:** Academia Começo (`nova.dono@beltflow.test`, senha `BeltFlow2026`) sem nenhum passo feito; mensagens de exemplo na Demo.
- **Operação:** `scripts/backup-local.mjs` e `scripts/restore-local.mjs` (carga como `supabase_admin`; pasta `backups/` fora do Git), `docs/OPERATIONS.md`, `docs/PILOT_TRAINING.md`.
- **Revisões** em `docs/sprints/sprint-10/REVIEWS_10A.md` (segurança 2 médios; banco 1 médio; UX 3 altos), corrigidas na rodada FIX-BANCO e FIX-TELAS, com as decisões do coordenador no arquivo e em `docs/DECISIONS.md` ("Sprint 10a — pronto para o piloto", **para o fundador confirmar**: e-mail do autor para responder as mensagens, só mãe/pai/responsável legal contam como legal, tamanho da exportação). 152 capturas em `docs/sprints/sprint-10/captures-10a/`.
- **Verificação final:** check verde (3.592 unitários), pgTAP 3.221 em 46 arquivos, 614 sabotagens, 279 mutações, `db lint` ok, perf ok, backup e restauração com as contagens iguais, E2E 213 passaram e 17 pulados, duas vezes. **Relatório: `docs/sprints/SPRINT_10A.md`.**
- **Próximo:** feito (PR #19 mergeado; decisões confirmadas em 21/12).

### 0.4f Sprint 10c — Ajustes antes do piloto (CONCLUÍDA; integrada em `develop` pelo PR #21 em 21/12)
- **Origem:** recomendações A1, A5, A6 e A7 de `docs/PENDING_DECISIONS.md`, aceitas no "Confirmo todas". Plano `docs/sprints/SPRINT_10C_PLAN.md` aprovado com todas (D-10c-1 a D-10c-4). Branch `feature/sprint-10c-pre-pilot`, que saiu da `docs/post-10a-sync` (lista de decisões, confirmação e plano) e leva esses commits; enviada em 21/12: **PR #21** para `develop`.
- **A1, matrícula retroativa:** dono e admin escolhem "A partir de" (até 30 dias, nunca antes de `students.enrolled_on`, sem sobrepor a matrícula anterior na turma); o professor matricula a partir de hoje. Migrations `20261231000300_enrollment_backdate.sql` e `000400_enrollment_backdate_review.sql` (trava `FOR UPDATE` contra corrida com "Remover da turma"). `can.backdateEnrollments`, `ENROLLMENT_BACKDATE_DAYS` e `enrollmentStartRange` em `src/lib/classes/domain.ts`, campo `src/components/classes/enroll-start-field.tsx`. Na busca da turma, a data vale para os próximos e a tela avisa, com "Voltar para hoje". Sem falta automática nas aulas fechadas.
- **A5:** um Beltinho só no Início do portal (`src/components/portal/home.tsx`).
- **A6:** "Ver mensalidades" ao lado do aviso no destaque do financeiro (`home-highlight.ts`, `secondary`); pagamento em 4 toques.
- **A7:** `tests/e2e/tap-targets.spec.ts` mede todo controle de cada papel em 375 e 1280 px; `Button`, `Input`, `Select`, logotipo, aceite do site e quarentena com 44 px. Uma exceção: link dentro de frase na edição da turma.
- **Revisões:** segurança (2 baixos, corrigidos) e UX (2 médios e baixos, corrigidos ou registrados), em `docs/sprints/SPRINT_10C.md`, seção 3; decisões novas em `docs/DECISIONS.md`, "Sprint 10c — ajustes antes do piloto".
- **Verificação final:** check verde (3.608 unitários), pgTAP 3.253 em 48 arquivos, 624 sabotagens, 283 mutações, `db lint` ok, E2E 224 passaram e 17 pulados (a 1ª rodada achou uma corrida antiga no teste "Não contatar pelo app", corrigida no teste).
- **Próximo:** feito (PR #21 mergeado, `6436067`). Na 10b, aplicar as migrations antes do app.

### 0.4g Sprint 10b — Subir para a nuvem (10b-1 INTEGRADA em `develop` em 21/12, PR #23; 10b-2 com o fundador)
- Plano `docs/sprints/SPRINT_10B_PLAN.md` aprovado com todas (D-10b-1 a D-10b-7): dois projetos Supabase (`beltflow-prod` pago, `beltflow-dev` grátis para prévias), em **duas organizações**, porque o plano é da organização, Resend com domínio próprio, token de 30 min, logs da Vercel, PR `develop` → `main` com proteção, dados reais só depois do smoke, do backup e do repositório privado.
- **10b-1 entregue** na `feature/sprint-10b-cloud-prep` (saiu da `docs/sprint-10b-plan`, que tem o plano), no **PR #23** (https://github.com/beltflow-rj/beltflow/pull/23), mergeado em `develop` em 21/12 (`b48a4c4`, CI verde; só o check Vercel externo falha):
  - e-mails do Auth em português (`supabase/templates/`, `config.jsonc`, logo `public/brand/beltflow-logo-azul-email.png` gerado do SVG oficial);
  - `supabase/production/01_schedules.sql` e `02_first_super_admin.sql`, conferidos por `npm run db:verify-production`;
  - `npm run cloud:preflight` (seis variáveis, projeto ligado, URL de produção, migrations; `--preview <ref-do-beltflow-dev>` confere as prévias sem religar a pasta; desde 25/12/2026, só aceita o arquivo de produção em `beltflow-copias` e, se ele esteve no projeto ou no OneDrive, manda trocar as chaves antes de rodar de novo; valor que ainda é o texto do modelo reprova; e, com `--skip-migrations`, termina em "Variáveis certas", não em "Pronto para publicar"), `npm run cloud:smoke` (URL publicada; com `--site <slug>`, também o formulário do site), `npm run cloud:backup` (cópia da nuvem, com o ref do projeto no `meta.json`; desde 24/12/2026, conferida num banco descartável com `scripts/verify-backup.mjs`, nunca no local), lógica em `scripts/lib/cloud-checks.mjs` e `dump-counts.mjs`;
  - `docs/CLOUD_RUNBOOK.md` (o dia, passo a passo, com quem faz) e `docs/sprints/sprint-10/PR_MAIN.md`.
- **Publicar com a academia usando** (25/12/2026, branches `chore/safe-release` e `chore/launch-release`): seção 11 do `docs/CLOUD_RUNBOOK.md`, em quatro casos. Em cada um, primeiro o que o fundador faz; no fim, o que o Claude confere. `npm run db:api-compat` acusa o que o banco novo quebra na versão no ar (parâmetro, coluna, retorno e vínculo entre tabelas), barra no PR para o `main` e reprova em todos a exceção escrita que sobrar depois da publicação. Armadilhas do ensaio com o CLI: (1) a migration pendente do `develop` que refaz a mesma função desfaz a correção urgente na publicação seguinte, sem conflito no Git; a correção sai com teste pgTAP e vai também para dentro da pendente; (2) no `beltflow-dev`, o `--include-all` deixa a correção por cima da função mais nova; (3) a branch pode estar aberta noutra worktree, e por isso os comandos usam `git switch --detach origin/<branch>`. **Falta:** a primeira vez na nuvem e na Vercel.
- **Revisão de segurança:** 3 médios (erro da restauração com dado real, senha no chat, preflight com chaves de outro projeto) e 7 baixos, todos corrigidos.
- **Verificação:** check 3.629, pgTAP 3.253, SQL de produção ok, smoke ok, ensaio de backup e restauração ok, E2E 224 passaram e 17 pulados.
- **PNGs da marca (22/12/2026, PR #25, merge `d73f34f`):** as 24 exportações de `brand/exports/png/`, os 2 ícones do manifest, o `apple-icon.png` e o `favicon.ico` tinham o desenho de imagem quebrada do navegador. Refeitos dos SVGs oficiais com `npm run brand:png` (sharp, sem navegador); `tests/unit/brand-exports.test.ts` compara cada um com o SVG. O CLI do Supabase 3.7 usa `--remote` (não `--linked`).
- **Chave barrada no push:** a proteção do GitHub recusou o primeiro envio, porque a chave secreta padrão do Supabase local (pública) estava escrita em `scripts/lib/cloud-checks.mjs`. Agora o repositório guarda só o SHA-256 dela (`LOCAL_SECRET_KEY_SHA256`), e os commits locais foram refeitos sem a chave. Nunca escreva uma `sb_secret_` real por extenso, nem a do local. A cópia de antes está só no computador do fundador, na branch `backup/10b1-before-key-removal`: nunca enviar.
- **Próximo:** marcar a data da 10b-2. Para ela, ele cuida da seção 0 do roteiro (domínio, Resend, projetos Supabase, repositório privado, plano da Vercel, revisão jurídica, data).

### 0.4h Revisão geral antes do piloto (INTEGRADA em `develop` em 22/12/2026, PR #27)
- **Por quê:** `docs/PILOT.md` manda priorizar defeitos e uso antes de recursos novos, e ninguém tinha olhado o sistema inteiro do jeito que uma academia vai usar. Autorizada por "siga todo o trabalho! sem me pedir permissão para nada" (vale para trabalhar; push, PR, merge e deploy continuam esperando o "pode").
- **Branch:** tudo na `feature/sprint-10d-batch-enrollment`, com a Sprint 10d (sai do `develop` em `c6e9d0f`), e foi num PR só, o #27 (merge `223a87f`). Relatório `docs/sprints/PRE_PILOT_REVIEW.md` (o que foi achado, corrigido e medido), contratos em `docs/sprints/pre-pilot-review/`.
- **Números:** 119 pontos levantados por 16 revisores; 107 passaram por um verificador que tentou derrubar cada um (101 confirmados, 6 em parte, nenhum refutado) e 12 foram direto ao primeiro lote. Depois das correções: 4.994 testes unitários, 4.512 asserções no banco, 1.036 sabotagens e 283 mutações pegas, 263 testes de tela, contraste sem falha nos dois temas. Cada frente teve um revisor separado.
- **Migrations novas:** `20270101000100` (chave de serviço só alcança quatro funções), `000200` (assinatura da BeltFlow e piloto), `000300` (anular ligação com plano), `000400` (matrículas pela data), `000500` (chamada), `000600` (avisos), `000700` (mensalidades), `000800` (acesso e convites), `000900` (cadastro de pessoas), `000910` (privacidade), `000920` (graduação), `001200` (textos do histórico). pgTAP 48 a 59 e 62.
- **Decisões tomadas sem o fundador:** R1 a R19 e as técnicas, em `docs/DECISIONS.md` ("Revisão geral antes do piloto"). **Perguntas para ele:** P1 a P7, na mesma seção e em `docs/FOUNDER_CHECKLIST.md`.
- **Ferramentas que ficaram:** `scripts/db-clones.mjs` (cópias do banco em paralelo), `scripts/scan-secrets.mjs` (procura chaves em todos os commits; no CI), `scripts/security-advisor.mjs` com `docs/SECURITY_ADVISOR.md` (o que o Security Advisor do Supabase deve listar; no CI), `npm run test:e2e:safari` (motor do Safari), sabotagens por assunto em `scripts/sabotages/`.
- **Armadilhas novas:** função nova em `public` não nasce executável por `authenticated` (pede `grant` explícito); função nova que grava pede teste com gente de outra academia (`59_cross_academy_writers.sql` lê o catálogo e falha sem ela); depois de migration nova, regravar `docs/SECURITY_ADVISOR.md`; nunca `text-white` sobre `bg-brand` (no escuro o azul é claro; usar `text-primary-foreground`); mudou modelo de e-mail do Auth, parar e subir o Supabase local.

- **Só neste computador, nunca enviar:** a branch `wip/handoff` (roteiros, achados e relatos dos agentes) e as referências `refs/backup/*` (versões de antes de separar os commits). Apagar depois que o PR for mergeado.
- **E2E no motor do Safari:** `page.goto` volta ainda no "Carregando…", e o `click()` do Playwright rola a página antes de tocar em botão fixo. O teste espera a lista e toca por coordenada; não é defeito do app.

### 0.4i Sprint 10d — Turma, plano e faixa pela planilha (INTEGRADA em `develop` em 22/12/2026, PR #27)
- **Branch:** `feature/sprint-10d-batch-enrollment` (a mesma da revisão). Plano `docs/sprints/SPRINT_10D_PLAN.md`, contrato `docs/sprints/sprint-10d/CONTRACT_10D.md`, relatório `docs/sprints/SPRINT_10D.md`.
- **O que faz:** a planilha aceita Turma, Plano, Vencimento, "Na faixa desde" e "Último grau em"; a etapa "Turmas e planos" liga cada nome uma vez; reenviar completa só o que falta; a tela **Graduações → Conferir faixas** confirma até 50 alunos de uma vez, marcados um a um pelo mestre.
- **Banco:** `20270101001000_starting_belt_batch.sql` (tabela `student_declared_belt_dates`, `starting_belt_queue`, `confirm_starting_belts`) e `20270101001100_import_classes_plans.sql` (`import_students` com turma, plano e datas). pgTAP 60 e 61.
- **Decisões:** D-10d-1 a D-10d-9 (`docs/DECISIONS.md`), confirmadas em 22/12/2026.
- **Medido:** a planilha do teste (6 alunos) leva no máximo 12 toques fixos mais um por aluno; mil linhas em 2 a 3 s na mediana, com uma gravação isolada de 12 s sem causa achada. Repetir na nuvem (10b-2).
- **Pendências pequenas:** três avisos de estrutura do axe (relatório da revisão).

### 0.5 Pendências do fundador
**A lista completa, com custos e ordem, é `docs/FOUNDER_CHECKLIST.md`.**

1. **Domínio** e acesso ao DNS; depois, o **Resend** com o domínio verificado.
2. **Advogado (mandar até 28/12, volta até 07/01):** A mensagem pronta e os três anexos em Word estão em `docs/legal/lawyer/` (`MESSAGE.md`). **Os três anexos foram gerados em 25/12/2026,** com a mensagem nova do convite (Sprint 16), quem pede para ver os próprios dados e o item 11 da mensagem. Mudou o `DATA_INVENTORY.md`, o `PILOT_TERMS_DRAFT.md` ou um texto do portal? Gerar de novo (`docs/legal/lawyer/build.mjs`) antes de mandar. **O anexo 3 está atrasado desde 26/12:** a data da subida mudou no inventário. Origem: `docs/legal/DATA_INVENTORY.md`, textos do portal, ciência do cadastro, aviso do site e termo do piloto (`docs/legal/PILOT_TERMS_DRAFT.md`).
3. **Mestre:** data do primeiro dia, planilha, regras de graduação, números de hoje e qual celular ele e os professores usam (iPhone com iOS 16.4 ou mais novo).
4. **Subida em 08/01/2027**, com 3 a 4 horas livres e só com dados fictícios. Em 07/01: BitLocker ligado, Supabase Pro na organização beltflow, com o projeto `beltflow-prod`, e Vercel Pro. Em 11/01, com o termo assinado: GitHub Pro, teto de gasto e repositório privado, e só então a academia do mestre. As duas organizações do Supabase e o `beltflow-dev` já existem.
5. **Decisões:** as de 24 a 26/12/2026 esperam a confirmação dele, numa lista só, em linguagem simples: `docs/PENDING_DECISIONS.md` (N, M, F, G, K, L, V, Q, P, S, Y, W e PC1 a PC5 de `docs/DECISIONS.md`). **Decisão nova sem ele entra nessa lista no mesmo dia.** Os graus infantis mensais são com o mestre, e o novo aceite dos termos do portal, com o advogado.
6. **LGPD:** ligar o **BitLocker** no disco C: antes do primeiro dado real (passo 0.8 do `docs/CLOUD_RUNBOOK.md`). Prazo das cópias confirmado: 30 dias. Falta ele dizer se as maquetes de `docs/design/referencias-v2/` não mostram pessoas reais.
7. **Marca e Instagram:** foto de perfil, resposta do direct e as duas frases de LGPD (`brand/social/instagram/PERFIL.md`); exemplos dos próximos modelos de certificado; destino dos arquivos pesados do Beltinho.
8. **Fora da BeltFlow:** falta terminar uma instalação em outro projeto local dele; o Claude não roda, porque mexe em permissões.

### 0.6 Como trabalhar com agentes (método que funcionou em 19/12)
- Um **contrato** por sprint com nomes fixados e **tabela de donos de arquivos**; cada agente só faz `git add <seus arquivos>`.
- **Cada agente usa a própria cópia do banco** (desde 22/12/2026): `node scripts/db-clones.mjs template` faz o molde logo depois de um `npm run db:reset`; `test <nome> -m <migration> -t <teste>` copia o molde em cerca de 1 segundo, aplica e roda o pgTAP (`--all` roda todos); `sabotage` roda os grupos de sabotagem cinco de cada vez; `drop <nome>` apaga. Ninguém disputa o banco do app. **O `db:reset` recria o banco do contêiner: só com todas as cópias livres.**
- **Só o coordenador** mexe no banco do app (`db:reset`, `test:db`), nos arquivos que todos usam (`src/lib/errors.ts`, `src/lib/forms.ts`, `src/types/database.ts`, `roles.ts`, `db-mirror.test.ts`, `audit-map.test.ts`, `tests/e2e/`, `docs/`) e no Git. Os agentes devolvem os trechos prontos. Cada frente tem faixa própria de número de migration, de arquivo pgTAP e de sabotagem, e as sabotagens moram em `scripts/sabotages/<assunto>.mjs`.
- Para mais de uma cópia do código, usar **worktree** com `npm ci` próprio e `.env.local` copiado, e outra porta (ex.: 3100 com `PLAYWRIGHT_BASE_URL`).
- **Rodadas do Playwright ao mesmo tempo:** abra você o servidor (`npm run build` e `npx next start -p 3100`) e rode cada uma com `PLAYWRIGHT_BASE_URL=http://localhost:3100`. Sem a variável, a rodada abre e fecha o próprio servidor na 3000 e recusa a porta ocupada, inclusive por um `npm run dev`.
- O coordenador integra, roda `npm run check` e o E2E **duas vezes num servidor só** (`npx next build`, depois o servidor como processo próprio: PowerShell `Start-Process node -ArgumentList "node_modules/next/dist/bin/next","start","-p","3000" -WindowStyle Hidden`; via `cmd` ou tarefa de segundo plano do terminal ele cai no meio da suíte; depois `npx playwright test` duas vezes). Nunca deixar outro processo subir servidor na porta 3000 durante o E2E.
- Depois: revisões independentes (segurança, banco adversarial, UX com capturas) em paralelo e uma rodada de correções; relatório com os números.
- Para o fundador ver: `npx next dev -p 3000` (ou `next start`) e entrar como `demo.dono@beltflow.test` / `BeltFlow2026` (portal: `demo.aluno@` e `demo.responsavel@`).

### 0.7 Frase pronta para o chat novo
> "Leia o `CLAUDE.md` e o `docs/PROJECT_MEMORY.md` (seção 0) do projeto BeltFlow em `C:\Users\lucas\beltflow` e siga o trabalho. O código para o piloto está em `develop`; falta a 10b-2 (o dia da subida), que depende da minha lista (seção 0.5)."

## 1. O que é a BeltFlow
- SaaS **multi-tenant** de gestão para academias de **Jiu-Jitsu**, com posicionamento **OaaS** (vende resultado, não recurso).
- **Slogan:** "Menos burocracia. Mais Jiu-Jitsu."
- **Fundador e CEO:** é o usuário destas sessões. Decide estratégia, comercial, identidade visual e aprova toda implementação.
- **Piloto:** a academia do mestre do fundador. Metas: MVP em 30 dias, piloto em 60, lançamento em 90.
- **Planejamento original:** kit em `docs/` (PRD, BUSINESS, OUTCOMES, PILOT, ROADMAP, ARCHITECTURE, DATABASE, SECURITY, DESIGN_SYSTEM). Arquivos originais do fundador em `C:\Users\lucas\Downloads\BELTFLOW\`.

## 2. Como o fundador quer trabalhar (regras permanentes)
- **Papéis do Claude:** CTO, arquiteto, full-stack sênior, segurança, DevOps e banco.
- **Idioma:** explicações em português do Brasil; código, arquivos, tabelas e colunas em inglês.
- **Ciclo de sprint:**
  - Antes: plano e critérios de aceitação, depois parar para aprovação.
  - Depois: lint, typecheck, testes, build, revisão de segurança, documentação e relatório.
- **Sem pedir, desde 23/12/2026:** push, PR, Auto-fix e merge no `develop`, com os dois checks verdes e a busca de segredos sem achados.
- **Nunca sem autorização expressa:** merge no `main`, deploy, qualquer mudança na nuvem, apagar dados ou branches, mudar acessos ou proteções, gastar dinheiro e decisões de produto.
- **Proibido sempre:** segredos no chat ou no repositório, dados reais de alunos em IA, funcionalidade fictícia, botão inerte (nem botão fadado ao erro).
- **Contas e nuvem (18/12/2026):** a BeltFlow usa só contas e projetos próprios. **Nunca** usar projetos, times, contas, chaves ou conectores de outras empresas do fundador. A Vercel da BeltFlow existe (https://beltflow-wheat.vercel.app/), e a conta do Supabase também, com o projeto de teste `beltflow-dev`: juntas, são o ambiente de teste, só com dados fictícios e a conta do fundador (`docs/TEST_ENVIRONMENT.md`). Não há produção: o `beltflow-prod` nasce na semana da subida.
- **Arquivos (18/12/2026):** todos os arquivos do projeto ficam no repositório. Contratos, relatórios e capturas vão para `docs/`; nada importante fica só em pastas temporárias.
- **Graduação:** sempre aprovada por humano autorizado.
- **Commits:** pequenos, migrations versionadas (nunca editar migration já commitada; criar uma nova), `develop` para integração, feature branches.
- **Memória:** atualizar este arquivo a cada mudança (pedido de 18/12/2026).
- **Qualidade:** o fundador valoriza qualidade de nível profissional e quer ver evidência (testes, prints), não promessa.
- **Ritmo:**
  - O fundador às vezes pede "pause" e quer a memória completa antes de seguir.
  - Quando ele diz que vai sair ("continue sem parar"), trabalhe direto, sem perguntas: decida pelo caminho mais seguro, registre a decisão para ele confirmar e pare perto de ~950k de contexto, atualizando esta memória e commitando localmente.
- **Ultracode:** quando ligado, use Workflows com agentes (construção em paralelo com arquivos disjuntos, revisão adversarial, verificação). Veja as armadilhas na seção 10.

## 3. Ambiente local (máquina do fundador, Windows 11)
- **Repositório:** `C:\Users\lucas\beltflow`, remoto `https://github.com/beltflow-rj/beltflow` (transferido em 23/12/2026; o endereço antigo redireciona).
  - Está **público** por decisão do fundador (D11). Tornar privado antes do piloto com dados reais.
- **Ferramentas:** Node 24.15 com npm, Docker 29 (obrigatório para o Supabase local), GitHub CLI, Python 3.14 (geradores da marca).
  - Adobe Illustrator 2027 e Photoshop 2027 instalados, automatizáveis por COM e ExtendScript.
- **Contas do GitHub CLI:**
  - Ativa: `beltflow-rj` (dona do repositório). Os commits feitos aqui saem com o nome e o e-mail "noreply" dela, só nesta pasta e nas ligadas a ela. Os merges feitos pelo GitHub levam o e-mail da conta até o fundador ligar a opção de e-mail privado (seção 0.1).
  - A conta que era a dona até 23/12/2026 continua logada nesta máquina. **Não usar mais na BeltFlow.**
  - **Armadilha:** o app do Claude tem uma cópia própria da configuração do GitHub CLI. Uma conta que entra pelo terminal do Windows não aparece nele sozinha: o token está no cofre do Windows, mas falta o nome em `hosts.yml`.
  - Há outra conta logada nesta máquina, que só tem leitura no repositório. **É de outra empresa: não usar na BeltFlow.**
- **Supabase local** nas portas **55321 a 55329** (API 55321, banco 55322, Studio 55323, Mailpit 55324).
  - Outro projeto local do fundador usa as portas 54321 e 54322. **Não são nossas: não mexer nele.**
- **`.env.local`** existe, é ignorado pelo Git e contém só as chaves padrão do Supabase local.
- **Logins de teste**, só no seed local, todos com a senha `BeltFlow2026`:
  - `superadmin@beltflow.test`: Super Admin da plataforma.
  - Academia Demo (`/app/academia-demo`): `demo.dono@`, `demo.admin@`, `demo.professor@` e `demo.financeiro@beltflow.test`.
  - Portal da Academia Demo: `demo.aluno@` e `demo.responsavel@beltflow.test`. Aprova graduações: `demo.aprovador@beltflow.test`.
- **Retomar o ambiente:**
  1. `git switch develop` e `git pull`; criar a branch nova a partir dele
  2. `npm ci` (o `package.json` pede Node 24)
  3. `npm run db:start`. Mudou modelo de e-mail do Auth ou a pasta do projeto: parar e subir o Supabase de novo
  4. `npm run db:reset` só quando houver migration nova (aplica todas as migrations e o seed fictício)
  5. `npm run dev`, ou `npm run build` e `npm run start` (o E2E reutiliza a porta 3000)
- **Verificar:** `npm run check` (lint, typecheck, unit e build), `npm run test:db`, `npm run test:e2e` (sobe ou reaproveita o servidor na porta 3000) e `npm run test:e2e:safari` (os testes de celular no motor do Safari, `playwright.webkit.config.ts`).

## 4. Estado do Git e do GitHub
- **Hoje:** o mapa das branches está na seção 0.1. Nenhum PR fica aberto entre uma tarefa e outra.
- **PRs mergeados em `develop`:** #1 Sprint 01; #2 identidade v3; #3 memória; #4 Sprint 02; #5 Sprint 03; #6 Sprint 04; #7 defesa da chamada; #8 Sprint 05; #9 06a; #10 06b; #11 design v2; #12 07a; #13 07b; #14 08a; #15 08b; #17 09a; #19 10a; #21 10c; #23 10b-1; #25 imagens da marca; #27 revisão antes do piloto e 10d (`223a87f`); #29 mensagem da planilha que passa do limite de tempo (`8e0d7c9`). Os pares #16, #18, #20, #22, #24, #26 e #28 são só memória.
- **Commits de cada sprint:** no `git log` e nos relatórios de `docs/sprints/`.
- **CI** (`.github/workflows/ci.yml`): `app` (procura de segredos, lint, tipos, unitários, mutações do espelho, build e, nos PRs, a versão no ar com o banco novo) e `database` (migrations, pgTAP, lista do Security Advisor, sabotagens, lint do banco e o `database.ts` igual ao que as migrations geram).
- **Quando o repositório ficar privado (01/02/2027), o CI muda sozinho** (`scripts/ci-plan.mjs`, 25/12/2026, decisões Q1 a Q7): os testes no navegador só no PR para o `main` ou com a etiqueta `browser-tests`; os do banco só quando mudam `supabase/`, `scripts/` ou a versão do Supabase; documento passa sem testar, menos a busca de segredos; e o merge no `develop` não repete o que o PR provou contra o `develop` (o destino fica no nome da rodada, pelo `run-name`). Público, os testes são os mesmos; a novidade é a suíte do navegador rodar também no PR para o `main`. Passo novo no `ci.yml` leva o mesmo `if` dos outros, e documento que um teste passe a ler ganha uma linha em `AFFECTS` (`scripts/lib/ci-plan.mjs`): `tests/unit/ci-plan.test.ts` cobra os dois, mas não vê `.md` fora de `docs/` e `brand/`, caminho montado com variável nem uma dessas pastas lida inteira (decisão Q3). O Tailwind lê só `src/` (`globals.css`): documento não entra na montagem. **O modo privado nunca rodou no GitHub de verdade:** a conferência do dia e a conta dos minutos estão em `docs/GITHUB_TRANSFER.md`.
- **Antes de todo push:** `node scripts/scan-secrets.mjs`. O repositório é público.
- **Vercel:** https://beltflow-wheat.vercel.app/ é o projeto da BeltFlow (conta nova desde 24/12/2026; o antigo `beltflow-theta` saiu do ar) e publica o `main`, que ainda só tem o kit. O Claude não mexe na Vercel.
- **Pendências no GitHub** (com o fundador, na 10b-2): repositório privado (com o Pro e o teto de gasto antes; sem o Pro, a proteção das branches para de valer) e Dependabot alerts. Secret scanning não existe em repositório privado de conta pessoal: quem procura chaves é o CI.

## 5. Arquitetura
- **Stack:** Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 5 strict, Tailwind 4, shadcn/ui (radix-nova), Zod 4, React Hook Form 7.93, Supabase (`@supabase/ssr` 0.12, Postgres 17), `sharp` 0.35 (fotos), Vitest 5, Playwright 1.66.
- **Particularidades do Next 16:**
  - usa `src/proxy.ts` (não `middleware`);
  - `cacheComponents` desligado (ADR-0003);
  - docs da versão instalada em `node_modules/next/dist/docs/`;
  - os tipos das rotas (`PageProps<"/rota">`) são gerados por `next typegen`, que o `npm run typecheck` já roda antes do `tsc`;
  - corpo das Server Actions no padrão (1 MB).
- **Tenant na URL:** `/app/[academySlug]`. O `requireAcademy(slug)` resolve a academia e o papel (`membership.role`) no servidor; sem vínculo, a página dá 404 (ADR-0001). Página sem permissão para o papel também dá 404.
- **Escrita sensível** só por funções SQL `SECURITY DEFINER` com `search_path=''` (ADR-0002). O cliente nunca envia `academy_id`. **Argumentos de `.bind()` em Server Actions vão ao cliente e podem ser adulterados:** toda ação revalida slug, ids e caminhos.
- **Rotas:**
  - `/` landing; `/login`, `/signup`, `/forgot-password`, `/update-password`;
  - `/auth/confirm` e `/email-link` (link dos e-mails: o GET só abre a página do botão, o POST confirma);
  - `/app` (minhas academias), `/app/[slug]` (início, com o card "Alunos ativos"), `/app/[slug]/team`;
  - **Sprint 02:** `/app/[slug]/students`, `/students/new`, `/students/[id]` (ficha), `/students/[id]/edit`, `/guardians/[id]/edit?from=`, `/instructors`, `/settings`;
  - `/invite/[token]`, `/platform` (Super Admin), `/account`.
- **Código-chave:**
  - Server Actions em `src/features/*/actions.ts` (auth, team, platform, invitations, account, **students**, **academy**);
  - DAL em `src/lib/auth/session.ts`, `src/lib/data/academies.ts` e `src/lib/data/students.ts`:
    - `getStudent` busca os motivos de status por RPC, só para a equipe;
    - também ficam ali `countStudents`, `STUDENT_HISTORY_LIMIT` e `listStudents`, que trata página fora do intervalo;
  - permissões em `src/lib/permissions/roles.ts` (`can.*` e `allowedStatusTargets`, espelho do SQL);
  - validações Zod em `src/lib/validations/schemas.ts` (`safeNextPath` endurecido) e `students.ts`;
  - domínio em `src/lib/students/domain.ts`:
    - rótulos e faixas;
    - `ageOn`, `todayIn`, formatação;
    - `maskPhoneBR` e `phoneHref` (`tel:+55`);
    - `studentReturnPath`;
    - `detectImageType`;
  - `src/lib/students/photo.ts` (server-only): regravação com `sharp`;
  - erros do banco traduzidos em `src/lib/errors.ts`;
  - helper `sqlNullable()` em `src/lib/forms.ts` (o Supabase tipa todo argumento de RPC como obrigatório). `validationError` não repete mensagens.
- **Componentes da Sprint 02:**
  - `forms/phone-field.tsx` (máscara), `forms/textarea-field.tsx`, `forms/select-field.tsx` (`SelectField`, `CheckboxField` com 44 px);
  - `ui/native-select.tsx` (mesmo visual do Input), `ui/textarea.tsx`;
  - `app/nav-link.tsx` (seção atual com `aria-current`);
  - `students/belt-chip.tsx`, `students/status-badge.tsx`, `students/student-form.tsx` (React Hook Form + `isPending`);
  - componentes da ficha em `src/app/app/[academySlug]/students/[studentId]/`.
- **Cabeçalhos de segurança:** em `next.config.ts`, com CSP desde a Sprint 10a.
- **Depois da Sprint 02 entraram** turmas e chamada, graduação, financeiro, certificados, histórico, portais (`/portal`), site (`/a/<slug>`) e interessados, Ações e Resultados, campeonatos, assinatura da plataforma, importação e exportação. As regras de cada um estão em `docs/DATABASE.md` e nos relatórios de `docs/sprints/`; as rotas, em `src/app/`.

## 6. Banco de dados
> **Hoje:** as migrations estão em `supabase/migrations/` (a última é a de maior número), os testes do banco em `supabase/tests/database/` e as sabotagens em `scripts/sabotages/`. Os números de cada rodada estão nos relatórios de `docs/sprints/`. A referência completa é `docs/DATABASE.md`; o que segue descreve só as Sprints 01 a 03.
- **Regras que mais pegam:** nunca editar migration já em `develop`; função nova em `public` pede `grant` explícito e teste com gente de outra academia; função que trava vários alunos usa ordem de `id` e `FOR NO KEY UPDATE`; no financeiro, a trava consultiva `generate_invoices:<academia>` vem antes de qualquer linha; `import_students` mantém `enable_seqscan = off`.
- **Migrations das Sprints 01 a 03:**
  - `supabase/migrations/20261218000100_foundation.sql` (Sprint 01);
  - `20261219000100_students.sql` (modelo da Sprint 02);
  - `20261219000200_guardian_create_and_link.sql` (RPC atômica);
  - `20261219000300_security_hardening.sql` (revisão de segurança);
  - **`20261220000100_classes_attendance.sql` (Sprint 03).**
- **Tabelas da Sprint 01:** `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`.
- **Tabelas da Sprint 02:**
  - `academy_settings`: fuso BR, telefone, cidade, UF; criada automaticamente com a academia.
  - `academy_counters`: matrícula sequencial; sem acesso direto.
  - `students`: status `experimental`, `active`, `on_leave`, `inactive`, `cancelled`; matrícula única por academia; faixa e grau declarados; `photo_path`; ciência (`data_notice_*`); `archived_at`; `search_name` sem acento. CHECKs:
    - e-mail estrito;
    - versão da ciência curta;
    - grau só com faixa;
    - matrícula não antes do nascimento.
  - `student_status_events`: imutável. A coluna `reason` só sai pela RPC `student_status_reasons` (equipe).
  - `student_notes`: privadas; o financeiro não lê.
  - `guardians`: exige telefone ou e-mail. `student_guardians`: chaves compostas com `academy_id`.
  - `instructors`: com ou sem acesso; ligação só a membro owner, admin ou instructor da mesma academia.
- **RPCs da Sprint 02 (14):**
  - `create_student`, `update_student`, `change_student_status`, `set_student_archived`;
  - `set_student_photo`: devolve o caminho anterior; tirar a foto vale também na academia suspensa (`20270101001300`); exige caminho `academia/aluno/<uuid>.jpg` com o objeto existente; menor precisa de responsável legal;
  - `add_student_note`;
  - `create_guardian`, `update_guardian`, `link_guardian`, `unlink_guardian`, **`create_and_link_guardian`** (atômica);
  - `save_instructor`, `update_academy_settings`, **`student_status_reasons`**.
- **Regras no banco:**
  - Menor de 18 anos (no fuso da academia) só fica `active` com responsável legal, e não se desvincula o único responsável legal de um menor ativo.
  - Foto de menor só com responsável legal.
  - Data de nascimento não pode estar no futuro, nem antes de 1900.
  - O registro de ciência é obrigatório.
  - O professor não cancela nem reativa aluno cancelado.
  - Aluno arquivado não muda de status.
- **Tabelas da Sprint 03** (chaves compostas com `academy_id`, CHECKs todos com nome, escrita só por RPC):
  - `classes`: turma; arquivada = inativa (sem coluna `active`); nome único entre as não arquivadas; faixa etária só avisa (D-S3-6); capacidade só informativa (D-S3-8).
  - `class_schedules`: grade semanal na hora local da academia, `weekday` 0 = domingo; horário que sai da grade é desativado, nunca apagado.
  - `class_enrollments`: matrícula com histórico (`starts_on`, `ends_on` inclusivo); uma aberta por aluno e turma.
  - `class_sessions`: aula criada ao abrir a chamada (D-S3-5); única por turma e início **e** por horário da grade e data local; status `open`, `closed`, `cancelled` (motivo obrigatório).
  - `attendance`: um registro por aluno e aula (chave primária); `drop_in` (avulso) calculado pelo banco e só "presente". **O financeiro não lê esta tabela** (D-S3-10).
- **RPCs da Sprint 03 (10):** `save_class` (turma + grade numa transação), `set_class_archived`, `enroll_student`, `unenroll_student`, `open_session` (idempotente), `record_attendance` (lista JSON estrita; `null` apaga), `close_session` (lança falta de quem ficou sem marcação, menos trancados), `cancel_session` (só sem marcações), `set_session_instructor`, `student_attendance_summary` (contagens; o financeiro só pede os últimos 30 dias até hoje).
- **Janela do professor (D-S3-4; T6):** até 72 h depois do fim da aula (`private.session_window_open`, espelhada em `canEditSession`). Dono e admin sem janela.
- **Storage:** bucket **privado** `student-photos` (2 MB no bucket; o app aceita 900 KB e grava sempre JPEG de até 800 px, sem metadados).
  - Sem policy de UPDATE (não há sobrescrita).
  - INSERT só no padrão de aluno existente.
  - DELETE nunca da foto atual.
  - Leitura só por dono, admin e professor.
- **Testes até a Sprint 03:** 518 asserções pgTAP em `supabase/tests/database/00–15`:
  - 56 da Sprint 01;
  - 134 da Sprint 02: `06` isolamento, `07` papéis, `08` regras, `09` fotos, `10` responsável atômico, `11` endurecimento;
  - **328 da Sprint 03:** `12` isolamento, `13` papéis, `14` regras da chamada, `15` restrições e auditoria.
  - Sabotagens detectadas em todas as camadas (na Sprint 03: 10 sabotagens × 4 arquivos, todas pegas).
- **Seed** (`supabase/seed.sql`, 100% fictício, telefones com **DDD 20**): Super Admin, mais a Academia Demo com 4 usuários de equipe, 30 alunos (21 ativos, 10 menores com responsável) e 3 professores. **Desde a Sprint 03:** turmas "Adulto — Fundamentos" (seg, qua e sex 19:00), "Kids — 6 a 11 anos" (ter e qui 17:30) e "Treino livre" (todo dia 07:00, então sempre há aula hoje); matrículas pela idade; aulas fechadas dos últimos 10 dias, uma cancelada e uma presença avulsa.
- **Detalhes:** `docs/DATABASE.md` (com a seção da Sprint 03) e `docs/SECURITY.md`.

## 7. Identidade visual v3 (oficial)
- **Direção aprovada:** rota **"Fluxo"** com o tema **"Tatame azul"**. A v2 e o pacote original recebido foram descartados.
- **Logotipo:** "beltflow" sempre em minúsculas, em **lettering próprio**, sem fonte. O "fl" é um traço contínuo e é também o **símbolo**.
- **Cores:**
  - azul tatame `#1B3A6B` e azul claro `#8FB3EE` (modo escuro);
  - tinta `#0E1726`, noite `#0B1424`, névoa `#F4F6F9`, cinza de texto `#4A5568`.
- **Graduação:** as faixas são um sistema funcional, sempre com contorno. O componente é `BeltChip`.
- **Tipografia:** **Manrope**, família única. **Grafismo:** "linha de fluxo".
- **Onde está:** `brand/BRAND.md`; manual em `brand/exports/beltflow-manual-de-marca-v3.pdf`; SVGs em `brand/logo/`; `.ai` e PDF em `brand/exports/ai/` e `brand/exports/pdf/`; estratégia em `brand/strategy/`.
- **Regenerar:** `python brand/scripts/build_v3.py`. Para o Illustrator, `brand/scripts/illustrator_export.jsx` via COM.
- **Skill do projeto `beltflow-brand`** (`.claude/skills/beltflow-brand/`). **Use antes de qualquer tela ou texto.**
  - Sem rótulos em caixa-alta espaçada, sem ponto médio como separador, sem palavra do título pintada de outra cor.
  - Status sempre com ícone e texto.
  - Nunca redesenhe o logo: use `src/components/brand/logo.tsx`.
- **Referências de terceiros:** `brand/references/` é **ignorado pelo Git** (local apenas).

## 8. Decisões (resumo, detalhes em `docs/DECISIONS.md`)
> Tudo o que esta seção chama de "a confirmar" foi confirmado em 21/12/2026. O que espera resposta hoje está na seção 0.5.
- **Do planejamento:** D1 repositório `beltflow`; D3 npm; D4 e-mail e senha; D5 academia criada pelo Super Admin; D6 uma membership por academia; D7 Supabase local; D8 planos pagos antes do piloto; D9 convites; D10 entrevista com o mestre (pendente); D11 repositório público por enquanto.
- **ADRs:**
  - 0001: tenant na URL.
  - 0002: escrita só por RPC.
  - 0003: `cacheComponents` desligado.
  - 0004: TypeScript 5.
  - 0005: convite por link copiável.
  - 0006: contraste, superado pela 0008.
  - 0007: portas 5532x.
  - 0008: identidade v3.
  - **0009:** foto reduzida no navegador e regravada no servidor.
- **Sprint 02:**
  - D-S2-1 a D-S2-9, aprovadas "como proposto";
  - ajuste do financeiro, que lê todas as colunas de `students`. Tudo registrado no `DECISIONS.md`.
- **Decisões a confirmar** (tomadas com o fundador ausente; tabelas no `DECISIONS.md`):
  - formulário de responsável sem React Hook Form, com a máscara de telefone pedida;
  - foto de menor só com responsável legal;
  - motivo do status só para a equipe, com aviso para não registrar saúde;
  - "Responsável legal" desmarcado por padrão;
  - status sem pré-seleção;
  - desvincular travado para o único responsável legal de menor ativo;
  - e-mail e versão de ciência estritos;
  - professor ligado só a acesso de equipe;
  - limite de foto de 900 KB;
  - `create_guardian` continua aberto ao professor (o fundador decide se fecha);
  - riscos aceitos: oráculo de existência por UUID, cascata pelo Studio, dados pessoais em `audit_logs`, nome na URL da busca.
- **Sprint 03:** D-S3-1 a D-S3-10 aprovadas "como proposto" em 18/12/2026 (tabela no `DECISIONS.md`).
- **Decisões da Sprint 03 a confirmar** (tabelas no `DECISIONS.md`):
  - **o financeiro vê só o percentual de frequência, também no banco** (a RPC devolve as contagens nulas para ele), e só dos últimos 30 dias até hoje (com período livre, ele remontava a chamada dia a dia);
  - **"Afastados"** na chamada, como no resto do app (UX-11); **abrir a chamada antes de a aula começar só avisa**, não bloqueia (UX-25);
  - decisões de implementação das telas (fila de envio, falhas visíveis, aviso ao sair, "Ver ou corrigir", card do início, formulário da turma etc.);
  - frequência arredondada para o inteiro mais próximo (199 presenças e 1 falta = 100%);
  - sem coluna `active` na turma (arquivada = inativa); grade salva junto com a turma;
  - faltas gravadas no fechamento da chamada (trancado não leva falta); avulso calculado pelo banco e só "presente";
  - cancelar aula só sem marcações; desmatricular mantém o aluno na chamada de hoje;
  - correção de marcação vale para quem saiu depois da aula; aula só de 2000-01-01 até hoje; 24:00 recusado; trocar o fuso não duplica aula;
  - da revisão final: gravação sem resposta deixa a linha em dúvida; tempo-limite de 20 s; "Sair" por POST nativo e memória da chamada por usuário; **"Cancelar aula" continua oferecido com marcação não salva na tela** (alternativa: esconder e criar "Descartar"); "Marcar restantes"; link de matrícula só na aula de hoje; botões de 40 px da Sprint 02 ficam (sugestão: 44 px numa próxima sprint);
  - **pergunta ao fundador:** a matrícula pode ter data retroativa? Hoje começa sempre no dia;
  - da segunda revisão: a fila da chamada espera a gravação presa (consequência: com a conexão presa por minutos, as marcações seguintes ficam "Salvando…" até ela terminar ou a página recarregar); defesa no banco contra a inversão fica para depois; **escopo do "Sair": decidido pelo fundador às 19:55, só neste aparelho** (aplicar no código depois da terceira revisão: `signOut({ scope: "local" })` em `src/app/auth/sign-out/route.ts` e ajustar `tests/unit/auth-session-cookies.test.ts`); **token válido até 1 h depois do "Sair"** (aceito por ora, com cookies HttpOnly) espera o fundador.

## 9. O que já existe para o usuário final
- **Contas e equipe:** cadastro com confirmação por e-mail, senha nova, convite da equipe e papéis (dono, administrador, professor, financeiro). A plataforma cria a academia e o convite do dono.
- **Alunos:** cadastro, foto, responsáveis, situação, observações, aviso de aluno repetido, importação por planilha (com turma, plano e faixa), que dá para desfazer em até 7 dias, e exportação dos dados.
- **Turmas e frequência:** grade, matrícula, chamada pelo celular que aguenta conexão ruim, reabrir aula, desfazer marcações e a lista das aulas em que ninguém abriu a chamada. A frequência só conta chamada fechada.
- **Graduações:** critérios da academia sobre a regra da IBJJF, quem está pronto, aprovação só por mestre autorizado, "Conferir faixas" em lista e certificados em PDF.
- **Financeiro:** planos, mensalidades com conferência antes de gerar (total, afastados que serão cobrados e ativos sem plano), pagamentos, estorno, anulação de plano errado e painel. Sem cobrança pelo app.
- **Ações e Resultados:** avisos (sem treinar, mensalidade vencida, interessado parado, pronto para graduar), a lista de quem ainda não veio e indicadores com a lista que prova cada número.
- **Campeonatos:** catálogo, inscrições e resultados da academia.
- **Site e interessados:** página pública da academia com formulário e acompanhamento até virar aluno.
- **Portal** do aluno e do responsável: recados do Mural, faixa, frequência, mensalidades, certificados, campeonatos e horários.
- **Plataforma BeltFlow:** academias, assinatura com cobrança manual, academia em piloto, suspensão só de leitura e a caixa "Fale com a BeltFlow".
- **Histórico de alterações** para o dono, e exclusão de dados a pedido (LGPD) por quem opera o banco.
- **Ainda não existe:** pagamento online (09b), aplicativo de loja, mensagem automática por WhatsApp ou e-mail aos alunos e IA no produto. Apagar uma academia inteira existe, só para quem opera o banco (`docs/OPERATIONS.md`, seção 10).

> As seções 10A e 10 são **histórico** das Sprints 02 e 03. Continuam úteis pelas listas de armadilhas.

## 10A. Histórico da Sprint 03 (concluída; PR #5)
**Plano aprovado:** `docs/sprints/SPRINT_03_PLAN.md` ("como proposto", 18/12/2026). **Branch:** `feature/sprint-03-classes` (local), criada a partir de `chore/project-memory-sync`.

### Feito (commitado)
- **Banco:** migration `20261220000100_classes_attendance.sql` (seção 6), seed, tipos regenerados, `docs/DATABASE.md`.
- **TypeScript:** `src/lib/classes/domain.ts` (rótulos, dia da semana com 0 = domingo, `attendanceRate`, janela de 72 h, `ATTENDANCE_RATE_DAYS = 30`, datas e horas no fuso), `src/lib/validations/classes.ts` (Zod; `MIN_SESSION_DATE`), `can.manageClasses`, `manageEnrollments`, `takeAttendance`, `seeAttendanceDetails`, `seeAttendanceRate`, `canEditSession`, `canChooseAttendancePeriod`, e 17 mensagens de erro novas.
- **Testes:** 518 pgTAP; 853 unitários (inclui `db-mirror` ampliado para a Sprint 03).
- **Revisão adversarial do banco:** 1 achado médio (financeiro remontava a chamada pelo resumo) e 5 baixos ou informativos, todos corrigidos com teste que falhava antes.
- **App (commits `510b64a` a `1100853`):** acesso a dados, ações, telas, E2E e as correções das revisões (veja abaixo).
- **Frequência só no banco (`88c5ed6`):** `private.attendance_rate` calcula o percentual para todos os papéis; `student_attendance_summary` devolve a coluna `rate` e as contagens nulas para o financeiro. O `attendanceRate` saiu do TypeScript, e os casos dele viraram pgTAP (seção H de `14_attendance_rules.sql`, com a grade 0..40). O `db-mirror` confere que só o financeiro recebe as contagens nulas.
- **Scripts de verificação no repositório:** `scripts/db-mirror-mutations.mjs` (52 mutações numa cópia temporária, todas pegas) e `scripts/pgtap-sabotage.mjs` (12 sabotagens em transação desfeita, todas pegas, com impressão digital do schema antes e depois).

### Como a camada do app foi feita (Workflow `sprint03-app-layer`, concluído às 14:57)
- Contratos usados pelos agentes, **no repositório**: `docs/sprints/sprint-03/contract-db.md` (banco) e `docs/sprints/sprint-03/contract-app.md` (app; a seção 5 traz os fatos do banco que valem por cima do resto). Os agentes leem uma cópia de trabalho no scratchpad da sessão; no fim da sprint, a versão do repositório é sincronizada.
- Etapas: núcleo (`src/lib/data/classes.ts`, `src/features/classes/actions.ts`, `src/features/attendance/actions.ts`, selos de status em `src/components/classes/`) → telas em paralelo (chamada + início + menu; turmas; ficha do aluno) → E2E (desktop e celular) → revisão de segurança e de UX no navegador → correções.
- Telas previstas: `/app/[slug]/attendance` (Chamada do dia), `/attendance/[sessionId]` (chamada com toque que grava na hora), `/classes`, `/classes/new`, `/classes/[id]`, `/classes/[id]/edit`; seções "Frequência" e "Turmas" na ficha; card "Chamadas de hoje" no início; menu com "Chamada" e "Turmas".

### Correções da revisão de segurança e de UX (etapa "fix", 18/12 à tarde; commitadas de `71f90dd` a `1100853`)
- **Segurança:** toda ação de turma e chamada confere o id do cliente contra a academia da URL antes da RPC (`classExists`, `sessionExists`, `studentExists` em `src/lib/data/classes.ts`); caminhos e redirecionamentos usam `academy.slug`; `fetchAllRows` mudou para `src/lib/paging.ts` e pagina pelo total (`{ count: "exact" }`), mesmo com `max_rows` menor; a ficha do aluno não cai inteira se "Frequência" ou "Turmas" falharem (`src/lib/sections.ts`); `getAcademySettings` lança erro em vez de cair no fuso de São Paulo; `recordedAt` e `enrollmentId` não vão mais para o navegador.
- **Chamada (`roll-state.ts`, `roll-call.tsx`, `roll-row.tsx`):** um aluno que derruba o envio é isolado (reenvio em metades, até 64 requisições extras); a chamada não remonta mais ao fechar ou cancelar, se reconstrói com o retrato do banco (`rebase`); sair por link do app com marcação a caminho ou com falha pergunta antes (`window.confirm`); a página de destino atualiza só depois de a fila esvaziar; aviso único de falhas com "Tentar todas"; a linha diz qual marcação não foi salva; matrícula em toda linha; avulso com selo "Presente" (sem botão que não muda nada); aula cancelada sem contagens.
- **Celular:** cabeçalho da chamada enxuto. "Marcar todos presentes" e o primeiro aluno aparecem sem rolar em 375 × 812 e 390 × 664 (medido e coberto no E2E). Menu e cabeçalho com 44 px.
- **Outras telas:** "Ver ou corrigir" para aula fechada que ainda dá para corrigir; "N alunos na chamada" no card da Chamada; motivo do cancelamento inteiro (o selo quebra linha); dia vazio antes da grade com texto certo; "Chamadas em aberto" antes da lista do dia; card do início prioriza aula aberta e por vir; página de não encontrado dentro da academia; textos sem pronome de gênero ao remover da turma; "Escolha a turma." e foco no primeiro erro da aula extra.
- **Esperam o fundador:** UX-11 ("Em licença" × "Afastado": um nome só; recomendação: "Afastados") e UX-25 (abrir chamada antes de a aula começar: recomendação, aviso sem bloquear).
- **Verificado:** `npm run check` (1065 unitários + build), 518 pgTAP, `supabase db lint` sem erros, E2E 38 passaram e 4 pulados (os de celular no projeto desktop), depois de `db:reset`.

### Etapa final (Workflow `sprint03-final-pass`, das 15:10 às 17:48; commitada de `211e010` a `b704fd2`)
- **Implementação:** a memória da chamada na aba (`src/components/classes/roll-store.ts`): o estado de cada chamada e a fila de envio ficam fora da tela, por aula, e as gravações continuam depois de sair. Uma falha depois de sair (também pelo voltar do navegador) aparece no topo da academia (`unsaved-rolls-notice.tsx`, no layout), com o link de volta, e a linha volta com "Tentar de novo" (evento `restore`). Retrato e gravação são ordenados pelo relógio do servidor (`at`, `renderedAt`, `confirmedAt`). "Afastados (n)" (UX-11). "Esta aula começa às HH:MM." (`session-start-hint.tsx`) e, ao fechar antes do fim, "Esta aula ainda não terminou: vai até HH:MM." (UX-25).
- **Revisão em 4 lentes, 23 achados, todos confirmados e corrigidos com teste:**
  - chamada (R1 a R7): gravação sem resposta deixa a linha em dúvida (`unsureAfter`); tempo-limite de 20 s; formulários sem rede com `settleFormAction` e `error.tsx` da academia; falha de aluno que saiu da lista e aula cancelada; "Marcar restantes"; confirmações de saída (`isAcademyPath`, `leaveWarningCount`); foco;
  - segurança (SEC-S3-R1 a R4): "Sair" por POST nativo (`src/app/auth/sign-out/route.ts`) e memória por usuário; logout fora da fila de Server Actions; `dbErrorKey`; id da matrícula fora da ficha;
  - páginas (PAGES-01 a 05): link de matrícula só na aula de hoje; textos de arquivar; `time-range.tsx`; busca limpa depois de matricular; coluna do início;
  - testes (T1 a T7): E2E que rodam de novo sem `db:reset` (a turma "Kids E2E" é arquivada e as aulas extras são canceladas no fim), abertura simultânea real, instantes do servidor, filtro do aviso, seletores e histórico por turma.
- **Depois, no laço principal:** `SubmitButton` corrigido (as props de quem chama vêm antes; teste novo `submit-button.test.ts`, que falha com a ordem antiga), contorno `blocked` da chamada removido.
- **Verificação do corretor:** `npm run check` (1120 unitários), 520 pgTAP, `db lint`, 52 mutações, 12 sabotagens, `npm audit` 0, E2E 50 de 50 duas vezes seguidas.

### Segunda revisão (Workflow `sprint03-review-of-fixes`, 17:58 a 19:45; commitada de `c2929ff` a `39779a8`)
- 3 lentes sobre o código novo da etapa final: 24 achados confirmados (chamada 4, segurança 5, UX e testes 15), 22 corrigidos com prova por mutação (23 unitárias e 11 E2E) e 2 para decisão (SEC2-04 e SEC2-05).
- **Chamada:** `RollRow.hung` e eventos `hang`/`late` em `roll-state.ts`: a fila espera a requisição presa e o resultado tardio vale (`LATE_WRITE_ERROR`); lápide `removedAt`; `RollFailure.unsure` ("Sem confirmação" × "Não salvo"); grupo "Afastados" abre com falha; `leave-guard.ts` e `unsaved-rolls-guard.tsx` (beforeunload no layout raiz); `useFormError` em `form-parts.tsx`; `settleFormAction` em abrir chamada e aula extra.
- **Autenticação:** `isServerAction` no proxy; `cookie-options.ts` (HttpOnly); "Sair" com reserva local e cookies `sb-*` apagados; `recordAttendance(slug, sessionId, entries, userId)` e `closeSession` (fora das Server Actions), com `session_changed` e `not_authenticated`.

### Terceira revisão (Workflow `sprint03-review-round3`, 19:50 a 22:35; commitada de `dd9cd17` a `1c94885`)
- 3 lentes só sobre as correções da segunda: modelo da chamada (cerca de 4,1 milhões de passos, sem violação das três garantias centrais), autenticação e cookies, UX da gravação presa e E2E. 30 achados confirmados, 20 corrigidos.
- **Chamada:** `failureMayBeSaved` (falha sem resposta nunca some só na tela), `HUNG_ERROR` e "Na fila", fechar/trocar professor/incluir avulso esperam a gravação presa, recusa tardia volta a linha para "a caminho", `roll-summary.tsx`; teste de modelo com o mundo falso em `tests/unit/support/roll-world.ts`.
- **Autenticação:** escopo local no "Sair" (3 s no máximo; cookies expirados com data no passado, porque o `Max-Age=0` se perdia na junção do Next), Secure em HTTPS (`SITE_IS_HTTPS`), o proxy não renova a sessão em `/auth/sign-out`, `updatePasswordAction` exige sessão, `sign-out-form.tsx` avisa sem rede.
- **App inteiro:** `settledAction` em todos os formulários (o React 19 reenvia o envio feito antes de carregar: conferido no `react-dom` instalado) e `page-error.tsx` nas duas páginas de erro.
- **Pendentes:** defesa no banco (ROLL3-02, 03, 06, INFO-01 e o resto do UX3-01), prazo do token (SEC2-04), opção experimental de PKCE (SEC3-AUTH-07), e um caso raro novo com outro aparelho (1 em 10 mil sequências), registrado.

### Armadilhas novas (não repetir)
- **Server Action pendente e navegação:** o Next descarta o estado de roteador de uma Server Action pendente quando há navegação, mas a promessa dela ainda resolve, e as ações seguintes saem com a URL da página nova. No Playwright, `page.route` na URL da chamada só pega os POSTs feitos nela.
- **Memória da chamada (`roll-store.ts`) só no navegador:** no servidor ela nunca pode guardar nada (seria compartilhada entre requisições); `createRollStore({ browserOnly: true })` lança erro se alguém escrever nela fora do navegador.
- **`next dev` grava em `.next/dev`**, separado da build de produção que o E2E reaproveita.
- **`String.replace` do JavaScript com texto troca `$$` por `$`:** ao editar SQL com `$$` por script, passe uma função (`s.replace(a, () => b)`).
- **Python no Windows grava CRLF:** `Path.write_text` troca `\n` por `\r\n`. Use `write_bytes` (ou o Prettier depois); senão o `prettier --check` falha em dezenas de arquivos.
- **`getByText` do Playwright compara trecho, sem diferenciar maiúsculas:** um aviso novo com o mesmo texto de um selo ("Aula cancelada: motivo" × "Cancelada: motivo") quebra o modo estrito. Use `{ exact: true }`.
- **`db-mirror`, a partir da Sprint 03:** todo CHECK precisa de nome explícito; toda chamada a `require_role` precisa de lista literal `array['...']`; os enums de `src/types/database.ts` precisam bater com o SQL (regenere os tipos depois de cada migration).
- **JSON das RPCs é estrito:** `save_class` aceita só `weekday`, `starts_at` ("HH:MM") e `duration_minutes`; `record_attendance` aceita só `student_id` e `status`. O Zod devolve camelCase: converta campo a campo. Nunca envie `drop_in`.
- **PostgREST:** `classes?select=students(...)` não funciona (as FKs compostas incluem `academy_id`); use `class_enrollments(students(...))`.
- **Aula da grade** se identifica por horário + data local, não pelo instante (`starts_at`): é isso que sobrevive a uma troca de fuso.
- **Financeiro e resumo de frequência:** só a janela `lastNDaysRange(todayIn(tz), 30)`; outra janela dá `forbidden`. As contagens vêm nulas para ele (os tipos gerados dizem `number`: trate o nulo).
- **Professor fora da janela de 72 h:** `open_session` recusa mesmo se a aula já existe; a tela não deve oferecer "Abrir chamada".
- **Falha sem resposta não quer dizer que nada foi gravado:** só a recusa do banco, com a chave do erro, garante isso. A fila da chamada trata as duas de jeitos diferentes (linha em dúvida).
- **`useActionState` relança a ação que rejeitou** para o error boundary mais próximo. Formulário que pode ficar sem rede usa `settleFormAction`; a academia tem o próprio `error.tsx` (no Next 16 a prop é `retry`, não `reset`).
- **Navegar libera a fila de Server Actions do Next, mas não a fila da chamada** (que mora na memória da aba). E uma Server Action travada segura a próxima da mesma visita: o "Sair" é um Route Handler por isso.
- **Safari do iOS não mostra a confirmação do `beforeunload`**, e o celular descarta abas em segundo plano sem aviso.
- **Fuso do servidor nos testes:** o Git Bash não repassa ao Node um `TZ` com barra (`TZ=Asia/Tokyo` chega vazio). Use o PowerShell: `$env:TZ='Asia/Tokyo'; npx next start -p <porta>`. O tzdata do Postgres e o do Node podem divergir (Havana, 2026).
- **O navegador não cancela uma Server Action:** desistir de esperar (tempo-limite) não impede a gravação; por isso a fila da chamada espera a requisição presa.
- **Proxy e Server Actions:** um redirecionamento do proxy num POST de Server Action quebra a resposta (o cliente vê "sem conexão"); a ação precisa exigir a própria sessão.
- **`signOut()` do Supabase no escopo global** só apaga a sessão local depois que o /logout dá certo; com erro, use o escopo local de reserva.
- **Next junta os cookies da resposta de um Route Handler com os do `cookies()`** relendo o Set-Cookie, e um `Max-Age=0` se perde nessa releitura: para apagar um cookie na resposta, use `expires: new Date(0)`.
- **React 19 reenvia o envio de formulário feito antes de a página carregar** quando a ação é uma função do navegador (script de "form replaying" injetado pelo servidor), então embrulhar a Server Action não perde o envio em celular lento.
- **Chamar direto uma ação de formulário (`useActionState`) numa sonda:** os campos vão como `_1_<campo>` antes da parte raiz "0", com `$K1` no array JSON; com a raiz primeiro, o servidor lê um FormData vazio.

## 10. Histórico da Sprint 02 (concluída; PR #4)
**Plano aprovado:** `docs/sprints/SPRINT_02_PLAN.md`. **Relatório:** `docs/sprints/SPRINT_02.md`, com os 12 critérios de aceitação atendidos localmente. O CI do GitHub passou no PR #4, que foi mergeado em `develop` (`d197d48`).

### Como foi feito (para repetir o método)
- **Construção:** um Workflow com 5 agentes em paralelo, cada um dono de arquivos disjuntos (cadastro, edição e início; ficha; responsável e configurações; professores; testes unitários). Depois, um revisor adversarial por área e uma passada final de consistência.
- **Revisão de segurança:** 4 lentes com sondas reais no app e no banco locais e um verificador adversarial por lente.
- **Endurecimento:** um agente de banco, depois um de app, depois um verificador.
- **Integração no laço principal:** correções transversais, build, E2E, capturas e documentação.

### Pendente
1. Aprovação do fundador para as decisões da seção 8. Push, PR e merge já foram autorizados e feitos (PR #4).
2. Teste em aparelho real: foto de retrato no Android e no iOS; uso geral pelo celular.
3. Débito pequeno:
   - componentes comuns `PageHeader`, `BackLink` e `Callout`;
   - "ver mais" para mais de 50 eventos ou observações;
   - a asserção 30 do pgTAP 11 depende do schema interno do Storage local.

### Armadilhas já descobertas (não repetir)
- **Funções criadas depois do `revoke execute on all functions`:** numa migration, toda função nova precisa de `revoke execute ... from public, anon` explícito.
- **E-mails do seed:** não podem repetir os dos testes pgTAP (os testes usam `dono@` e similares; o seed usa `demo.*@`). **Telefones fictícios usam DDD 20.**
- **Rotas novas:** rode `next typegen` antes do `tsc` (o `typecheck` já faz).
- **React Hook Form + Server Action:**
  - o `<form>` tem `action={formAction}`;
  - no `onSubmit`, chame `form.handleSubmit(() => startTransition(() => formAction(new FormData(formRef.current))))`;
  - use `isPending` do `useActionState`: o `useFormStatus` não fica pendente depois da validação assíncrona;
  - use `useWatch` e `getValues`, nunca `watch()` (React Compiler).
- **React 19 reseta o formulário depois de cada `<form action>`:**
  - devolva `values` no erro e use `defaultValue={state.values?.x ?? padrão}`;
  - `<select>` só aplica `defaultValue` na montagem, então use `key` derivada do valor.
- **`<select>` nativo** (`NativeSelect`): abre o seletor do celular e funciona com FormData.
- **Fuso da academia:** em `academy_settings.timezone`. Idade e "hoje" usam esse fuso (`todayIn`).
- **Server Actions:** os argumentos de `.bind()` são adulteráveis; revalide tudo. Para foto, o corpo é de 1 MB; o navegador reduz a foto e o servidor regrava com `sharp`.
- **Sabotagem pgTAP em uma transação descartável:** `begin; create extension if not exists pgtap with schema extensions; set local search_path = public, extensions;`, depois os helpers do `00_helpers.sql` sem `begin`/`commit`, depois a sabotagem e o corpo do teste, e por fim `rollback;`. Rode via `docker exec -i supabase_db_beltflow psql -U postgres`.
- **Agentes e servidor:** agentes que rodam build ou `db:reset` derrubam o `next start` da porta 3000 e as sessões. Depois de um Workflow, confira a porta e suba de novo. Na espera de Workflows, use `grep -c` sem `|| echo`.
- **Teste `db-mirror`:** ele reconstrói o estado final de todas as migrations em ordem. Uma migration nova com `ALTER POLICY/TYPE/FUNCTION` ou CHECK sem nome faz o teste falhar alto, de propósito. Ajuste o leitor do teste junto.

## 11. Pendências e riscos do projeto
**Com o fundador:** seção 0.5.

**Para conferir na nuvem (10b-2):**
- tempo da importação de 1.000 linhas: 2 a 3 s aqui, com uma gravação isolada de 12 s sem causa achada, contra o corte de 8 s;
- cabeçalho de IP do formulário do site, tamanho do ZIP de exportação e as rotinas agendadas;
- aparelhos de verdade: iPhone e Android só foram simulados.

**Pequenas, no código (nenhuma trava o piloto):**
- três avisos de estrutura do axe (`docs/sprints/PRE_PILOT_REVIEW.md`): vistos em 22/12 e deixados como estão. O foco fica preso na folha aberta, os menus são do Radix e o nome do item é lido inteiro;
- salvar um plano ou estender o teste no mesmo instante, em duas telas, ainda deixa passar um intervalo curto (visto em 22/12: raro demais para mexer no banco antes do piloto);
- desfazer a chamada com a resposta perdida, fechar e recarregar deixa a linha em dúvida até o próximo retrato (visto em 22/12: raro demais para mexer no banco antes do piloto).

**Riscos:**
- as revisões foram feitas por agentes; a revisão humana de segurança continua pendente;
- a revisão jurídica ainda não aconteceu, e os textos legais são provisórios;
- o repositório está público: tornar privado antes de qualquer dado real;

**Marca:** INPI, fotografia real com autorização de imagem, prova de bordado do patch, CMYK e Pantone na gráfica.

## 12. Histórico de atualizações desta memória
- **18/12/2026:** criação. A Sprint 01 e a identidade v3 estão mergeadas em `develop`. A regra de memória foi registrada no `CLAUDE.md`.
- **18/12/2026:** branch `docs/project-memory` publicada e PR #3 aberto. O CI do `develop` ficou verde depois do merge do #2.
- **18/12/2026:** PR #3 mergeado, depois de os 2 checks passarem. O registro ficou na branch local `chore/project-memory-sync`.
- **18/12/2026:** plano da Sprint 02 escrito e **aprovado como proposto**.
- **18/12/2026:** Sprint 02 implementada em parte e **pausada a pedido do fundador**.
- **18/12/2026 (madrugada):** Sprint 02 **concluída localmente**, com o fundador dormindo:
  - telas;
  - RPC atômica;
  - revisão de segurança em 4 lentes e endurecimento;
  - 451 unitários, 190 pgTAP e 18 E2E;
  - relatório com capturas;
  - decisões a confirmar.

  Tudo commitado localmente, sem push. Em seguida, plano da Sprint 03 proposto (`SPRINT_03_PLAN.md`) e roadmap atualizado.
- **18/12/2026:** o fundador autorizou o push e o PR.
  - A branch `feature/sprint-02-students` foi publicada, depois de conferir que não havia segredos nem `.env` no diff.
  - O **PR #4** foi aberto para `develop` e vinculado a esta sessão do app.
  - O CI do GitHub passou no PR: os jobs `app` e `database`, no commit `a936afd`.
  - Apareceu o check "Vercel" falhando. Um projeto na Vercel está ligado ao repositório, e a causa provável é a falta das variáveis públicas do Supabase nesse projeto.
  - Localmente, um build sem essas variáveis falha da mesma forma esperada. Os logs da Vercel não foram lidos, porque faltou acesso ao time.
  - O registro está nesta memória e no `docs/DEPLOYMENT.md`.
  - Merge não feito naquele momento: aguardava autorização expressa do fundador.
- **18/12/2026, 10:17 de Brasília:** o fundador autorizou o merge.
  - Os dois jobs do CI passaram no último commit do PR (`9e2d4e8`).
  - O **PR #4** foi mergeado em `develop` com commit de merge (`d197d48`), no padrão dos PRs anteriores, sem apagar a branch.
  - O CI do `develop` passou depois do merge, nos dois jobs.
  - O check da Vercel continuou falhando, provavelmente por falta das variáveis no projeto da Vercel.
  - O `develop` local foi atualizado.
  - Este registro ficou na branch local `chore/project-memory-sync`, que parte do `develop` com o merge, sem push.
- **18/12/2026, manhã:** o fundador aprovou o plano da Sprint 03 "como proposto" e pediu para continuar.
  - Branch local `feature/sprint-03-classes`, a partir de `chore/project-memory-sync`.
  - Um Workflow construiu a camada de banco: migration, seed, tipos, domínio TypeScript, pgTAP 12–15, `db-mirror`, revisão adversarial e correções.
  - Conferido e commitado em partes (`f2608b9` a `ed733a9`), com mais um CHECK de defesa (avulso só presente). Verificado: 518 pgTAP, 853 unitários, typecheck, lint, `db lint`, tipos idênticos ao banco.
- **18/12/2026, 12:15:** o fundador pediu de novo para continuar a Sprint 03. Workflow da camada do app em execução (seção 10A). Esta memória foi atualizada com o estado em andamento.
- **18/12/2026, 12:30:** aviso do fundador: o Supabase e a Vercel da BeltFlow ainda não foram criados, e nada de outras empresas dele pode ser usado. Regra registrada aqui (seções 0, 2, 3 e 11), no `CLAUDE.md`, no `docs/DEPLOYMENT.md` e no contrato dos agentes do Workflow. O trabalho segue 100% local.
- **18/12/2026, 12:50:** o fundador criou o projeto da Vercel (https://beltflow-theta.vercel.app/) e lembrou que **todos os arquivos têm de estar no repositório**. A URL foi conferida por fora (publica o `main`, só com o kit; o app ainda não está lá). Os contratos da Sprint 03 foram copiados para `docs/sprints/sprint-03/`. `DEPLOYMENT.md`, `CLAUDE.md` e esta memória foram atualizados.
- **18/12/2026, tarde:** etapa "fix" do Workflow da camada do app: os 8 achados da revisão de segurança e os 27 da revisão de UX foram conferidos e corrigidos (2 esperam o fundador; 1 não é do app), com testes que falhariam antes. Tudo verde e sem commit (seção 10A, "Correções da revisão").
- **18/12/2026, 15:20:** o app da Sprint 03 foi revisado e commitado em partes (`71f90dd` a `1100853`). O financeiro passou a receber só o percentual de frequência também no banco (`88c5ed6`), e os scripts de verificação entraram no repositório (52 mutações e 12 sabotagens pegas). Decididos sem o fundador, para confirmação: "Afastados" (UX-11) e aviso sem bloqueio para aula antes da hora (UX-25). Documentos quase prontos, sem commit. Etapa final (Workflow) em execução.
- **18/12/2026, 17:55:** a etapa final terminou (Workflow `sprint03-final-pass`): memória da chamada na aba com aviso no topo da academia, "Afastados", aviso de horário e 23 correções da revisão final em 4 lentes, todas confirmadas por verificadores e com teste. O `SubmitButton` foi corrigido no laço principal. Tudo revisado e commitado em 7 commits (`211e010` a `b704fd2`). Documentos atualizados, sem commit. Uma revisão independente das correções (Workflow `sprint03-review-of-fixes`) está em execução.
- **18/12/2026, 19:55:** a segunda revisão terminou (24 achados confirmados, 22 corrigidos, 2 para decisão) e foi commitada em 4 partes (`c2929ff` a `39779a8`). O fundador perguntou o prazo do projeto (resposta: MVP em código entre o fim de dezembro e a primeira semana de janeiro; lançamento em março de 2027, guiado pelo piloto) e pediu para adiantar: em paralelo, a terceira revisão da Sprint 03 e a proposta do plano da Sprint 04. Ele também pediu a lista do que falta na parte jurídica (um amigo, estudante de Direito, vai ajudar): a lista foi entregue na conversa, com a recomendação de revisão final por advogado com OAB.
- **18/12/2026, 22:50:** o fundador decidiu o "Sair" só neste aparelho e o Supabase na nuvem só depois de tudo redondo. Pediu para adiantar e para acompanhar o processo: proposta do plano da Sprint 04 pronta (`61bb69b`), página de acompanhamento criada (https://claude.ai/artifact/1vGeRtANjZaVVo3aGYhaWR) e uma cópia do app servida em http://localhost:3100 para ele ver. A terceira revisão terminou e foi commitada em 4 partes (`dd9cd17` a `1c94885`); ficou a decisão da defesa no banco. Corrigido um erro meu: ao registrar a segunda revisão, o título "Riscos e pendências de segurança" do `SECURITY.md` tinha sumido.
- **18/12/2026, 23:00:** verificação completa final no `1c94885`, capturas refeitas com o navegador em português e relatório da Sprint 03 preenchido; a Sprint 03 está concluída localmente e para na aprovação do fundador. O fundador mandou 10 referências de design (guardadas em `docs/design/referencias/`, fora do Git) e pediu o app nesse estilo com as cores da BeltFlow, usando as skills; próximo passo combinado: mostrar a proposta antes de mexer nas telas.
- **18/12/2026, 23:15:** pausa pedida pelo fundador para limpar o chat. Estado e próximos passos na seção 0, "Retomar daqui".
- **19/12/2026:** fundação do design v2 feita na `feature/design-v2` (tokens, barra lateral, Visão geral, componentes reaproveitáveis, E2E atualizados, capturas). Sem push.
- **20/12/2026 (tarde):** plano da Sprint 09 aprovado com todas as recomendações; **Sprint 09a concluída localmente** (assinaturas com cobrança manual, academia suspensa somente leitura), relatório `docs/sprints/SPRINT_09A.md`, esperando autorização para o PR. PR #16 (memória da Sprint 08) mergeado.
- **20/12/2026 (fim da tarde):** PR #17 (Sprint 09a) aberto, com Auto-fix, e mergeado em `develop` com a autorização do fundador (merge `cab190b`); PR #18 (memória) mergeado (`f83c506`).
- **20/12/2026 (noite):** "continue o trabalho": as 9 sprints do roteiro estão no `develop`; plano da **Sprint 10 — prontidão para o piloto** escrito em `docs/sprints/SPRINT_10_PLAN.md` (10a local agora, 10b nuvem antes do piloto), esperando aprovação. Nada implementado.
- **20 e 21/12/2026 (noite e madrugada):** plano da Sprint 10 aprovado com todas as recomendações; **Sprint 10a concluída localmente** (importar planilha, exportar dados, primeiros passos, Fale com a BeltFlow, CSP, limite de tentativas, backup testado), relatório `docs/sprints/SPRINT_10A.md`, esperando autorização para o PR.
- **21/12/2026 (manhã):** PR #19 (Sprint 10a) aberto, com Auto-fix, e mergeado (`3f64143`); PR #20 (memória) mergeado (`cc2e131`).
- **21/12/2026 (tarde):** lista única de decisões pendentes (`docs/PENDING_DECISIONS.md`); o fundador respondeu "Confirmo todas". As recomendações A1, A5, A6 e A7 viraram a **Sprint 10c**, aprovada com todas e **concluída localmente** na `feature/sprint-10c-pre-pilot` (relatório `docs/sprints/SPRINT_10C.md`), esperando autorização para o PR.
- **21/12/2026 (noite):** PR #21 (Sprint 10c) aberto, com Auto-fix, e mergeado em `develop` com a autorização do fundador (merge `6436067`; CI verde, só o check Vercel externo falha).
- **21/12/2026 (noite):** PR #22 (memória da 10c) mergeado (`0af9c76`). "Preparar a 10b": plano em `docs/sprints/SPRINT_10B_PLAN.md`, com 10b-1 (e-mails do Auth em português, SQL de produção com o `pg_cron`, `cloud-preflight`, `smoke-cloud`, backup da nuvem, `CLOUD_RUNBOOK.md` e o PR `develop` → `main` preparado) e 10b-2 (o dia da subida), mais as decisões D-10b-1 a D-10b-7; esperando aprovação. Branch `docs/sprint-10b-plan`, sem push.
- **21/12/2026 (noite):** plano da 10b aprovado com todas as recomendações; **10b-1 concluída localmente** (e-mails em português, SQL de produção, preflight, smoke, backup da nuvem, roteiro do dia), revisão de segurança corrigida, relatório `docs/sprints/SPRINT_10B.md`; esperando autorização para o PR.
- **21/12/2026 (noite):** "Pode abrir o PR": PR #23 (10b-1) aberto para `develop`, depois de tirar do histórico local a chave padrão do Supabase local; CI verde.
- **21/12/2026 (noite):** "Pode mergear o #23": PR #23 mergeado em `develop` (`b48a4c4`). O próximo passo do projeto é a 10b-2, com o fundador.
- **22/12/2026:** PR #24 (memória da 10b-1) mergeado (`fb10a78`). "Pode refazer": PNGs da marca, favicon e ícones do app refeitos dos SVGs, na `fix/brand-png-exports`; PR #25 mergeado em `develop` (`d73f34f`), CI verde nos dois jobs.
- **22/12/2026 (manhã):** PR #26 mergeado (`c6e9d0f`). Revisão antes do piloto e Sprint 10d em andamento; o limite de uso parou os agentes às 06:28. A pedido do fundador, a frente `alunos` foi fechada, tudo foi salvo em commits locais e a retomada ficou anotada, antes de limpar o chat.
- **22/12/2026 (tarde):** revisão antes do piloto e Sprint 10d concluídas no computador e juntadas na `feature/sprint-10d-batch-enrollment`. Todas as frentes com revisor separado; verificação completa verde. Nada enviado: espera o "pode" para um PR só.
- **22/12/2026 (tarde):** "Criar PR" e "Pode mergear o #27": PR #27 aberto para `develop`, com Auto-fix, e mergeado (`223a87f`). CI verde nos dois jobs; o do banco leva agora cerca de 31 minutos, por causa das 1.036 sabotagens uma a uma. O fundador ainda precisa confirmar R1 a R19 e D-10d-1 a D-10d-9 e responder P1 a P7.
- **22/12/2026 (tarde):** a importação cortada pelo limite de 8 s do banco agora diz que nada foi gravado e pede para dividir o arquivo em partes (`IMPORT_TIMEOUT`, `src/lib/data/student-import.ts`). Provado no banco local com o limite reduzido. Branch `fix/import-timeout-message`, integrada em `develop` pelo PR #29 (`8e0d7c9`). PR #28 (memória) mergeado (`593385d`).
- **22/12/2026 (tarde):** "vamos dar um pause": este arquivo foi revisto por inteiro (estado de hoje na seção 0, Git, ambiente, funcionalidades e pendências), porque várias seções ainda descreviam a semana da Sprint 03.
- **22/12/2026 (tarde):** "Pode mergear o #30": PR #30 (memória) mergeado (`4aa9091`). "Siga": pendências pequenas na `fix/small-pending-items`, só local. O CI passa a rodar as sabotagens em paralelo, uma cópia do banco por grupo (as 1.036 pegas em 10m22s num banco isolado, só com o que o CI sobe e com 4 núcleos; uma atrás da outra, no GitHub, levavam 21m40s). O ganho no GitHub só dá para medir no primeiro PR. "Conferir faixas" vazia agora diz que inativo e cancelado aparecem quando voltarem.
- **22/12/2026 (tarde):** "Pode mergear o #31": PR #31 (sabotagens do CI em paralelo e "Conferir faixas" vazia) mergeado (`3e0b17f`), CI verde. O job do banco caiu de 23m30s para 8m43s no GitHub, com os 29 grupos e as 1.036 sabotagens conferidos no registro.
- **22/12/2026 (fim da tarde):** "Segue o trabalho": ensaio no computador das partes da 10b-2 que não dependem da nuvem, tudo verde (tabela em `docs/sprints/SPRINT_10B.md`). Dois consertos: o total no fim do `restore-local.mjs` e o texto do `PR_MAIN.md`. Não sobrou pendência de código que valha mexer antes do piloto.
- **22/12/2026 (fim da tarde):** "Pode mergear o #32": PR #32 (ensaio do dia da subida) mergeado (`fef5903`), CI verde.
- **22/12/2026 (fim da tarde):** "Pode escrever": pacote do advogado em `docs/legal/lawyer/`: mensagem (WhatsApp e e-mail) e três anexos em Word, gerados por `build.mjs` a partir dos documentos e dos textos do app. O inventário ganhou a tabela `student_declared_belt_dates` da 10d, que faltava, e as contagens foram conferidas no banco. Mudou um texto legal ou o inventário: rode o `build.mjs` de novo antes de mandar. Quem envia é o fundador.
- **22/12/2026 (fim da tarde):** "Pode mergear o #33": PR #33 (pacote do advogado e inventário atualizado) mergeado (`eaa3f43`), CI verde.
- **22 e 23/12/2026:** "Siga o trabalho": o fundador confirmou R1 a R19 e D-10d-1 a D-10d-9, confirmou a frase da legenda e decidiu P3 e P7, feitas na `feature/photo-removal-and-approver-name` (migration `20270101001300`):
  - com a academia suspensa, a equipe **tira** a foto do aluno; enviar e trocar continuam recusados;
  - o certificado sai com o **nome atual da ficha** de quem aprovou, também os já emitidos (`certificate_approver_names`, `private.current_approver_name`); retrato, histórico, faixa e grau não mudam;
  - só o dono troca o nome ou o acesso da ficha de quem **já aprovou**; a ficha de quem saiu da equipe mantém a ligação com o acesso antigo;
  - um revisor separado achou que, para quem saiu, o nome não se corrigia e salvar a ficha desfazia a ligação: corrigido no banco e na tela, com teste.
  - verificação: 4.558 asserções pgTAP, as 1.052 sabotagens e as 284 mutações pegas, unitários, tipos, lint e build verdes, e as jornadas de certificado, portal, graduação, aluno e suspensão no navegador.
- **Armadilha dos testes:** o seed tem um aluno de "17 anos e 364 dias". No dia seguinte ao `npm run db:reset` ele faz 18 e a jornada P3 do portal falha: não é defeito, é só refazer o seed.
- **O servidor de teste caiu mais uma vez** (23/12, conexão recusada no meio de uma jornada, sem erro no registro); a repetição passou. Causa achada e corrigida no mesmo dia (última linha desta seção).
- **23/12/2026 (madrugada):** "Pode mergear o #34": PR #34 (foto na academia suspensa e nome atual no certificado) mergeado (`3bc26cb`), CI verde.
- **23/12/2026 (madrugada):** "Siga o trabalho": as novidades do PR #34 ganharam jornada no navegador (`tests/e2e/photo-and-signature.spec.ts`), e as duas passam. **Quedas do servidor de teste explicadas:** o Playwright reaproveitava o servidor da 3000, e a rodada que o abriu o fechava ao terminar, com a outra no meio. Reproduzido (27 falhas de conexão recusada) e corrigido no `playwright.config.ts`. O app não tinha defeito. As quedas de 22 e 23/12 têm o mesmo sintoma, mas não dá para provar uma a uma.
- **23/12/2026 (madrugada):** PR #35 (testes no navegador e queda do servidor) mergeado (`adf9610`). O fundador foi dormir com "aprove tudo, faça tudo, trabalhe até eu acordar". Na `feature/erase-academy`:
  - **apagar uma academia inteira** (`private.erase_academy`, migration `20270101001400`, roteiro `supabase/production/04_erase_academy.sql`, `docs/OPERATIONS.md`, seção 10): só quem opera o banco, só com o contrato encerrado, com prévia e o endereço digitado. Decisões E1 a E6 em `docs/DECISIONS.md`, confirmadas por ele em 23/12/2026;
  - um revisor separado não conseguiu atingir outra academia, e achou sobras já corrigidas: conta criada por convite nunca aceito, registro de acessos do Supabase, convite aberto em outra academia, índice que faltava e site recriado depois do fim do contrato;
  - **guias impressos** para mestre, professor e financeiro, e a folha da conversa com o mestre (`docs/guides/`, `node docs/guides/render.mjs`);
  - o pacote do advogado foi regerado: a mensagem não diz mais que falta a ferramenta.
- **Armadilha:** depois das jornadas de navegador, o banco local fica com dados, e cinco arquivos pgTAP que supõem o seed limpo falham (26, 27, 42, 43 e 44). Não é defeito: `npm run db:reset`, ou um banco isolado.
- **23/12/2026 (madrugada):** PR #36 (apagar uma academia e guias impressos) mergeado (`2639529`), CI verde: 4.599 testes pgTAP e os 31 grupos de sabotagens num banco do zero. Guia de uma página para alunos e responsáveis em `docs/guides/guia-portal.pdf`. Jornadas completas com esse código: Chromium 265 passaram, 15 pulados, 0 falhas; Safari 86 passaram, 14 pulados, 0 falhas.
- **23/12/2026:** PR #37 (guia do portal, vigia do servidor de teste `scripts/watch-server.mjs`, prazo do link de e-mail no roteiro da subida) mergeado (`c3ff9c5`), CI verde. O fundador confirmou E1 a E6 ("Confirmo todas"). A página de acompanhamento dele, parada desde o PR #27, foi atualizada; testes unitários repetidos: 5.004 passaram, 2 pulados.
- **23/12/2026:** PR #38 mergeado (`a5ca33f`), CI verde. O fundador respondeu P1, P2, P4, P5 e P6, confirmou 30 dias para as cópias e vai ligar o BitLocker ("Decisões do fundador de 23/12/2026"). Os anexos do advogado foram regerados.
- **23/12/2026:** o fundador aprovou o **cadastro inicial feito pela BeltFlow** no piloto, sem código novo: `docs/ASSISTED_SETUP.md` (quem faz o quê, passo a passo, mensagem para o mestre). O termo, o inventário e a mensagem do advogado mudaram, e os anexos 1 e 3 foram regerados. A pasta é o Google Drive da BeltFlow, com 7 dias para apagar (respondido no mesmo dia). Um revisor separado releu o pacote do advogado e achou oito contradições entre mensagem, termo e roteiro, todas corrigidas.
- **23/12/2026:** PR #39 (respostas do fundador, merge `cb63167`) e PR #40 (cadastro feito pela BeltFlow, merge `46425e6`) mergeados, CI verde.
- **23/12/2026:** o roteiro do cadastro feito pela BeltFlow foi ensaiado inteiro pelas telas, com 4 alunos fictícios: convite, cadastros, fotos, página, planilha dos dois lados, desconto, faixas, mensalidades e remoção do acesso. Nenhum defeito no app; o roteiro ganhou dois detalhes (ligar as turmas na página e escolher o plano de quem tem desconto). Virou o teste `tests/e2e/assisted-setup.spec.ts`, que passou 4 vezes seguidas no Chromium. Unitários: 5.004 passaram, 2 pulados. PR #41 mergeado (`b22214c`), CI verde.
- **Armadilha (23/12/2026):** das 21h à meia-noite de Brasília, `current_date` no banco (UTC) já é o dia seguinte. O pgTAP 64 usava isso como "hoje" e falhou no CI do PR #44 às 21h45. Corrigido no teste; o app já usava `private.today_in`. Em teste que registra pagamento, presença ou qualquer data que não pode ser futura, use `(now() at time zone 'America/Sao_Paulo')::date`.
- **Queda do servidor, parte 2 (23/12/2026):** numa primeira rodada do Safari o servidor sumiu sozinho, sem outra rodada por perto e sem registro, e duas jornadas falharam por falta dele. Repetida com vigia, a suíte inteira passou e ele ficou de pé, com a memória estável. O reaproveitamento corrigido no PR #35 era uma causa; **esta outra continua desconhecida.** Nas rodadas longas, use `node scripts/watch-server.mjs 3100 <arquivo>`: ele grava o código de saída.
- **24/12/2026:** PR #44 (`f69157a`) e PR #45 (`384f9ab`) mergeados em 23/12, CI verde. **Virada do calendário testada**, porque o piloto pode começar em janeiro: 31/12 às 23h30, 1º/01 à 0h30, 31/01 às 22h, 28/02 e 29/02/2028. Em cada data passaram os 5.006 unitários e as 4.599 asserções do banco, com o seed refeito naquele dia. Ferramentas: `scripts/db-clock.mjs` e `BELTFLOW_TEST_NOW` (`tests/shift-clock.ts`). Prova de que pega erro: com o pgTAP 64 antigo, falha às 22h e passa ao meio-dia. **Três viradas com os mesmos dados** (`db-clock.mjs --months`, `scripts/clock/months.sql`): de 28/12 a 1º/03, com mensalidades, pagamento atrasado, chamada, avisos, resultados e faturas da BeltFlow, 45 de 45; um erro de fuso plantado faz 9 falharem. Nenhum defeito no app. Não cobre as jornadas no navegador. **Armadilha:** `supabase test db` roda tudo o que está em `supabase/tests`, então roteiro que pede outro relógio mora em `scripts/clock/`; e arquivo novo citado no `vitest.config.mts` precisa entrar na cópia de `scripts/db-mirror-mutations.mjs` (o CI do PR #46 falhou por isso). As mutações do CI agora rodam em quatro partes ao mesmo tempo (`--shard=1/4`).
- **24/12/2026:** PR #46 mergeado (`db7b53e`), CI verde; o check do app caiu para 4min35s. A jornada P3 do portal falhava a partir do dia seguinte ao `db:reset`, porque o aluno fictício Rui completava 18 anos: agora ela acerta as duas datas de nascimento antes de rodar. Reproduzida falhando num banco de dois dias e, com a correção, as 11 jornadas de `portal.spec.ts` passaram no computador. Era defeito do teste, não do app.
- **24/12/2026:** PR #47 mergeado (`d95bca2`), CI verde. **Anexos do advogado abertos no Word 16 pela primeira vez** (cópias, exportadas em PDF e lidas página a página): abrem sem erro, com 4, 3 e 27 páginas. Corrigido: número 10 grudado no texto, linhas de tabela partidas entre páginas e duas frases velhas do inventário (a quarta falha já resolvida; a cifra do disco). Os três anexos foram regerados: **o fundador manda a versão deste dia.**
- **24/12/2026:** PR #48 mergeado (`677aa4e`), CI verde. **Calendário do piloto** em `docs/PILOT_CALENDAR.md`, contado a partir do primeiro dia. Primeiro dia: segunda, 15/02/2027 (**"Pode ser 15/02"**, fundador, 24/12; falta o mestre confirmar), com a subida em 05/02 e o cadastro inicial na semana do Carnaval. O pacote do advogado precisa sair até 04/01. Quando o fundador der outra data, recalcular a segunda coluna.
- **24/12/2026:** o fundador pediu para continuar construindo. Plano da **Sprint 11 (várias fotos de uma vez e desfazer importação)** em `docs/sprints/SPRINT_11_PLAN.md`: **aprovado no mesmo dia com todas as recomendações.**
- **24/12/2026:** PR #49 mergeado (`8b299fe`). **Sprint 11a construída** (Alunos → Enviar fotos): relatório `docs/sprints/SPRINT_11A.md`. Próxima: **11b, desfazer importação**. Desenho pensado: guardar numa tabela interna quais alunos (e responsáveis novos) vieram de cada importação; uma função com prévia e confirmação, dono e administrador, 7 dias; travar as fichas em ordem de id antes de conferir o uso; `updated_at <> created_at` indica ficha corrigida à mão.
- **24/12/2026:** PR #50 (Sprint 11a, várias fotos) mergeado (`048e708`), CI verde. **Sprint 11b construída** (desfazer importação): relatório `docs/sprints/SPRINT_11B.md`; o desenho mudou do pensado: sem tabela nova, os alunos são achados pelo instante e pelo motivo do evento de nascimento. Aplicar as migrations pede o banco limpo (`npm run db:reset`). O servidor de teste caiu sozinho mais uma vez, sem nada no registro; com `scripts/watch-server.mjs` a mesma rodada passou inteira.
- **24/12/2026:** PR #51 (Sprint 11b) mergeado (`5a31631`), CI verde: **Sprint 11 concluída.** Depois, as duas pendências da 11a (branch `feature/photo-loose-ends`): aluno arquivado não recebe foto nova nem pela ficha (`20270101001600_archived_student_photo.sql`; tirar vale), e `supabase/production/05_orphan_photos.sql` lista as fotos sem dono, só leitura, uma vez por mês (`docs/OPERATIONS.md`, seção 11). Números: 4.651 asserções no banco, 1.117 sabotagens que se aplicam (as 18 do grupo da foto pegas aqui), 284 mutações sem escape.
- **24/12/2026:** proposta da **Sprint 12 (os números de antes)** em `docs/sprints/SPRINT_12_PLAN.md`: a coluna "Antes do BeltFlow" dos Resultados fica quase vazia numa academia nova, porque os números de hoje só existem na folha do mestre. **Espera a aprovação do fundador;** nada construído.
- **24/12/2026:** PR #52 mergeado (`eba372c`), CI verde. O fundador aprovou a Sprint 12 ("Aprovo com todas"), e ela foi **construída** na `feature/sprint-12-baseline`: Resultados → Números de antes, tabela `reported_baselines` (`20270101001700`), relatório `docs/sprints/SPRINT_12.md`. O informado nunca se mistura com o medido. A folha impressa do mestre mudou: **imprimir a versão deste dia.** O anexo 3 do advogado também foi regerado. Armadilhas: assunto novo na exportação mexe no pgTAP 43, no `export-academy.test.ts` e no `pilot-helpers.ts`; recriar uma função pede apontar as mutações dela para a migration nova (M73).
- **24/12/2026:** PR #53 mergeado (`b14708a`), CI verde: **Sprint 12 concluída.** O fundador avisou que já tem as contas da BeltFlow no GitHub, na Vercel e no Supabase, todas no plano gratuito "por enquanto". Isso basta para o app no ar com dados fictícios (`docs/TEST_ENVIRONMENT.md`), que espera ele criar o projeto `beltflow-dev`; **não basta para o piloto** (Vercel Pro, Supabase Pro e GitHub Pro).
- **24/12/2026:** PR #54 mergeado (`9f167f7`), só documentos: as contas da nuvem foram criadas. Advogado e conversa com o mestre ficaram para depois, por escolha dele: cada semana de atraso do advogado empurra o piloto (`docs/PILOT_CALENDAR.md`). Próximo passo dele: criar o projeto `beltflow-dev`.
- **24/12/2026:** o fundador **trocou a conta da Vercel**. Endereço novo: https://beltflow-wheat.vercel.app/, com o projeto importado do GitHub; o `beltflow-theta` responde `DEPLOYMENT_NOT_FOUND`. O endereço mudou nos documentos, em `scripts/lib/cloud-checks.mjs` (`PRODUCTION_SITE_URL`) e nos testes. Relatórios antigos ficaram como estavam.
- **24/12/2026:** PR #55 mergeado (`f91e4c9`), os dois checks obrigatórios verdes. O fundador criou o projeto de teste **`beltflow-dev`** no Supabase, na organização BeltFlow Teste (Free); por fora, o endereço responde. O ref não é segredo, mas não fica no repositório enquanto ele for público. O primeiro nasceu em Oregon e foi refeito em São Paulo.
- **24/12/2026:** **primeiro banco da BeltFlow na nuvem.** O fundador fez o `supabase login` no terminal e pediu "vc faz tudo": o Claude aplicou as 63 migrations no `beltflow-dev` (ensaio conferido antes, pela cópia temporária ligada, porque a rede dele não tem IPv6) e conferiu só lendo: 55 tabelas com RLS, sem usuário nenhum, Security Advisor igual à lista (179 itens). O `--compare` acusava tudo por causa do formato da nuvem; corrigido e testado. **Falta:** contas e regras de login no painel, variáveis na Vercel e o primeiro uso (`docs/TEST_ENVIRONMENT.md`, passos 3 a 5); depois, `npx supabase logout --yes`. Agora, migration nova no `develop` pede aplicar também no `beltflow-dev`, com o "pode" dele.
- **24/12/2026:** PR #56 mergeado (`ea93214`). **App no ar para o fundador testar:** prévia do `develop` na Vercel, fechada pelo login dela (o endereço não fica aqui enquanto o repositório for público). Ele criou a conta no painel do `beltflow-dev`, fechou os cadastros, importou as seis variáveis na Vercel (só Preview; Next.js, São Paulo) e **entrou no app**. O Claude tornou a conta dele Super Admin com `supabase/production/02_first_super_admin.sql`. As variáveis ficam em `.env.preview.local`, fora do Git. **Falta:** criar a academia de teste e importar `docs/test-data/alunos-ficticios.csv` (`docs/TEST_ENVIRONMENT.md`, passo 5), depois `npx supabase logout --yes`.
- **24/12/2026:** **Sprint 13 (três versões visuais)** aprovada com todas e integrada pelo PR #57 (merge `dbbc5d4`), CI verde; já está no app de teste: `docs/sprints/SPRINT_13.md`. Causa do pedido: o app seguia o modo do aparelho, e o Windows do fundador está no escuro; ele nunca via o claro. Agora a escolha é um cookie (`src/lib/theme.ts`), o servidor põe `data-theme` no `<html>` e o padrão é o Claro, com fundo branco. Cor nova pede as três versões e o `design-v2-contrast.test.ts`. As capturas antigas do design (`docs/design/v2-implementation/`) mostram a névoa no fundo.
- **24/12/2026:** **ensaio do app inteiro.** O fundador foi treinar e mandou seguir sem pedir; agentes usaram o sistema em todos os papéis e acharam **40 problemas**, corrigidos no PR #58 (merge `09c11d0`), CI verde: `docs/sprints/REHEARSAL_24_12.md`. A migration `20270101001800` foi aplicada também no `beltflow-dev`, que tem 64. O roteiro para ele testar é o `docs/TEST_SCRIPT.md`. Decisões N1 a N6 a confirmar.
- **24/12/2026:** **WhatsApp automático em stand-by,** por escolha dele ("estou resolvendo isso"). Pesquisa e riscos: `docs/WHATSAPP_STANDBY.md` e `docs/research/WHATSAPP_24_12_2026.md`.
- **24/12/2026:** **Sprint 14 (Mural de recados)** construída a pedido dele ("Siga construindo nao quero fazer teste agora"): relatório `docs/sprints/SPRINT_14.md`, decisões M1 a M10 a confirmar. Armadilhas achadas nela: (1) para tirar um parâmetro do endereço, `history.replaceState(null, ...)`, nunca com `window.history.state`: o roteador do Next guardava o endereço antigo e o aviso voltava na ação seguinte; (2) faixa que rola de lado precisa de `relative`, senão o texto só para leitor de tela alarga a página no iPhone (`tests/unit/side-scroll.test.ts`); (3) texto livre novo que possa citar alguém entra no roteiro de exclusão (`supabase/production/03_erase_student.sql`, passo 7) e no inventário; (4) o que o portal passa a mostrar pede versão nova dos termos (`src/components/portal/terms.ts`).
- **24/12/2026:** **a queda do servidor de teste tem código:** 3221226505 (0xC0000409), o próprio Node aborta no Windows, sem nada na saída e com 545 MB. **Causa achada:** defeito do Node 24.15.0 no Windows, corrigido na 24.16.0; não é do app nem chega à Vercel (`docs/research/NODE_CRASH_24_12_2026.md`). Atualizar o Node espera o "pode" do fundador. `scripts/watch-server.mjs` agora sobe o app de novo sozinho e guarda o relatório do Node. Para acelerar, a suíte do navegador pode correr em dois grupos ao mesmo tempo: os oito arquivos que criam a própria academia (`assisted-setup`, `auth-journeys`, `batch-enrollment`, `billing-mobile`, `foundation`, `mural`, `photo-and-signature`, `reported-baseline`) e o resto, que divide a Demo e vai em ordem. Os testes unitários ganharam limite de 30 s, porque falhavam por tempo com a máquina cheia.
- **24/12/2026:** o fundador pediu para **trabalhar sempre com agentes em paralelo**, seguindo o plano. A segunda revisão do Mural (quatro revisores e quatro conferentes) achou 29 pontos, corrigidos no PR #59: a retirada confere a versão da página, o passo 7 ignora acento, o aviso não volta no Voltar do navegador, e os documentos que diziam não haver nada na nuvem. O e-mail da conta da BeltFlow está nos merges #43 a #59: só para quando o fundador ligar a opção de e-mail privado do GitHub. Outros agentes levantaram as lacunas do primeiro mês (`docs/research/PILOT_GAPS_24_12_2026.md`) e escreveram o plano da Sprint 15. Em branches próprias, sem PR ainda: `fix/form-focus` (o foco volta ao campo com erro em todos os formulários) e `fix/restore-check` (a cópia da nuvem é conferida num banco descartável, fora do banco dos agentes).
- **24/12/2026 (21h):** o fundador disse "Pode atualizar": a migration `20270101001900` foi aplicada no `beltflow-dev` (65 migrations, tabelas com RLS, painel de segurança igual à lista), e o **PR #59 (Sprint 14) foi mergeado** (`e66d4cb`), CI verde e prévia publicada. **O Mural está no app de teste.** O GitHub recusou o endereço noreply no merge, porque a opção de e-mail privado da conta está desligada.
- **24/12/2026:** **a cópia da nuvem não passa mais pelo banco local**. `node scripts/verify-backup.mjs <pasta>` remonta a cópia num banco `bf_restore_*`, dentro de uma transação que nunca é gravada, compara as contagens e os vínculos e apaga o banco; quem apaga é o próprio contêiner, também se o programa for morto. O esquema vem da cópia (`schema.sql`, que o `cloud:backup` passou a gravar), então não importa a versão do repositório. O `restore-local` só aceita cópia marcada como local. Ensaio: `node scripts/rehearse-backup.mjs`. Decisões K1 a K3 a confirmar (e a K4, abaixo). Armadilhas achadas: (1) o Postgres escreve a linha que falhou em `docker logs`, mesmo com o psql mostrando só o código (`log_min_messages = 'panic'` no banco cala isso); (2) as linhas ficam no WAL depois de o banco ser apagado (tabelas `UNLOGGED` não passam por ele); (3) o `db dump` dos dados traz as tabelas do pg_cron, que não existem no local; (4) o `db dump` do esquema, sem `--schema`, deixa de fora o gatilho em `auth.users` e as regras das fotos em `storage.objects`. **Falta:** a primeira cópia de verdade, no dia da subida; e restaurar num projeto novo da nuvem, que só foi ensaiado no computador. O anexo 3 do advogado já foi gerado de novo (mudou a linha 4.15 do inventário).
- **24/12/2026 (22h):** o fundador aprovou a **Sprint 15** ("Aprovo com todas"); três agentes constroem as três partes ao mesmo tempo, cada um na sua branch (`feature/s15-*`), com revisor e correção em seguida. **Foco nos formulários** (`fix/form-focus`, na `chore/after-mural`): depois de uma recusa, o foco volta ao campo com erro ou à mensagem. Um revisor achou cinco defeitos na primeira versão; o pior: no login, a recusa que demorava levava o resto da senha para o campo do e-mail, à vista. **Regra que ficou:** a resposta só leva o foco para um campo se a pessoa não trocou de campo nem digitou depois de enviar (`movedSinceSubmit`, em `src/components/forms/form-parts.tsx`). Nada disso chegou ao app de teste com o defeito.
- **24/12/2026 (23h):** **revisão independente da cópia da nuvem** (branch `fix/backup-review`): dez pontos, todos confirmados e corrigidos. O pior: cópia cortada saía como "Conferido". Agora o `meta.json` guarda a impressão digital (SHA-256) dos dois arquivos, o `cloud:backup` recusa o dump que não chegou ao fim e apaga o que gravou quando para no meio. **K4 (a confirmar):** a cópia fica em `C:\Users\<usuário>\beltflow-copias`, e o script recusa a pasta do projeto e a do OneDrive (Documentos, Imagens e Área de Trabalho deste computador). O ensaio (`scripts/rehearse-backup.mjs`) roda no CI. O caminho de um projeto novo, com os códigos em que ele parava, está em `docs/OPERATIONS.md`, seção 1. Armadilhas: (1) `supabase logout` sem `--yes` não sai com Enter; (2) o `db dump` pela saída, sem `-f`, dá alarme falso em inglês no Windows; (3) o `db dump` de esquema só diz que chegou ao fim com `--keep-comments`; (4) um programa morto pelo Gerenciador de Tarefas ou por queda de energia não apaga o `data.sql`: a mensagem do começo manda apagar. **Falta:** gerar de novo o anexo 3 do advogado (linha da cópia própria, 4.15).
- **24/12/2026 (23h50):** **PR #60 mergeado** (`fc30622`), CI verde: foco do teclado, conferência da cópia da nuvem num banco descartável (com o ensaio rodando no CI, 24 s), registro do código do erro quando salvar falha, folha da conversa com o mestre com duas perguntas novas, e o plano e o contrato da Sprint 16. Sem migration.
- **25/12/2026:** **Sprint 15 (da primeira chamada à primeira cobrança)** concluída, PR #61: relatório `docs/sprints/SPRINT_15.md`, decisões F1 a F6 a confirmar. Três partes ao mesmo tempo, cada uma com construtor, revisor e corretor diferentes: 17 pontos, nenhum grave. Armadilhas achadas: (1) `{ count: "exact" }` numa leitura que cruza faltas e aulas passa dos 8 s do banco numa academia recém-chegada, que a estatística do Postgres ainda não conhece: em `src/lib/data/never-came.ts` ela não é pedida, e um teste prende isso; (2) reativar um horário da grade traz de volta a linha antiga, com o `created_at` antigo: quem pergunta "este horário existia naquele dia?" olha também `updated_at` e as chamadas da turma; (3) o mês do último dia de um plano é cobrado inteiro, e a frase "encerre o plano" sozinha não para a cobrança: use `planSteps` e `planStop`; (4) linha que muda de lista no React é montada de novo e perde o que a pessoa digitou.
- **25/12/2026 (madrugada):** cinco agentes usaram a Sprint 15 junta, como mestre, professor, financeiro, olhar visual e velocidade, e um sexto refez cada achado: 26 pontos reais, nenhum grave. As correções passaram por conferência, que achou mais 19 pontos (um grave, no Financeiro), e por uma segunda rodada, com as duas regras reescritas: `planSteps` (parar de cobrar) e `classLessons` (turma que mudou de hora, em `slots.ts`). **Antes de mexer nelas,** rode os simuladores do repositório: `tests/unit/finance-stop-charging.test.ts` e `tests/unit/classes-missed-history.test.ts`. Armadilhas: (1) a resposta de um envio, aceito ou recusado, nunca tira do campo quem já escreve em outro: use `focusReply` (`src/components/forms/form-parts.tsx`), nunca `autoFocus` nem `.focus()` direto; (2) o banco não guarda quando um horário esteve fora da grade: `created_at` e `updated_at` não distinguem "voltou" de "mudou de duração", e a lista de aulas sem chamada prefere mostrar a mais a esconder; (3) texto que manda fazer algo é conferido relendo a tela **depois de cada passo**, e não só no começo; (4) `in(...)` com ids no endereço quebra perto de 200 ids (erro 414): deixe o banco cruzar; (5) academia que chega num banco com outras fica lenta até a estatística do Postgres se refazer: `docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md`; (6) a Demo local com umas 200 aulas no mesmo dia derruba a Frequência e a Visão geral: `npm run db:reset`; (7) regra com muitos casos se corrige com um simulador que relê a tela, e não com remendo: cada remendo consertou um caso e quebrou outro.
- **25/12/2026:** **quem pede para ver os próprios dados** (branch `chore/subject-access`; veio do estudo da Sprint 17). Os termos do portal prometem, e só existia o roteiro para apagar. `supabase/production/06_subject_access.sql` lista tudo o que o banco guarda de um aluno e dos responsáveis dele, ou só de um responsável, sem gravar nada, e marca o que é de outra pessoa. Passo a passo em `docs/OPERATIONS.md`, seção 8. Decisões L1 a L6 a confirmar. `npm run db:verify-production` passou a rodar numa cópia descartável (o molde do `db-clones`) e compara a lista com a exclusão, linha por linha; no CI, `tests/unit/subject-access.test.ts` cobra a tabela nova. Armadilhas: (1) o CSV do painel escreve "null" onde o banco devolve nulo, então a consulta devolve texto vazio; (2) o painel corta em 100 linhas a consulta que não tem nenhum comentário `--`, só com um aviso pequeno ao lado da contagem ("Limited to only 100 rows"): acontece ao selecionar só a lista dos passos 4, 6 e 7 do `03_erase_student.sql`, e o jeito é escolher "No limit"; (3) um `with` usado uma vez só, dentro de um `exists`, é refeito a cada linha: com `materialized`, 3 s viraram 0,2 s. **Achado, sem conserto:** no Histórico do app, a ficha que sai ao desfazer uma importação aparece como "mudou a situação de um aluno" (`private.audit_action_text`); consertar pede migration. **Falta:** gerar de novo o anexo 3 do advogado, e o guia impresso do mestre (`docs/guides/guia-mestre.html` e o PDF) ainda só fala em apagar.
- **25/12/2026:** **a chave de produção e a planilha numa pasta à parte** (branch `chore/production-key-place`, um dos consertos à parte do plano da Sprint 17; sem mudança no app). O roteiro da subida criava o `.env.cloud.local` na pasta do projeto, e nenhum passo o apagava. Agora ele nasce em `beltflow-copias`, só o fundador roda os passos que o leem, e a seção 8b, o último passo do dia, apaga e confere. O `cloud:preflight` recusa o projeto e o OneDrive pela mesma função do `cloud:backup` (`folderRefusal`, em `scripts/lib/backup-check.mjs`), e o `docs/ASSISTED_SETUP.md` diz em que pasta ficam a planilha e as fotos recebidas. **K5, a confirmar.** Armadilhas achadas: (1) a recusa da K4 comparava só o texto do caminho com a pasta do projeto: uma junction, o nome curto do Windows (8.3) e as worktrees fora da principal passavam; agora a lista vem do `git worktree list`, e o nome curto só se desfaz com `realpathSync.native`, não com o `realpathSync` comum; (2) o Node tem uma opção `--env-file` e abre o arquivo mesmo com ela escrita depois do script: é por isso que o comando do `package.json` termina em `--`. **Depois do dia da subida não há mais arquivo de produção:** publicar uma correção não pode depender do `cloud:preflight` sem `--preview`; as migrations se conferem por `npx supabase migration list --remote`.
- **25/12/2026:** **publicar com a academia usando** (branch `chore/safe-release`, sem mudança no app nem no banco): `npm run db:api-compat` compara o `src/types/database.ts` da versão no ar com o da branch e acusa o que quebraria quem está com a tela aberta. Barra no PR para o `main`, avisa nos outros. Roteiro de quatro casos na seção 11 do `docs/CLOUD_RUNBOOK.md`; decisões V1 a V4 a confirmar. Prova: as 65 migrations refeitas uma a uma num banco à parte, com um PostgREST de verdade respondendo às 12.960 chamadas que a versão anterior aceitava. Só a `20261228000400` quebrava, em cinco funções, e são as mesmas que o teste acusa. Armadilhas: (1) duas funções com o mesmo nome que atendem à mesma chamada, e a API recusa as duas (PGRST203); (2) um segundo vínculo entre duas tabelas derruba a leitura que junta as duas sem dizer por qual, como `instructors(...)` na chamada (PGRST201); (3) na Vercel, o `fetch` que a tela faz sozinha, como o `…/marks` da chamada, vai sempre para a versão nova; (4) a idade da Skew Protection conta da criação da versão, e não da troca.
- **25/12/2026:** **última revisão da lista de quem pede para ver os próprios dados** (branch `chore/launch-subject`; só a consulta, o conferidor e os documentos): quinze pontos, todos confirmados e corrigidos. O pior: quem foi importado, desfeito e importado de novo tinha uma ficha antiga guardada, e a lista não dizia nada. Agora as linhas "Leia antes" dizem com que número rodar de novo (a mesma conta, o mesmo nome e nascimento, ou o mesmo e-mail ou telefone) e quantas linhas é preciso ler. Quem registrou cada coisa saiu para uma coluna própria (`quem_registrou`): com cinco anos de treino, são 16 linhas para ler em 3.184, e antes eram 3.155 (0,7 MB, menos de 2 s). As entradas, o aparelho e o IP do responsável só saem na lista dele (L2). O roteiro ganhou a mensagem pronta para o dono da academia, e a entrega é por uma pasta nova do Drive (L5). Prova: 77 conferências no `npm run db:verify-production`, 60 sabotagens escolhidas e a retirada de cada bloco da consulta (86), todas pegas. Armadilhas: (1) todo campo de texto sai marcado como texto livre, menos os que a consulta lista um por um: coluna nova que não seja texto livre entra nessa lista; (2) a conferência de vazamento ignora a linha marcada como texto livre, e por isso o código do convite tem conferência própria; (3) `private.normalize_search(null)` devolve texto vazio, e não nulo. **Falta:** gerar de novo os anexos 1 e 3 do advogado; e testar o painel da nuvem e o Excel, no ensaio da seção 9 do `docs/CLOUD_RUNBOOK.md`.
- **25/12/2026:** **o nome de quem pediu para sair, nos outros textos da academia** (branch `chore/launch-erase`; só o roteiro SQL, o conferidor e os documentos). Ele ficava no motivo de uma aula cancelada, num campeonato, num plano, na turma, no site, na ficha de outro aluno e nas cópias disso no Histórico. O **passo 8** do `03_erase_student.sql` tem uma lista só de leitura (o lugar, se o texto de hoje ainda cita a pessoa e onde se corrige) e um bloco que limpa um registro por vez. O fundador só chega a ele quando a parte 17 da lista de ver mostrou alguma linha, e por isso o `docs/OPERATIONS.md` manda tirar essa lista antes de apagar. **L7, a confirmar.** Armadilhas: (1) `private.erase_audit_rows` deixa os textos que o dono lê no Histórico (site, mensagem pronta, nome do plano, da turma e do campeonato), e o bloco os tira antes; (2) as cópias do site, das mensagens prontas, dos números de antes e do modelo do certificado não têm `entity_id`, e por isso a lista leva o número de cada cópia; (3) o id de `student_status_events` é um número, e não uuid; (4) campeonato arquivado não se edita nem se desarquiva no app. **Não sai pelo roteiro:** o modelo do certificado e os certificados emitidos com ele, o motivo do cancelamento do certificado de outro aluno e o nome de um campeonato arquivado. Prova: 14 conferências novas no `npm run db:verify-production` (`scripts/lib/name-erasure-check.mjs`), e 73 quebras propositais, uma por vez, todas pegas. **Falta:** rodar no painel da nuvem, no ensaio da seção 9 do `docs/CLOUD_RUNBOOK.md`.
- **25/12/2026:** **Sprint 16 (do cadastro ao portal)** concluída, PR #63 (merge `e7cd1b8`), sem migration: relatório `docs/sprints/SPRINT_16.md`, decisões G1 a G15 a confirmar. Três partes ao mesmo tempo, o uso por agentes, uma rodada só para a chamada com Wi-Fi ruim e uma conferência no fim de cada correção. **Antes de mexer:** a chamada tem um teste de modelo (`tests/unit/attendance-roll-model.test.ts`), e a hora da turma, um sorteio (`tests/unit/classes-missed-history.test.ts`). Armadilhas: (0) **a leitura antes de gravar mora na fila** (`check`, em `roll-store.ts`), e não nos botões: a primeira versão lia em cada botão, e fechar no meio da leitura dava falta à turma inteira; (1) só sai sozinha a marcação do aluno que ninguém mudou desde o toque (`tap.before`); (2) aviso que abre ou some sozinho em cima da lista da chamada a empurra debaixo do dedo: ele espera a lista parar e passa por `rollTouches.jump(markSpots())`, e botão novo que grava na hora leva `data-marks`; (3) se falta chamada numa aula, a resposta vem de uma conta só (`dayLessons`), que a lista, os cartões, os dois destaques e a Agenda leem: nenhuma tela refaz a conta; (4) no Safari, o foco pedido antes de a mensagem estar na tela se perde: `focusReply` sai de um efeito; (5) formulário de dinheiro usa `FormFields locked` e o que `useAttemptAction` devolve, senão o valor corrigido na espera volta ao antigo; na ficha, também `CloseButton` e `useInlineForm`, que atualiza a página ao fechar depois de um erro; nas folhas da plataforma, `useSheetForm`, porque o envio mora na folha; e `useFormError(state)`, sem segundo argumento, já acha o campo com erro. **Testes no navegador:** (6) um toque em botão que marca, menos de 1 segundo depois de a lista andar, não conta: espere como uma pessoa; (7) toque por coordenada passa no Windows e falha no Linux do GitHub, porque o texto quebra em outra linha: mire pelo elemento; (8) adiantar o relógio com um envio ainda voltando o corta como preso: espere "Salvo" antes; (9) `form.requestSubmit()` pedido dentro do próprio evento de envio, sem nenhuma espera de verdade no meio, é ignorado pelo navegador, calado: passe por um `setTimeout`. **No servidor:** (10) um `route.ts` que alcança um arquivo `"use server"` vira dono das ações dele, e a que sai com a pessoa já em outra tela se perde, calada: o miolo vai para um arquivo só de servidor (`roll-requests.ts`), e `route-actions-static.test.ts` prende isso; (11) expressão como `/\s+$/` em texto de fora cresce com o quadrado do texto e prende o servidor para todas as academias: use `trim`.
- **25/12/2026 (tarde):** o fundador saiu até umas 22h e deu permissão geral ("Você vai ter permissão para tudo"). Com ela, a migration `20270101002000_autovacuum_analyze.sql` entrou no `beltflow-dev` (66 migrations): a estatística do Postgres se refaz por número de linhas, e não por porcentagem, para a academia que chega depois de outras não ficar lenta. pgTAP `70_autovacuum_analyze.sql`; medidas em `docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md`. **Tabela nova que cresça com os alunos** pede o mesmo ajuste.
- **25/12/2026 (tarde):** **Sprint 17 (da matrícula ao pagamento)** concluída, PR #67 (merge `42a0089`), sem migration: relatório `docs/sprints/SPRINT_17.md`, decisões P1 a P8 a confirmar. Armadilhas: (1) as gravações do aluno novo são em sequência, numa função só (`enrollNewStudent`), e o reenvio nunca troca o que a ficha já tem; (2) sem resposta do servidor, as duas telas só deixam repetir o mesmo envio; (3) os cartões da ficha saem de uma função pura (`recordCards`), e nunca aparecem juntos; (4) o professor não pode saber se há plano, nem pelo HTML: linha nova na ficha olha o papel; (5) as marcas dos pagamentos ficam na aba (`sessionStorage`), e o "Sair" as apaga: guardar algo novo ali pede linha no inventário de dados e no `SECURITY.md`; (6) no evento `close` do `<dialog>`, no Safari, o foco ainda está dentro dele. **Teste no navegador:** a página que fecha às vezes ainda manda a requisição que esperava, por fora da rede do teste.
- **25/12/2026 (noite):** **Sprint 18 (o primeiro mês sem atrito)**, escolhida e construída pelo Claude com a permissão geral do fundador, PR #68 (merge `a228d98`); migration `20270101002100` (convite do portal com 30 dias): relatório `docs/sprints/SPRINT_18.md`, decisões S1 a S13 a confirmar. Armadilhas: (1) a ação presa do Next segura as seguintes e a troca de página, e só solta com uma navegação: use `settledAction`, `settleFormAction` ou `readAction` (`src/lib/answer-limit.ts`), nunca a ação direta; (2) `router.push` depois de uma ação vai fora do `settledAction`, senão a resposta tardia leva a pessoa embora; (3) cadastro novo que o banco aceita duas vezes passa por `repeatedSend`; (4) gravação em nome de alguém usa `useOpenedBy` e `refuseOtherAccount`; (5) depois de recarregar a chamada, quem decide é a leitura, e não a página, que pode ser mais velha que a marcação a caminho; (6) teste com DOM próprio que mostre um "deu certo" precisa de `IntersectionObserver`; (7) com mais de 200 aulas no dia ou mais de 1.000 academias no banco local, os testes da Demo e da plataforma falham sem defeito: `npm run db:reset`; (8) no navegador, quem rola a página no teste espera o evento `scroll`, e não um tempo fixo; (9) a tela de quem grava em nome de alguém recebe a conta de `useOpenedBy`, nunca `user.id` da página: ela se atualiza com a sessão de quem entrou depois; (10) o Next adianta o esqueleto das páginas do menu: teste de "a página não chega" segura essa busca desde o início. (11) link com # para uma seção que chega depois da página: o navegador já desistiu de procurá-la, e quem rola é a própria seção, ao chegar; (12) o `expect` do Playwright no Safari demora segundos com lista de centenas de linhas: meça a espera por dentro da página.
- **25 e 26/12/2026:** **ensaio da primeira semana do piloto** (`docs/sprints/PILOT_WEEK_REHEARSAL.md`): quatro agentes viveram de 19/12 a 1º/01 pelas telas, com 90 alunos fictícios. Dá para começar. Mais de 40 consertos, sem migration, em `develop` (PR #71, merge `07dacad`), revistos por outro agente e conferidos por quem tinha reclamado; decisões Y1 a Y7 e W1 a W19 a confirmar. **Relógio móvel** para repetir: `scripts/rehearsal/README.md`. Armadilhas: (1) o destaque da Visão geral tem uma ordem só: aula acontecendo, chamada esquecida, avisos, próxima aula; (2) `alertCounts` tem `pressing` (menu e título de Ações) e `total`; (3) leitura nova no Financeiro reaproveita a lista do mês: uma leitura a mais levou a busca com 500 alunos de 1,5 para 8 segundos; (4) telefone aparece sem o +55, e quem salva a ficha devolve o gravado; (5) o modelo novo do e-mail de confirmação precisa ser colado no painel do Supabase.
- **26/12/2026 (madrugada):** **Sprint 19a (o dinheiro do dia)**, sem migration: Caixa (`/finance/cash`), Vence em breve, Recibo e Primeira mensalidade. Relatório `docs/sprints/SPRINT_19.md`, decisões T7 a T16 a confirmar. Armadilhas: (1) o Caixa conta pelo dia do pagamento (`paid_on`), e o Recebido do Financeiro, pelo mês da mensalidade; (2) somar muitos pagamentos segue do último registro lido, e não por posição, e a tela só recebe 200 linhas; (3) data de início de plano vazia é recusada: nunca trocar por hoje; (4) a semana usa a leitura do Caixa, e não outra soma.
- **26/12/2026 (madrugada):** **Sprint 19b (os dias da academia)**, migrations `20270101002200` a `2500`: dias sem aula, ausência combinada, Sua semana, experimental do dia, telefone da academia no portal e 72 horas para a chamada. Contrato `docs/sprints/sprint-19/CONTRACT.md`, decisões Z1 a Z20 a confirmar. Armadilhas: (1) dia sem aula nunca vale mais que uma chamada feita; (2) o portal e os avisos leem o período uma vez só, e toda tela que olha a grade desconta os dias sem aula; (3) ausência combinada não tem campo de texto, de propósito.
