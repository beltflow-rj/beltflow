# BeltFlow — Memória do projeto

> **Para que serve:** é o ponto de retomada. Num chat novo ou depois de um `/clear`, leia este arquivo e o `CLAUDE.md` antes de qualquer coisa.
> **Regra do fundador:** toda vez que algo for construído, mudado ou atualizado, este arquivo é atualizado no fim da tarefa.
> **Última atualização:** 19/12/2026, noite. Três entregas prontas localmente, sem push, esperando o fundador: **06a** (`feature/sprint-06a-certificates`), **06b** (`feature/sprint-06b-audit`, na cópia `C:\Users\lucas\beltflow-06b`) e **design v2 claro** (`feature/design-v2`, pasta principal, em cima da 06a). **Plano da Sprint 07** proposto (`docs/sprints/SPRINT_07_PLAN.md`, revisto por crítico), esperando as decisões D-S7-0 a D-S7-17.

---

## 0. Onde paramos (leia primeiro)
### Design v2 — fundação FEITA em 19/12 (branch `feature/design-v2`, sem push)
- **O que entrou:** tokens do v2 (`globals.css`: cartões de 24 px com sombra suave, laranja `#E45735` só na ação principal com texto de 19 px em negrito por contraste, tons suaves), barra lateral branca (`AppShell`, grupos Academia / Ferramentas / Configurações, "Visão geral", "Frequência", "Graduações", "Certificados"; folha no celular abaixo de 1024 px) e a Visão geral nova (saudação "Oss, mestre <nome>!", agenda de hoje, indicadores `StatCard` com os dados da Sprint 05).
- **Componentes para as próximas frentes** (props em `docs/design/DESIGN_V2.md`, seção "Fundação implementada"): `PageHeader` + `ActionLink`, `HighlightCard` + `HighlightLink`, `StatCard` + `StatIcon`, `Beltinho` (14 poses tipadas), `Sheet`, `NavLink`, `Button variant="action"`. Faixa: reaproveitar `BeltChip`.
- **Testes:** `npm run check` verde (1932 unitários); E2E da suíte toda: 119 passaram, 1 pulado, 1 falhou e foi corrigido (a folha não fechava quando a pergunta de marcação não salva segurava o link); o arquivo dele passou de novo (24 de 24, celular). Helper novo `openAppMenu(page)` nos E2E. Capturas em `docs/design/v2-implementation/` (`capture.mjs antes|depois`).
- **Para o fundador confirmar:** as decisões da seção "Fundação do design v2" em `docs/DECISIONS.md`.
- **Próximo:** aplicar o v2 tela a tela (Alunos, Turmas, Frequência/Chamada, Graduações, Financeiro, Certificados) com esses componentes; títulos das páginas ("Chamada" → "Frequência" etc.) mudam junto.

### Design v2, 06b e plano da 07 (19/12, noite)
- **Design v2** (`feature/design-v2`, em cima da 06a) — **concluído localmente**. Relatório `docs/sprints/DESIGN_V2_REPORT.md`; direção e peças em `docs/design/DESIGN_V2.md`; capturas em `docs/design/v2-implementation/` (por frente, `compartilhado/` e `claro/`).
  - Fundação (tokens, `AppShell` com barra lateral e folha abaixo de 1024 px, `PageHeader`/`ActionLink`, `HighlightCard` com tamanhos `compact` e tom `orange`, `StatCard`, `SectionCard`, `StatusPill`, `Beltinho`, `Sheet`, faixa única no `BeltChip` com ponteira e graus, `SubmitButton` em pílula), 5 frentes de tela e passada das peças compartilhadas.
  - **Pedido do fundador depois:** "as partes escuras sejam brancas, com traços, mais limpo". Feito: o destaque, o item ativo do menu, o painel de entrada e a página inicial ficaram claros (branco a azul muito claro, linhas finas); azul-marinho só em detalhes; laranja só na ação principal. Tokens `--highlight*`.
  - Fora por falta de dado real: formas de pagamento, gráficos históricos, "Frequência %", "Treinos", "Ações do dia", faixa na chamada. Tema escuro depois. A tela do histórico (06b) ainda está no visual antigo.
- **06b** (`feature/sprint-06b-audit`, worktree `C:\Users\lucas\beltflow-06b`, em cima da 06a) — **concluída localmente**. Relatório nela: `docs/sprints/SPRINT_06B.md`. `audit_logs` sem leitura direta; só o dono, pela RPC `audit_feed` e pela tela Configurações → Histórico de alterações; mapa com negação por padrão. Números: 1951 unitários, 1451 pgTAP, 106 sabotagens, 141 mutações, desempenho 8,9 ms com 100 mil linhas, E2E 128 passaram e 9 pulados (os pulados são por projeto, de propósito), duas vezes. Decisões para o fundador no relatório (nomes de pessoas só "alterado", "Equipe BeltFlow", agrupamento dos tipos).
- **Ordem sugerida dos PRs (só com autorização):** 06a → 06b → design v2 (depois de juntar com o `develop`, aplicar o v2 na tela do histórico).
- **Sprint 07** — plano proposto em `docs/sprints/SPRINT_07_PLAN.md` (revisto por crítico: 9 obrigatórios incorporados). Dividir em 07a portais (aluno e responsável) e 07b site e CRM; decisões D-S7-0 a D-S7-17. Nada implementado.
- **Servidor para o fundador ver:** `npx next dev -p 3000` (ou `next start` depois de `next build`) na pasta principal; entrar como `demo.dono@beltflow.test` / `BeltFlow2026`.

### Sprint 06a (certificados) — CONCLUÍDA LOCALMENTE em 19/12, esperando o fundador
- **Branch:** `feature/sprint-06a-certificates` (pasta principal), sem push. Relatório **`docs/sprints/SPRINT_06A.md`**; contrato `docs/sprints/sprint-06/CONTRACT_06A.md` (manda sobre o `SPRINT_06_PLAN.md`); maquetes aprovadas em `docs/design/certificado/`; capturas em `docs/sprints/sprint-06/captures/`.
- **Decisões do fundador (19/12):** 06a e 06b separadas; certificado na troca de faixa e nos graus só com a marca da academia (ligada pela equipe BeltFlow na `/platform`); vários modelos editados pelo dono (D-S6-3); histórico de alterações só para o dono (06b). 3 maquetes aprovadas "por enquanto": depois virão **modelos totalmente personalizáveis** (texto por texto, linha por linha, logo, estrutura) a partir de exemplos que ele vai mandar.
- **Banco:** migrations `20261224000100` (certificados), `000200` (candidatos por aluno), `000300` (correções da revisão), `000400` (texto padrão), `000500` (cor padrão #1B3A6B). pgTAP 26 e 27; scripts de concorrência em `supabase/tests/concurrency/`. A regra de certificável fica só no SQL (`private.graduation_certifiable`).
- **PDF:** pdfkit 0.21 + fontkit, Manrope estática em `brand/fonts/`, `src/lib/certificates/` (um arquivo por modelo em `templates/`, registro único, primitivas). Gerado na hora, bytes estáveis por `render_version`. Logo limitado a 2000×2000 px.
- **Verificação final:** 1914 unitários, build, 1378 pgTAP, db lint limpo, 130 mutações, 81 sabotagens, audit 0, E2E 120 passaram e 1 pulado, duas rodadas no mesmo servidor.
- **Para o fundador confirmar:** interpretação da D-S6-3; marca de graus vale na emissão; ninguém emite o próprio certificado; academia não pode mais ser apagada; paleta e cor padrão.
- **Pendências:** limpeza de logos órfãos; fluxo de exclusão LGPD cobrindo `certificates.snapshot` e as cópias no `audit_logs`; tempo de geração na Vercel não medido.
- **Próximo:** PR da 06a (com autorização) e depois a **06b** (histórico de alterações: `audit_feed`, leitura direta do `audit_logs` revogada, só o dono, mapa de campos com negação por padrão, < 300 ms com 100 mil linhas).
- **Como os agentes trabalharam (repetir na 06b):** contrato com tabela de donos de arquivos; uma única frente usa o banco por vez (as outras esperam um arquivo-sinal); o coordenador integra, roda `npm run check` e o E2E duas vezes num servidor só (`npx next start -p 3000`), e depois revisões independentes (segurança, banco, UX) com rodadas de correção.

### Retomar daqui (atualizado em 19/12/2026, manhã)
**Estado do Git (19/12, tarde, antes dos merges; os PRs #7 e #8 já entraram)**
- `develop` tem as Sprints 01 a 04. O check externo "Vercel" (`vertion-stack/beltflow`) falha também nos PRs #7 e #8 e segue com o fundador.
- **PR #7** https://github.com/vertionstack-art/beltflow/pull/7 (`feature/attendance-ordering` → `develop`) e **PR #8** https://github.com/vertionstack-art/beltflow/pull/8 (`feature/sprint-05-finance` → `develop`), abertos em 19/12 com autorização do fundador. CI verde nos dois (lint, tipos, unitários, build, migrations e pgTAP). **Merge só com nova autorização, o #7 primeiro**; enquanto o #7 não entra, o diff do #8 mostra também os commits da defesa.
- Os dois PRs nasceram com conflito no `docs/DECISIONS.md` (o merge do PR #6 confirmou a S4-SEC-01 e registrou a aprovação da Sprint 04 e do plano da Sprint 05). Resolvido sem reescrever histórico: merge do `develop` na defesa (`037bf43`) e da defesa na Sprint 05 (`84df243`). Só documentação mudou.
- **Pasta principal `C:\Users\lucas\beltflow` na `feature/sprint-05-finance`.** A cópia `wt05` foi removida.
- `design/proposta-v1` (local): histórico.

**1. Defesa contra a inversão de marcações da chamada — CONCLUÍDA, PR #7 aberto (CI verde), esperando merge**
- Relatório `docs/sprints/ATTENDANCE_ORDERING.md`. Números: 1454 unitários, 990 pgTAP, 31 sabotagens, 99 mutações, E2E 84 passaram e 1 pulado, duas vezes.
- **Falta do fundador:** confirmar 2 decisões em `docs/DECISIONS.md` (rota própria das marcações; "Tentar de novo" com o mesmo `seq`) e autorizar o merge do PR #7.

**2. Sprint 05 (mensalidades e painel) — CONCLUÍDA em 19/12, PR #8 aberto (CI verde), esperando merge depois do #7**
- Relatório **`docs/sprints/SPRINT_05.md`** (critérios F1 a F9, revisões, decisões, riscos); capturas em `docs/sprints/sprint-05/` (24 PNGs e `capture.mjs`); CHANGELOG, ROADMAP, `DATABASE.md` e `DECISIONS.md` atualizados.
- **Banco:** migrations `20261223000100` (financeiro), `000200` (correções da revisão: uma mensalidade por aluno e mês, sem sobreposição, trava consultiva na geração, `FOR NO KEY UPDATE`), `000300` (`academy_attendance_rate`: só o percentual para o financeiro), `000400` (pagamento idempotente pelo id do envio). pgTAP 21 a 24.
- **App:** `src/lib/data/finance.ts`, `src/lib/data/dashboard.ts`, `src/features/finance/actions.ts`, `src/lib/finance/*`, `src/components/finance/{invoices,plans,student,dashboard}`, rotas `/finance`, `/finance/plans` (+ `new`, `[planId]`), seção "Mensalidades" na ficha (âncora `#mensalidades`), "Painel da academia" no início, item "Financeiro" no menu. **Visual atual** (o v2 espera o fundador).
- **Verificação final (19/12):** lint e tipos limpos, **1659 unitários**, build ok, **1116 pgTAP**, `db lint` limpo, **106 mutações** e **42 sabotagens** pegas, `npm audit` 0, **E2E 107 passaram e 1 pulado, duas vezes seguidas** (108 testes, 23 novos).
- **Revisões:** banco (2 altos e 1 médio, corrigidos), camada do app (3 baixos, corrigidos), UX com capturas (1 alto, 6 médios e 4 baixos, corrigidos). Achados baixos que ficaram estão no relatório e em `DATABASE.md`.
- **Decisões para o fundador** (`DECISIONS.md`): troca de plano no meio do mês (o mês fica com o plano do dia 1; bolsa antiga deixa o mês sem mensalidade); painel do início (financeiro vê só o percentual da frequência; card "Alunos" substitui "Alunos ativos" para dono, admin e financeiro); pagamento idempotente; termo "A receber".
- **Armadilhas novas:** (a) o Turbopack recusa `node_modules` que seja atalho (junction) para outra pasta: cópia de trabalho precisa de `npm ci` próprio; e de um `.env.local` (copiar da pasta principal; é ignorado pelo Git); (b) rodar `npx playwright test` duas vezes em sequência imediata pode derrubar a segunda rodada (reaproveita o servidor da primeira enquanto ele desliga, `ERR_CONNECTION_REFUSED`): para as duas rodadas, `npx next build`, `npx next start -p 3000` em segundo plano e os testes em cima dele; (c) os testes da chamada criam aulas extras canceladas hoje na turma "Treino livre", que podem lotar listas de "últimas aulas" (o teste responsivo agora lê a aula no banco); (d) agentes em paralelo na mesma pasta: cada um com arquivos próprios, só `git add <arquivos>`, nada de `db:reset`, build ou E2E fora do agente que tem o banco.

**2b. Sprint 06 (certificados e auditoria) — PROPOSTA de plano em `docs/sprints/SPRINT_06_PLAN.md` (19/12, madrugada), revista por um crítico independente (4 obrigatórios e 15 recomendados, incorporados), aguardando o fundador.** Nada implementado. Pontos-chave: dividir em 06a (certificados) e 06b (auditoria); PDF gerado na hora a partir do snapshot (sem arquivo guardado); branding só pela equipe BeltFlow (decisão de 18/12); assinatura principal = aprovador; anular graduação cancela o certificado; leitura do `audit_logs` só pela RPC. Decisões D-S6-0 a D-S6-4 antes de começar.

**2c. Inventário de dados pessoais (LGPD) — `docs/legal/DATA_INVENTORY.md` (19/12, madrugada, `38799d3`)**, para o amigo do fundador e o advogado (não é parecer jurídico). Lacunas principais: exclusão a pedido do titular inexistente (históricos imutáveis e cópias no `audit_logs`), nada expira, consentimento do responsável não registrado, foto do aluno, texto livre com risco de dado de saúde, acesso da equipe BeltFlow sem registro, DPA, transferência internacional, ROPA e encarregado.
- **Achados de privacidade no código:** (1) avisos de dado de saúde nas observações e no motivo do status — **corrigido** (`cac2cd3`); (2) **foto de menor sem responsável — corrigido pelo caminho mais seguro, para o fundador confirmar:** `unlink_guardian` e `update_student` recusam deixar um menor com foto sem responsável legal (migration `20261223000500`, pgTAP 25, sabotagens S43 e S44; nada é apagado sozinho). Verificação: 1123 pgTAP, 106 mutações, 44 sabotagens, 1659 unitários, E2E 107 + 1 pulado duas vezes; (3) `audit_logs` legível inteiro por dono e admin — tratado no plano da 06b; (4) `audit_logs.academy_id` com `on delete set null` — baixo, hoje bloqueado por outras tabelas.

**3. Design v2 — referências do fundador recebidas em 19/12 ("as melhores referências")**
- 5 telas em `docs/design/referencias-v2/` (Graduações, Financeiro escuro, Visão geral, portal do aluno, Chamada) e a direção escrita em **`docs/design/DESIGN_V2.md`** (barra lateral branca, item ativo azul-marinho, cartão de destaque com o Beltinho, laranja `#E45735` na ação principal, tabelas com avatar e faixa, nada inerte, números só reais). **4 escolhas para o fundador confirmar** no fim desse arquivo (barra lateral; nomes do menu "Visão geral"/"Frequência"/"Graduações"; rótulo em caixa-alta no destaque; laranja `#E45735`).
- **Mascote Beltinho:** kit completo em `brand/mascot/beltinho/` (manual 1.0 em PDF, paleta ASE/GPL, 14 poses em PNG transparente e SVG, pranchas, LEIA-ME); os arquivos de origem pesados (04_Blender, 06_Originais, 07_PSD) ficam só na máquina, ignorados no Git, até o fundador decidir (repositório público). WebP otimizados (14 poses, 320 e 640 px, <1 MB) em `public/brand/beltinho/`. Regras do manual: margem de 8% em volta, fala como colega de treino, pose frontal em telas pequenas; poses por situação em `DESIGN_V2.md`.
- **Próximo:** aplicar a v2 no app (tokens, barra lateral, Visão geral, Graduações, Chamada, depois o resto), com capturas comparando com as referências e revisão independente; atualizar a skill `beltflow-brand` (laranja e Beltinho) depois que o fundador aprovar.

**4. Fora do código**
- **Habblaud (19/12):** instalado **nativo no Windows** (o README suporta; sem Docker nem Ubuntu) em `C:\Users\lucas\habblaud` (v1.0.11, `npm run build`), rodando pela tarefa "Habblaud" do Agendador (no login, `conhost --headless node dist/server/index.js`, reinicia se cair), em http://localhost:4747 (`/api/health` ok, lê `.claude` e `.codex`). `portless` global com o alias `habblaud` → https://habblaud.localhost e o serviço do proxy no login; a confiança do certificado no Windows ficou com o fundador (`portless trust`; desfazer com `portless clean`). **Com o fundador:** `npm run mod:install` e `npm run codex:install` (mexem nas permissões e hooks do Claude Code e do Codex; o Claude não roda) e aprovar os hooks no `/hooks` do Codex. O Ubuntu do WSL criado no caminho ficou sem uso (remover com `wsl --unregister Ubuntu`, se o fundador quiser).
- **Personalização das academias (decisão do fundador):** a equipe BeltFlow aplica o material que a academia manda (logo, fotos); precisa de um lugar no painel da plataforma, a definir.
- **Pendências do fundador:** confirmar as 2 decisões da defesa da chamada e as 4 do design v2; regras de graduação dele; decisões antigas das Sprints 02 e 03 tomadas sem ele; inventário de dados para a parte jurídica; destino dos arquivos pesados do Beltinho.
- Página de acompanhamento: https://claude.ai/artifact/1vGeRtANjZaVVo3aGYhaWR (atualizar a cada etapa).

- **Próxima tarefa combinada: proposta de design.** O fundador mandou 10 referências (`docs/design/referencias/`, README descreve; imagens fora do Git) e pediu o app nesse estilo com as cores da BeltFlow, **usando as skills** (`beltflow-brand` + `impeccable`). Já feito: lidas as regras da marca (atenção: evitar "fundo quase preto com um único acento chamativo", ponto médio, rótulo em caixa-alta; só Manrope; Lucide; sem fotos de banco nem pessoas geradas por IA) e rodado `impeccable context` (sem PRODUCT.md nem DESIGN.md). **Falta, pela skill impeccable:** (a) init: confirmar com o fundador um PRODUCT.md (rascunho: usuários mestre/dono no computador e professor no celular no tatame; menos burocracia; "gestão feita por quem é do tatame"; princípios: chamada em segundos, elegibilidade não é aprovação, nada se perde em silêncio, cada papel vê só o que precisa); (b) perguntar quais telas a proposta mostra (sugestão: Início do dono, Chamada no celular, Ficha do aluno) e o que faria parecer errado; (c) direção fixada pelo fundador (referências + marca), modo Operate, caminho code-led (não usar geradores de imagem de conectores: podem ser de outra empresa); ler `reference/mode-operate.md` e `reference/craft-floor.md`; escrever o brief com o contrato de direção (`impeccable surface-brief write`); construir um protótipo HTML em `docs/design/proposta/` sem mexer nas telas do app; capturas desktop e celular; `impeccable detect --json`; revisor `impeccable-finish-reviewer`; mostrar ao fundador para aprovar antes de mudar o app.
- **Cópia do app para o fundador ver:** worktree em `C:/Users/lucas/AppData/Local/Temp/claude/s/075070386941/scratchpad/preview` no commit `39e47d4` (versão final da Sprint 03), servida em http://localhost:3100 só enquanto a sessão estiver aberta; numa sessão nova, religar com `npx next start -p 3100 -H 127.0.0.1` na pasta (ou remover com `git worktree remove`). Login com os usuários do CLAUDE.md.
- **Página de acompanhamento do fundador:** https://claude.ai/artifact/1vGeRtANjZaVVo3aGYhaWR (atualizada às 23:00; atualizar a cada etapa, ver memória automática `beltflow-progress-dashboard`).

- **Sprint 03 (turmas, horários, aulas e frequência): CONCLUÍDA LOCALMENTE, aguardando a aprovação do fundador.** Detalhes na seção 10A e no relatório `docs/sprints/SPRINT_03.md`. Decisão pendente que mais pesa: a defesa no banco contra a inversão de marcações (recomendação: antes do piloto, numa etapa própria).
- **Design (pedido do fundador, 18/12/2026, 23:00):** ele mandou 10 referências de painéis (em `docs/design/referencias/`, imagens fora do Git por serem de terceiros; o README descreve cada uma) e quer o app nesse estilo, com as cores da BeltFlow (Tatame azul) e o logotipo, usando as skills de construção e de design junto com a `beltflow-brand`. Combinado com ele: antes de mexer nas telas, mostrar como as referências se aplicam ao app, para aprovação.
  - O fundador aprovou o plano "como proposto" (decisões D-S3-1 a D-S3-10) e mandou continuar.
  - **Feito e commitado** (local, sem push): banco (migration, RLS, 10 RPCs, seed, pgTAP), app (Chamada, chamada da aula no celular, Turmas, ficha com Turmas e Frequência, card do início, menu), E2E, revisões de segurança e de UX com as correções, a correção do banco que deixa o financeiro só com o percentual de frequência (`88c5ed6`) e a **etapa final** (`211e010` a `b704fd2`): memória da chamada na aba com aviso no topo da academia, "Afastados", aviso de horário, "Sair" por POST nativo e as 23 correções da revisão final em 4 lentes, mais o `SubmitButton`. Números da verificação do corretor: 1120 unitários, 520 pgTAP, E2E 50 de 50 duas vezes seguidas, `db lint` sem erros, 52 mutações e 12 sabotagens pegas.
  - **Segunda revisão (Workflow `sprint03-review-of-fixes`, 17:58 a 19:45):** 24 achados confirmados, 22 corrigidos com prova por mutação e 2 para decisão (escopo do "Sair" e token válido até 1 h depois dele). Commitada em `c2929ff` a `39779a8`. Verificação do corretor: 1181 unitários, 520 pgTAP, `db lint`, 52 mutações, 12 sabotagens, `npm audit` 0 e E2E 56 de 56 duas vezes.
  - **Terceira revisão (Workflow `sprint03-review-round3`, 19:50 a 22:35; commitada de `dd9cd17` a `1c94885`):** 30 achados confirmados; 20 corrigidos com prova por mutação; teste de modelo permanente da chamada (`tests/unit/attendance-roll-model.test.ts`). O "Sair" só neste aparelho (decisão do fundador) entrou no código. Verificação do corretor: 1225 unitários, 520 pgTAP, E2E 57 (e 1 pulado por horário) duas vezes, `db lint`, 52 mutações, 12 sabotagens, `npm audit` 0. **Decisão pendente do fundador:** a defesa no banco contra a inversão de marcações (recomendação: antes do piloto, numa etapa própria; ver `docs/DECISIONS.md`).
  - **Proposta do plano da Sprint 04 (graduação) pronta e commitada (`61bb69b`):** `docs/sprints/SPRINT_04_PLAN.md`, com um resumo de uma página no topo, e a pesquisa das regras oficiais em `docs/sprints/sprint-04/research-graduation.md` (Sistema Geral de Graduação da IBJJF v3.3, junho de 2026, lido por inteiro, com fontes). Passou por três críticos (regras do projeto, domínio conferido no PDF oficial, escopo). É só proposta: nada se implementa antes da aprovação do fundador. Ele precisa aprovar a Sprint 03 e o plano, responder à D-S4-0 (recomendação: começar já, com o padrão IBJJF editável) e mandar as regras de graduação que disse ter, que prevalecem sobre a pesquisa.
  - **(Histórico) Se a sessão caísse no meio da terceira revisão:** mudanças sem commit em `src/` ou `tests/` seriam do corretor: rode `npm run check`, `npm run test:db` e `npm run test:e2e` antes de commitar. Os documentos estão quase prontos e sem commit (`DECISIONS`, `SECURITY`, `ARCHITECTURE`, `CHANGELOG` 0.4.0, `README`, `ROADMAP`, `OUTCOMES`, `docs/sprints/SPRINT_03.md` com 3 marcas ⟨…⟩ a preencher, `docs/sprints/sprint-03/ux-review.md` e `capture.mjs`).
  - **Feito no fechamento (18/12, 22:40 a 23:00):** verificação completa no `1c94885` (lint, tipos, 1225 unitários, build, 520 pgTAP, `db lint`, 52 mutações, 12 sabotagens, `npm audit` 0, `db:reset` e 57 E2E com 1 pulado por horário); 12 capturas em `docs/sprints/sprint-03/` (navegador em português); relatório e CHANGELOG com os números. **Esperando o fundador:** aprovar a Sprint 03, autorizar push e PR para `develop`, decidir a defesa no banco, aprovar o plano da Sprint 04 e responder à D-S4-0.
- **Acompanhamento para o fundador (18/12/2026, 21:50):** página privada dele, https://claude.ai/artifact/1vGeRtANjZaVVo3aGYhaWR, com o roteiro das sprints, o que falta na Sprint 03, o que depende dele, marcos e qualidade. **Atualizar a cada etapa** (dados em arquivos JSON anexados ao painel; ver a memória automática `beltflow-progress-dashboard`).
- **Cópia de visualização do app (temporária):** worktree (hoje no commit `39e47d4`) em `C:/Users/lucas/AppData/Local/Temp/claude/s/075070386941/scratchpad/preview`, com build própria, servida em http://localhost:3100 (só neste computador). Usa o mesmo Supabase local: um `db:reset` dos testes derruba a sessão e recria os dados. Remover no fim com `git worktree remove` (nada de commit lá).
- **Sprint 02 (alunos, responsáveis, professores e configurações): concluída e integrada em `develop`.**
  - O fundador autorizou o push, o PR e o merge.
  - O **PR #4** (https://github.com/vertionstack-art/beltflow/pull/4) foi mergeado em `develop` em 18/12/2026, às 10:17 de Brasília (13:17 UTC). O commit de merge é `d197d48`.
  - O CI do GitHub passou no último commit do PR (`9e2d4e8`): `app` (lint, typecheck, unitários e build) em 49 s e `database` (migrations, pgTAP e `db lint`) em 1 min 16 s.
  - **O CI do `develop` também passou depois do merge:** `app` em 51 s e `database` em 1 min 44 s.
- **As atualizações da memória feitas depois do merge** (`80a34cb`, `790871b`) estão na branch local `chore/project-memory-sync`, que é a base da `feature/sprint-03-classes`: elas entram no PR da Sprint 03.
- **Nuvem (avisos do fundador, 18/12/2026):** **nunca usar recursos de outras empresas dele** (projetos, times, contas, chaves, conectores MCP). **Todos os arquivos do projeto ficam no repositório** (nada importante só em pastas temporárias).
  - **Vercel: o fundador criou o projeto da BeltFlow, https://beltflow-theta.vercel.app/.** Conferido só pela URL pública: ele publica o `main`, que ainda só tem o kit de planejamento (raiz `/` dá 404, `/docs/PRD.md` abre). O que falta para o app rodar lá está em `docs/DEPLOYMENT.md`: Supabase próprio, as três variáveis públicas, preset Next.js e Node 24, e o app no `main` ou a produção apontada para outra branch.
  - **Supabase da BeltFlow: ainda não criado, por decisão do fundador (18/12/2026, 19:58): só depois que tudo estiver redondo.** Tudo roda no Supabase local até lá. Recomendação: criar pelo menos uma semana antes do piloto, para testar no ambiente real os e-mails e links de login, o desempenho no celular e o backup.
- **Check "Vercel" falhando** nos PRs e no `develop` (visto antes de o fundador criar o projeto `beltflow-theta`). É separado do CI do projeto, que são os dois jobs do GitHub Actions. Se o projeto abaixo não for o mesmo `beltflow-theta`, o fundador confere e desliga o que sobrar.
  - Existe um projeto `vertion-stack/beltflow` na Vercel ligado ao repositório. Cada push cria um build. Nos PRs é um **preview**. A branch de produção da Vercel não foi conferida; o padrão é `main`.
  - O build falha, provavelmente porque o projeto na Vercel não tem `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. O `src/lib/env.ts` valida essas variáveis assim que é carregado. Num teste local sem elas, o build para em "Collecting page data".
  - Os logs da Vercel não foram lidos: o conector da Vercel desta sessão não tem acesso ao time `vertion-stack` (erro 403).
  - **Decisão do fundador:** conferir de onde veio esse projeto e desligá-lo ou apagá-lo, se não for o da BeltFlow. O Claude não mexe em projetos da Vercel. Detalhes em `docs/DEPLOYMENT.md`.
  - Na manhã de 18/12, para diagnosticar o check, houve uma tentativa de ler os logs pelo conector da Vercel desta máquina: acesso negado (403), nada lido nem alterado. Esse conector e os de Supabase não serão mais usados para a BeltFlow (podem estar ligados a outra empresa).
- **Verificação final:**
  - lint 0;
  - typecheck ok;
  - build ok (23 rotas);
  - **451/451** unitários;
  - **190/190** pgTAP (também após `db:reset` limpo);
  - **18/18** E2E (desktop e celular);
  - `supabase db lint` sem erros;
  - `npm audit --omit=dev` 0.
- **Revisão de segurança feita** (4 lentes + verificação adversarial). 1 achado médio (open redirect no login, código da Sprint 01) e vários baixos. **Todos corrigidos**, e as correções foram verificadas de novo.
- **Esperando o fundador:**
  1. Revisar as decisões da Sprint 02 tomadas sem ele (seção 8, "Decisões a confirmar").
  2. Testar no celular, de preferência uma foto de retrato.
  3. Nuvem: criar o Supabase próprio da BeltFlow e configurar o projeto da Vercel (`beltflow-theta`) **depois que tudo estiver redondo** (decisão de 18/12/2026), de preferência uma semana antes do piloto (passos em `docs/DEPLOYMENT.md`); conferir o projeto `vertion-stack/beltflow`, se ele ainda existir.
  4. Confirmar as decisões da Sprint 03 tomadas sem ele (seção 8). As principais: o financeiro vê só o percentual de frequência (também no banco) e só dos últimos 30 dias; "Afastados" na chamada; abrir a chamada antes da hora só avisa.
- **Relatório completo da Sprint 02:** `docs/sprints/SPRINT_02.md`, com critérios de aceitação, números, capturas em `docs/sprints/sprint-02/`, riscos e próximos passos.
- **Frases prontas para um chat novo:**
  > "Leia o `CLAUDE.md` e o `docs/PROJECT_MEMORY.md` do projeto BeltFlow em `C:\Users\lucas\beltflow`. A Sprint 03 está em andamento na branch `feature/sprint-03-classes`: confira o `git status` e a seção 10A da memória, e continue de onde parou."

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
- **Nunca sem autorização expressa:** push, merge ou deploy.
- **Proibido sempre:** segredos no chat ou no repositório, dados reais de alunos em IA, funcionalidade fictícia, botão inerte (nem botão fadado ao erro).
- **Contas e nuvem (18/12/2026):** a BeltFlow usa só contas e projetos próprios. **Nunca** usar projetos, times, contas, chaves ou conectores de outras empresas do fundador. A Vercel da BeltFlow existe (https://beltflow-theta.vercel.app/); o Supabase ainda não: até lá, tudo é local.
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
- **Repositório:** `C:\Users\lucas\beltflow`, remoto `https://github.com/vertionstack-art/beltflow`.
  - Está **público** por decisão do fundador (D11). Tornar privado antes do piloto com dados reais.
- **Ferramentas:** Node 24.15 com npm, Docker 29 (obrigatório para o Supabase local), GitHub CLI, Python 3.14 (geradores da marca).
  - Adobe Illustrator 2027 e Photoshop 2027 instalados, automatizáveis por COM e ExtendScript.
- **Contas do GitHub CLI:**
  - Ativa: `vertionstack-art` (dona do repositório, permissão de admin).
  - `telesouttax` também está logada, mas só tem leitura no repositório. **É de outra empresa: não usar na BeltFlow.**
- **Supabase local** nas portas **55321 a 55329** (API 55321, banco 55322, Studio 55323, Mailpit 55324).
  - Já existe outro stack do fundador ("vertion_*") nas portas 54321 e 54322. **Não mexer nele.**
- **`.env.local`** existe, é ignorado pelo Git e contém só as chaves padrão do Supabase local.
- **Logins de teste**, só no seed local, todos com a senha `BeltFlow2026`:
  - `superadmin@beltflow.test`: Super Admin da plataforma.
  - Academia Demo (`/app/academia-demo`): `demo.dono@`, `demo.admin@`, `demo.professor@` e `demo.financeiro@beltflow.test`.
- **Retomar o ambiente:**
  1. `git switch feature/sprint-03-classes` (Sprint 03 em andamento; o `develop` tem a Sprint 02)
  2. `npm install` (a Sprint 02 trouxe `react-hook-form`, `@hookform/resolvers` e `sharp` explícito)
  3. `npm run db:start`
  4. `npm run db:reset` (aplica as **5** migrations e o seed de demonstração, que desde a Sprint 03 tem turmas, grade, matrículas e aulas dos últimos 10 dias)
  5. `npm run dev` (ou `npm run build` + `npm run start`, que é o que o E2E reutiliza na porta 3000)
- **Verificar:** `npm run check` (lint, typecheck, unit e build), `npm run test:db`, `npm run test:e2e` (sobe ou reaproveita o servidor na porta 3000).

## 4. Estado do Git e do GitHub
| Branch | Conteúdo | Situação |
|---|---|---|
| `main` | só o kit de planejamento (commit `539f8f4`) | branch padrão do repositório; sem proteção configurada |
| `develop` | Sprint 01 + identidade v3 + memória do projeto + **Sprint 02** (último merge `d197d48`, PR #4) | integração |
| `feature/sprint-02-students` | plano + Sprint 02 completa (ver commits abaixo) | mergeada pelo PR #4 em 18/12/2026; continua no GitHub, como as branches dos PRs anteriores |
| `feature/sprint-01-foundation`, `feature/brand-identity-v3`, `docs/project-memory` | PRs #1, #2 e #3 | mergeados em 18/12/2026 |
| `chore/project-memory-sync` | atualizações da memória feitas depois de cada merge (`80a34cb`, `790871b`: registro do merge do PR #4) | **local, sem push**; é a base da `feature/sprint-03-classes` e entra no PR da Sprint 03 |
| `feature/sprint-03-classes` | Sprint 03 em andamento (commits abaixo) | **local, sem push** |
| `feature/brand-identity-v2` | identidade v2 descartada | só local, nunca publicada (histórico) |

- **Commits da Sprint 02** (em ordem):
  - `9358fc5` plano;
  - `f650fea` banco;
  - `1f17d5b` app (WIP);
  - `ca2d627` memória na pausa;
  - `985aa45` RPC atômica de responsável;
  - `6ac0e65` validações e ações;
  - `2ed99e0` telas;
  - `ceb0a80` unitários;
  - `37cee74` E2E;
  - `bf71caf` menu e seletor de foto;
  - `4aa7071` assinatura da imagem;
  - `ab5fb63` open redirect do login;
  - `76eef66` migration de endurecimento;
  - `00df5a9` endurecimento no app;
  - `49935d2` documentação (relatório, changelog, docs, memória);
  - `ef0cf76` proposta do plano da Sprint 03;
  - `a936afd` e `9e2d4e8` registro do push, do PR, do CI e do check da Vercel;
  - merge `d197d48` no `develop`.
- **Commits da Sprint 03** (até agora, em ordem):
  - `87e5fe9` plano aprovado "como proposto" (D-S3-1 a D-S3-10);
  - `f2608b9` domínio, validações, permissões e mensagens de erro em TypeScript;
  - `52299ec` banco: migration, tipos, DATABASE.md e teste `db-mirror`;
  - `9a758fc` pgTAP 12 a 15;
  - `32c082e` seed;
  - `ed733a9` decisões de implementação e da revisão do banco.
  - `ac42234`, `ac4419b`, `3b8e6b0`, `a7bb15f` memória, SECURITY (banco), regra de contas próprias, projeto da Vercel e contratos em `docs/sprints/sprint-03/`;
  - `510b64a` núcleo do app: acesso a dados (`src/lib/data/classes.ts`, `attendance.ts`), ações do servidor, selos de status e helpers com 81 unitários;
  - `42fb910` memória; `9389358` horário da grade só vira "Não aberta" a partir do dia em que entrou na grade;
  - `77a608a` scripts: mutação do `db-mirror` e capturas da Sprint 02;
  - `71f90dd` correções da revisão no acesso a dados e nas ações; `ad643b9` menu e cabeçalho; `d81fede` Chamada, chamada da aula e card do início; `64fc3e7` Turmas; `9bd1f87` ficha do aluno; `1100853` E2E;
  - `88c5ed6` banco: o financeiro recebe só o percentual de frequência; `2d5e3ae` script de sabotagem do pgTAP; `65fb868` CI roda os dois scripts;
  - terceira revisão: `dd9cd17` "Sair" só neste aparelho, cookies apagados de verdade, Secure em HTTPS, troca de senha com sessão; `c0a484b` todo formulário guarda o que foi digitado sem conexão e página de erro única; `bfc9e66` chamada (gravação presa explicada, "Na fila", recusa tardia, mitigação da dúvida) e teste de modelo; `1c94885` E2E (gravação presa de 22 s);
  - segunda revisão: `c2929ff` "Sair" que nunca falha aberto, cookies HttpOnly e Server Actions com a própria sessão; `37baa1b` contraste do botão destrutivo; `e628c02` chamada (fila espera a gravação presa, resultado tardio, lápide do avulso, "Sem confirmação", `beforeunload` global, aviso compacto, erros nos formulários); `39779a8` E2E;
  - etapa final: `211e010` erros só com chave conhecida, `settleFormAction`, `error.tsx` da academia e `SubmitButton`; `735a9c4` "Sair" por POST nativo; `8db7f3e` id da matrícula fora da ficha; `8bc44c5` telas de turma (horário sem quebra, textos de arquivar, busca); `4dc94f6` chamada (memória da aba, aviso, dúvida, tempo-limite, "Afastados", aviso de horário, foco); `fde273c` coluna do início; `b704fd2` E2E.
- **CI** (`.github/workflows/ci.yml`): dois jobs.
  - `app`: lint, typecheck, unit e build.
  - `database`: Supabase local, migrations, pgTAP e `db lint`.
  - Passou nos PRs #1, #2 e #3.
  - No **PR #4** (Sprint 02), os dois jobs passaram nos commits `a936afd` e `9e2d4e8`, o último do PR: `app` em 49 s e `database` em 1 min 16 s.
  - No `develop`, o CI do merge (`d197d48`) **passou**: `app` em 51 s e `database` em 1 min 44 s.
- **Vercel:** o projeto da BeltFlow, criado pelo fundador, é https://beltflow-theta.vercel.app/ (publica o `main`). Antes dele, os PRs já mostravam os checks "Vercel" e "Vercel Preview Comments" de um projeto `vertion-stack/beltflow`, com builds falhando sem as variáveis públicas do Supabase (veja a seção 0).
- **Pendências no GitHub:**
  - Proteção de `main` e `develop`.
  - Dependabot e Secret scanning.
  - Decidir quando promover `develop` para `main`.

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
  - `/auth/confirm` (links de e-mail);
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
- **Cabeçalhos de segurança:** em `next.config.ts`. CSP ainda pendente.

## 6. Banco de dados
- **Migrations:**
  - `supabase/migrations/20261218000100_foundation.sql` (Sprint 01);
  - `20261219000100_students.sql` (modelo da Sprint 02);
  - `20261219000200_guardian_create_and_link.sql` (RPC atômica);
  - `20261219000300_security_hardening.sql` (revisão de segurança);
  - **`20261220000100_classes_attendance.sql` (Sprint 03, só na branch local `feature/sprint-03-classes`).**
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
  - `set_student_photo`: devolve o caminho anterior; exige caminho `academia/aluno/<uuid>.jpg` com o objeto existente; menor precisa de responsável legal;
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
- **Janela do professor (D-S3-4):** até 48 h depois do fim da aula (`private.session_window_open`, espelhada em `canEditSession`). Dono e admin sem janela.
- **Storage:** bucket **privado** `student-photos` (2 MB no bucket; o app aceita 900 KB e grava sempre JPEG de até 800 px, sem metadados).
  - Sem policy de UPDATE (não há sobrescrita).
  - INSERT só no padrão de aluno existente.
  - DELETE nunca da foto atual.
  - Leitura só por dono, admin e professor.
- **Testes:** **518 asserções pgTAP** em `supabase/tests/database/00–15`:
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
- **Sprint 01:** cadastro com confirmação de e-mail, login e recuperação de senha; o Super Admin cria a academia e o convite do dono; o dono convida a equipe e gerencia papéis; auditoria.
- **Sprint 02** (em `develop` desde 18/12/2026, PR #4):
  - **Menu da academia:** Início, Alunos, Professores, Equipe e Configurações (para dono e admin), com a seção atual marcada; no celular, numa linha com rolagem lateral.
  - **Alunos:** lista com busca sem acento e por matrícula, filtros, paginação e arquivados; cadastro e edição; ficha completa (foto, dados, status com motivo, arquivar, responsáveis, observações, histórico e ciência).
  - **Responsáveis:** vincular, cadastrar e vincular, editar com retorno à ficha, desvincular.
  - **Professores** e **Configurações**.
  - **Cada papel vê só o que pode fazer:**
    - o financeiro só lê, sem observações, fotos nem motivos;
    - o professor não arquiva, não cancela e não vincula responsável.
- **Sprint 03** (na branch `feature/sprint-03-classes`, aguardando aprovação):
  - **Menu:** ganha "Chamada" e "Turmas".
  - **Chamada:** aulas do dia e chamada da aula pelo celular, gravando a cada toque; falhas visíveis e recuperáveis, também depois de sair da chamada (aviso no topo da academia); aula extra; chamadas em aberto; "Afastados"; aviso de aula que ainda não começou.
  - **Turmas:** lista, cadastro e edição com grade semanal, página da turma com matrículas.
  - **Ficha do aluno:** "Turmas" e "Frequência" (o financeiro vê só o percentual).
  - **Início:** card "Chamadas de hoje".
  - **"Sair"** recarrega a página e pergunta antes quando há marcação de chamada não salva.
- **Ainda não existe:** graduação, financeiro, certificados, portais, site, CRM, Intelligence.

## 10A. Sprint 03: estado detalhado (quase concluída)
**Plano aprovado:** `docs/sprints/SPRINT_03_PLAN.md` ("como proposto", 18/12/2026). **Branch:** `feature/sprint-03-classes` (local), criada a partir de `chore/project-memory-sync`.

### Feito (commitado)
- **Banco:** migration `20261220000100_classes_attendance.sql` (seção 6), seed, tipos regenerados, `docs/DATABASE.md`.
- **TypeScript:** `src/lib/classes/domain.ts` (rótulos, dia da semana com 0 = domingo, `attendanceRate`, janela de 48 h, `ATTENDANCE_RATE_DAYS = 30`, datas e horas no fuso), `src/lib/validations/classes.ts` (Zod; `MIN_SESSION_DATE`), `can.manageClasses`, `manageEnrollments`, `takeAttendance`, `seeAttendanceDetails`, `seeAttendanceRate`, `canEditSession`, `canChooseAttendancePeriod`, e 17 mensagens de erro novas.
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
- **Autenticação:** `isServerAction` no proxy; `cookie-options.ts` (HttpOnly); "Sair" com reserva local e cookies `sb-*` apagados; `recordAttendanceAction(slug, sessionId, entries, userId)` com `session_changed` e `not_authenticated`.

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
- **Professor fora da janela de 48 h:** `open_session` recusa mesmo se a aula já existe; a tela não deve oferecer "Abrir chamada".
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

## 10. Sprint 02: estado detalhado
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
- **Fundador:**
  - D10: entrevista com o mestre. Pode mudar status, faixas e a regra do menor, e bloqueia a graduação (Sprint 04) e o baseline OaaS.
  - Busca no INPI e disponibilidade de domínio.
  - Orçamento dos planos pagos (D8).
  - Revisão jurídica: LGPD, dados de menores, texto de ciência (D-S2-9), autorização de imagem de menores e exclusão a pedido do titular.
- **Infraestrutura:**
  - Criar o Supabase próprio da BeltFlow (`beltflow-dev`, região São Paulo) e configurar o projeto da Vercel já criado (https://beltflow-theta.vercel.app/): variáveis, preset Next.js, Node 24 e branch de produção (`docs/DEPLOYMENT.md`). Decisão do fundador: só depois que tudo estiver redondo; de preferência uma semana antes do piloto.
  - SMTP próprio.
  - CSP.
  - Rate limiting das ações (inclui o envio de foto).
  - Proteção de branches.
  - Repositório privado antes do piloto.
- **Marca:** fotografia real com autorização de imagem; prova de bordado do patch; CMYK e Pantone na gráfica; mockups no Photoshop.
- **Prazo:** a janela do roadmap 01–07/01 cobre as Sprints 02 e 03. A 02 ficou pronta antes e já está em `develop`; a 03 (turmas e frequência) começou em 18/12/2026, com o banco pronto no mesmo dia.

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
