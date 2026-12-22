# Changelog

## Não lançado — Imagens da marca
### Corrigido
- **Favicon e ícones do app** (`favicon.ico`, `apple-icon.png` e os dois do manifest) e as 24 exportações de `brand/exports/png/`: tinham o desenho de imagem quebrada do navegador no lugar da marca. Refeitos dos SVGs oficiais. O ícone do iPhone agora tem fundo cheio, porque o iOS pinta de preto o que é transparente.
### Adicionado
- **`npm run brand:png`** (`brand/scripts/export-png.mjs`), com `--check`, e o teste `brand-exports`, que compara cada imagem com o SVG.

## Não lançado — Sprint 10b, parte 1: preparação da nuvem
### Adicionado
- **E-mails do login em português**, com a marca (`supabase/templates/`, ligados no `supabase/config.jsonc`): confirmação de cadastro, senha nova, troca de e-mail e aviso de senha trocada.
- **SQL de produção** em `supabase/production/` (agendamentos do `pg_cron` e o primeiro Super Admin), conferido por `npm run db:verify-production`.
- **`npm run cloud:preflight`** (variáveis e migrations antes de publicar, sem imprimir valores), **`npm run cloud:smoke`** (conferência da URL publicada) e **`npm run cloud:backup`** (cópia da nuvem com a contagem tirada do dump).
- **`docs/CLOUD_RUNBOOK.md`**: o roteiro do dia da subida; `docs/sprints/sprint-10/PR_MAIN.md`: o texto do PR `develop` → `main`.
### Mudado
- `backup-local`, `restore-local` e os scripts novos chamam o CLI do Supabase pelo node, sem shell; a restauração mostra só o código do erro e ignora as tabelas de versão do Auth e do Storage quando o backup não as traz.

## Não lançado — Sprint 10c: ajustes antes do piloto
### Adicionado
- **Matrícula com data retroativa** (A1): dono e admin escolhem "A partir de" ao matricular na turma (página da turma e ficha do aluno), até 30 dias para trás, para lançar aulas que já aconteceram. O professor continua matriculando a partir de hoje. Nas chamadas já fechadas do período, o aluno aparece sem marcação; nenhuma falta é gravada sozinha.
- **Atalho "Mensalidades"** (A6) no destaque da Visão geral do financeiro, ao lado do aviso urgente: registrar um pagamento volta a 4 toques.
### Mudado
- **Um Beltinho só** no Início do portal (A5): sai o Beltinho em Guarda do cartão da mensalidade.
- `enroll_student` ganhou o argumento opcional `p_starts_on` (migration `20261231000300_enrollment_backdate.sql`); a chamada de dois argumentos continua igual.
### Testes
- pgTAP 46, sabotagens S615 a S623, mutações M80 a M83, unitário `enrollment-backdate`, E2E da matrícula retroativa, do Beltinho do portal e dos 4 toques do financeiro.

## Não lançado — Sprint 10a: pronto para o piloto
### Adicionado
- **Importar planilha de alunos** (`/app/<slug>/students/import`, dono e admin): modelo CSV, ligação de colunas, prévia linha por linha (faixa, grau, situação, responsável, repetidos, erros), gravação numa transação só e resultado em CSV. O arquivo não é guardado.
- **Exportar os dados da academia** (`/app/<slug>/settings/export`, só o dono, também na suspensa): ZIP com os CSVs e o `LEIAME.txt`, valores em reais e datas `dd/mm/aaaa`, 3 por hora.
- **Primeiros passos** no início para dono e admin de uma academia nova.
- **Fale com a BeltFlow** no menu do app e **Plataforma → Mensagens** (`/platform/messages`).
- **Código do erro** nas telas de erro e no log do servidor (`src/instrumentation.ts`).
- **Operação:** `scripts/backup-local.mjs` e `scripts/restore-local.mjs`, `docs/OPERATIONS.md`, `docs/PILOT_TRAINING.md`.
- **Banco:** `student_imports`, `data_exports`, `onboarding_dismissals`, `support_messages`, `private.action_rate_limits`; migrations `20261231000100` e `000200`; seed com a Academia Começo (`nova.dono@beltflow.test`).
### Mudado
- Todo o app é renderizado na hora (`force-dynamic`), por causa do nonce da CSP; o Zod roda sem eval no navegador (`src/instrumentation-client.ts`).
- O limite de corpo das Server Actions passou de 1 MB para 3 MB (importação).
- `create_invitation` e `create_portal_invitation` ganharam limite de 30 convites por hora por academia.
### Segurança
- **CSP** com nonce por requisição e `strict-dynamic`; o modo de relatório não vale na produção da Vercel.
- **Limite de tentativas** no banco; leitor de CSV com teto de tamanho, linhas e colunas; CSV exportado protegido contra fórmula; exportação só pelo dono, por POST do próprio site, sem fotos, tokens nem IP.
### Testes
- pgTAP 42 a 45 (e o 40 com as exceções novas), sabotagens S541 em diante, mutações M62 em diante, `supabase/tests/perf/student_import.mjs` e `data_export.mjs`, E2E `pilot` e `pilot-mobile`, e o fixture que falha qualquer spec com violação de CSP. Relatório: `docs/sprints/SPRINT_10A.md`.

## Não lançado — Sprint 09a: assinaturas da BeltFlow com cobrança manual (integrada em `develop` pelo PR #17, 20/12/2026)
### Adicionado
- **Planos** Belt Start, Pro e Elite (R$ 79,90 / 149,90 / 299,90; 50 / 200 / 500 alunos ativos), versionados; a assinatura guarda o preço contratado.
- **Situação da academia:** piloto, em teste (14 dias), em dia, atrasada (calculada, carência de 5 dias), suspensa e encerrada, com histórico imutável.
- **Plataforma:** `/platform/academies` (receita mensal contratada, recebido no mês, em aberto, testes acabando, filtros e "Gerar faturas do mês" com prévia), `/platform/academies/<slug>/subscription` (plano, teste, desconto, vencimento, faturas, pagamentos parciais, suspender, reativar, encerrar), `/platform/plans` e `/platform/billing-settings`.
- **Dono:** Configurações → Assinatura (plano, situação, uso do limite, faturas, em aberto e "Como pagar"); faixa de aviso no topo do app.
- **Banco:** `platform_plans`, `platform_subscriptions`, `platform_invoices`, `platform_payments`, `platform_subscription_events`, `platform_settings`; migrations `20261230000100` a `000300`.
### Mudado
- **Academia suspensa ou encerrada fica somente leitura:** o banco recusa toda gravação (`academy_suspended`) e o app troca os botões que gravam pelo aviso. Os pedidos de titular da LGPD continuam.
- `create_academy` cria a assinatura em teste; as academias que já existiam entram como piloto.
### Segurança
- Guarda de escrita em todas as portas, verificado por teste de catálogo; cobrança só pela plataforma; o dono lê só a própria assinatura; plataforma sem dado de aluno; nenhum gateway nem botão "Pagar".
### Testes
- pgTAP 39, 40 e 41, sabotagens S459 em diante, mutações M39 em diante, `supabase/tests/perf/platform_overview.mjs` e `billing_concurrency.mjs`, E2E `billing` e `billing-mobile`. Relatório: `docs/sprints/SPRINT_09A.md`.

## Não lançado — Sprint 08b: campeonatos
### Adicionado
- **Campeonatos** (`/app/<slug>/championships`): catálogo BeltFlow e eventos da academia, filtros, aviso "Confira sempre no site oficial", "Conferido em", ficha do evento com link oficial, inscrição por categoria, resultados e **quadro de medalhas** por ano.
- **Plataforma:** catálogo em `/platform/championships` (só a equipe BeltFlow escreve).
- **Ficha do aluno** e **portal** (aluno adulto e responsável conferido): histórico de campeonatos.
- **Resultados (08a):** a lista de prova leva à ficha do aluno.
- **Banco:** `championships`, `competition_entries`, `competition_results` e 15 funções. Migrations `20261229000100` a `000300`.
### Corrigido
- "Novo interessado" e "Agendar aula" (07b) mantêm as escolhas depois de um erro.
### Segurança
- Nada de peso medido (só o nome da categoria; kg, quilo e lb recusados com normalização NFKC); link oficial só `https://`, nunca buscado pelo servidor; evento arquivado sem link; financeiro e portal sem leitura direta do catálogo.
### Testes
- pgTAP 36 e 38, sabotagens S348 a S458, mutações M01 a M38, E2E `championships` e `championships-mobile`. Relatório: `docs/sprints/SPRINT_08B.md`.

## Não lançado — Sprint 08a: ações e resultados
### Adicionado
- **Ações** (`/app/<slug>/actions`): avisos de aluno sem treinar (7 dias) e possível abandono (15), mensalidade vencida há 3 dias, interessado novo sem contato há 24 h, aluno que cumpre os critérios para avaliação, certificado pendente há 7 dias e turma abaixo de 50% em 4 semanas. Grupos por urgência, último contato no cartão, "Registrar contato", menu "Mais" (Ligar, Ver a ficha, Lembrar depois, Dispensar, Histórico) e página do aviso com histórico.
- **Mensagens** só pelo WhatsApp ou telefone do aparelho, com "Mandou a mensagem?" para registrar; menor recebe pelo responsável; "Não contatar pelo app" na ficha; textos do aluno e do responsável editáveis em Configurações → Ações.
- **Resultados** (`/app/<slug>/results`): indicadores do mês contra "Antes do BeltFlow", "Como é calculado" e lista de prova com os registros e totais de cada número.
- **Integrações:** destaque do aviso mais urgente na Visão geral, contador no menu, avisos na ficha do aluno e do interessado.
- **Banco:** `alert_settings`, `alerts`, `alert_events`, `message_templates`, `contact_opt_out`; rodadas leve, de elegibilidade (diária) e noturna; `academy_results` e `academy_results_rows`; `purge_old_alerts` (13 meses). Migrations `20261228000100` a `000400`.
### Segurança
- Cada papel vê só os seus avisos (professor só de alunos com matrícula vigente nas turmas dele); as funções de um aviso recebem a academia da URL; notas de interessado somem com a exclusão e a anonimização; `alert_events` só aceita acréscimo.
### Testes
- pgTAP 34, 35 e 37, sabotagens S247 a S347, mutações K01 a K31, desempenho `supabase/tests/perf/actions_refresh.mjs`, E2E `actions` e `actions-mobile`. Relatório: `docs/sprints/SPRINT_08A.md`.

## Não lançado — Sprint 07b: site da academia e CRM de interessados
### Adicionado
- **Site da academia** (`/a/<slug>`): logo ou iniciais, chamada, "Agendar aula experimental", horários por dia, endereço e contatos, aviso de privacidade provisório, `/obrigado` e 404 próprio. Sem cookies, sem cache, renderizado a cada visita; o anônimo só executa `public_site`.
- **Formulário de aula experimental:** rota do servidor (`/a/<slug>/interesse`) com origem, só POST, 16 KB, Zod estrito, honeypot, tempo mínimo assinado, limites por IP em HMAC (IPv6 por /64 e /48) e quarentena acima de 200 pedidos por dia; funciona sem JavaScript.
- **CRM** (`/app/<slug>/leads`): etapas em pílulas, "Aulas experimentais de hoje", "Registrar contato" em 2 toques, "Ligar" e "Abrir WhatsApp", ficha com linha do tempo e ação laranja por etapa, "Virou aluno" (criança: aluno, responsável e vínculo na mesma transação), "Excluir dados" e quarentena (dono).
- **Configurações → Site:** prévia com os componentes do site, link com "Copiar", publicar e despublicar, turmas no site. **Plataforma:** editor do texto e do logo pela equipe BeltFlow.
- **Banco:** `leads`, `lead_events`, `academy_sites`, `public_rate_limits`, bucket `site-assets`, auditoria mascarada e anonimização em 180 dias. Migrations `20261227000100` a `000500`.
### Segurança
- A chave de serviço aparece num único arquivo (`src/lib/public/lead-intake.ts`, teste estático) e só chama `submit_public_lead`. Corpo e IP nunca vão para log; spam não entra na auditoria; textos recusam caracteres invisíveis.
### Testes
- pgTAP 31 a 33, sabotagens S165 a S246, mutações L01 a L18, E2E `site`, `leads` e `site-mobile`. Relatório: `docs/sprints/SPRINT_07B.md`.

## Não lançado — Sprint 07a: portais do aluno e do responsável
### Adicionado
- **Portal** (`/portal`): o aluno adulto e o responsável legal conferido de um menor veem a faixa e o tempo nela, a frequência recente, as mensalidades (sem pagamento pelo app), os certificados em PDF e os horários. Pílulas no topo, seletor "Acompanhando:" para quem tem mais de um filho, Beltinho, mobile primeiro.
- **Convite do portal** (`/invite/portal/<token>`): a equipe convida pela ficha do aluno adulto ou do responsável; o link é de uso único, vale 7 dias e só funciona com a conta do e-mail do cadastro, confirmado. Termos provisórios aceitos e registrados com a versão.
- **Equipe:** "Acesso ao portal" nas fichas (convidar, copiar link e mensagem, revogar), "Confirmar vínculo" do responsável (conferência presencial), filtro "Acesso ao portal" na lista de alunos; o histórico de alterações (06b) no visual v2.
- **Banco:** `portal_invitations`, conferência do vínculo em `student_guardians`, `private.portal_can_see_student` e as RPCs da equipe, do convite e do portal. Migrations `20261226000100` a `000300`.
### Segurança
- Nenhum menor de 18 anos tem conta; o acesso do responsável acaba aos 18. Ninguém confere o próprio vínculo (nem antes de ligar a conta); quem criou o convite não o aceita; trocar o e-mail do cadastro desliga a conta; revogar corta na hora. Quem é aluno ou responsável (também o professor que é pai) não aprova graduação nem emite certificado para si ou para o filho.
### Testes
- pgTAP 29 e 30 (215 asserções), sabotagens S107 a S164, mutações P01 a P10, E2E `portal.spec.ts` e `portal-mobile.spec.ts`. Relatório: `docs/sprints/SPRINT_07A.md`.

## Não lançado — Design v2 (referências do fundador e o Beltinho)
### Alterado
- **Todas as telas no v2** (Alunos, Turmas, Frequência e chamada, Graduações, Certificados, Financeiro e Planos, Configurações, Professores, Equipe, plataforma, conta, telas de entrada e páginas de erro): título grande com no máximo uma ação laranja, cartão de destaque com o Beltinho na pose do assunto, listas leves com avatar e faixa desenhada (ponteira e graus) igual em todo o app, botões em pílula, "Chamada em dia" em laranja. Relatório: `docs/sprints/DESIGN_V2_REPORT.md`.
- **Moldura do app:** barra lateral branca com o logotipo, o cartão da academia, os grupos Academia, Ferramentas e Configurações e, no rodapé, a conta e o "Sair". Item ativo em pílula azul-marinho. No celular, cabeçalho compacto e o menu numa folha. Rótulos novos: "Visão geral", "Frequência", "Graduações"; "Certificados" entra no menu. As rotas não mudaram.
- **Visão geral:** título grande, "Novo aluno" em laranja, cartão de destaque com a saudação, a data e a ação do momento (com o Beltinho), "Agenda de hoje" com o professor de cada aula, e os indicadores no novo cartão (ícone, rótulo e número grande), com os mesmos dados de antes.
- **Tokens:** cartões de 24 px com sombra suave, laranja #E45735 na ação principal, tons suaves dos ícones.
### Adicionado
- Componentes `PageHeader`, `ActionLink`, `HighlightCard`, `HighlightLink`, `StatCard`, `Beltinho`, `Sheet` e `AppShell` (ver `docs/design/DESIGN_V2.md`).
### Testes
- Unitários novos de contraste do v2, saudação e cartão de destaque; E2E atualizados para o menu novo (119 passando e 1 pulado na suíte toda; o único que falhou foi corrigido e passou ao rodar de novo o arquivo dele).

## Não lançado — Sprint 06b: histórico de alterações
### Adicionado
- **Histórico de alterações** (Configurações → Histórico de alterações, `/settings/history`), **só para o dono**: linha do tempo por dia com quem, quando, a ação ("registrou um pagamento", "anulou uma graduação") e o que mudou; filtros de período (padrão: 30 dias; até 1 ano), pessoa e tipo; "Carregar mais"; estado vazio; no celular, os filtros numa folha.
- **Banco:** RPCs `audit_feed` e `audit_actors`, o mapa de campos com negação por padrão e o índice `(academy_id, actor_id, created_at desc)`. Migration `20261225000100`.
### Segurança
- O `audit_logs` deixou de ser lido direto pela API (antes, dono e admin liam as linhas inteiras, com observações, motivos e e-mails). Campos sensíveis aparecem só como "alterado". Quem é de fora da academia aparece como "Equipe BeltFlow".
### Testes
- pgTAP 28 (72 asserções), sabotagens S82 a S106, mutações A01 a A11, teste estático do mapa, script de desempenho (~9 ms com 100 mil linhas; meta 300 ms) e E2E `audit.spec.ts`. Relatório: `docs/sprints/SPRINT_06B.md`.

## Não lançado — Sprint 06a: certificados
### Adicionado
- **Certificado de graduação em PDF:** emitir, baixar e cancelar com motivo pela ficha do aluno. Na Graduação → Certificados, a emissão e a impressão em lote por data. O PDF é gerado na hora, a partir da cópia dos dados do dia, e sai em A4 deitado com fontes embutidas e texto pesquisável.
- **3 modelos (Clássico, Moderno e Minimalista):** o dono escolhe e edita título, texto com campos e prévia ao vivo, linhagem, até 2 assinaturas extras, cor da paleta da marca e logo, com a prévia em PDF. O admin vê a prévia.
- **Plataforma:** interruptor "Certificado também nos graus" por academia.
- **Banco:** `certificate_settings` (versões), `certificate_counters`, `certificates` (imutável), `academies.degree_certificates`, 6 RPCs, a cascata no `void_graduation`, o bucket privado `academy-assets` e o seed sintético. Migrations `20261224000100` a `20261224000500`.
### Segurança
- O logo é limitado a 2000 × 2000 pixels e o PNG entrelaçado é recusado, no envio e antes de desenhar ("decompression bomb").
- Revisão do banco: lote do dia sem certificado em graduação anulada, TRUNCATE bloqueado, ninguém emite o próprio certificado, número repetido com chave própria.
### Testes
- 1914 unitários, 1378 asserções pgTAP (arquivos 26 e 27), 130 mutações e 81 sabotagens, todas pegas, scripts de concorrência e E2E. Relatório: `docs/sprints/SPRINT_06A.md`.

## Não lançado — Sprint 05: mensalidades e painel da academia
### Adicionado
- **Financeiro (`/finance`):** mês, resumo (previsto, recebido, a receber, vencido e inadimplência com a fórmula), filtros, busca por nome ou matrícula, lista com a situação em ícone e texto, registrar pagamento (inteiro ou parcial) numa folha no celular, cancelar com motivo e gerar as mensalidades do mês com a contagem antes.
- **Planos (`/finance/plans`):** criar, editar, arquivar e desarquivar; vencimento padrão da academia.
- **Ficha do aluno:** seção "Mensalidades" com o plano atual, totais, últimas mensalidades com pagamentos e estornos e planos anteriores; ligar, trocar e encerrar o plano (desconto percentual, fixo ou bolsa, vencimento próprio), registrar pagamento e estornar com motivo.
- **Início:** "Painel da academia" para dono, admin e financeiro (Mensalidades, Alunos e Frequência média, cada número com a fonte e o período; o financeiro vê só o percentual da frequência). Item "Financeiro" no menu.
- **Banco:** 4 tabelas (`membership_plans`, `student_subscriptions`, `invoices`, `payments`), 10 RPCs, `academy_attendance_rate`, pagamentos imutáveis com estorno, auditoria e seed sintético. Migrations `20261223000100` a `20261223000400`.
### Segurança
- Uma mensalidade por aluno e mês, sem assinaturas sobrepostas; a geração não trava mais a academia inteira (revisão do banco, H1 e H2).
- Pagamento idempotente pelo id do envio do formulário; totais do aluno lidos por inteiro (revisão da camada do app).
### Testes
- 1659 unitários, 1116 asserções pgTAP (arquivos 21 a 24), 106 mutações e 42 sabotagens, todas pegas, e E2E com 107 passando e 1 pulado, duas vezes. Relatório: `docs/sprints/SPRINT_05.md`.

## Não lançado — Defesa no banco contra a inversão de marcações da chamada
### Alterado
- **Chamada:** uma marcação antiga que chega atrasada nunca passa por cima de uma nova da mesma aba. Uma conexão presa não trava mais as marcações seguintes, e recarregar a página não perde o que estava na fila.
- **Marcações** passam a ir por uma rota própria (`POST /app/[slug]/attendance/[sessionId]/marks`), com conferência de origem, só JSON e corpo até 128 KB.
- **Banco:** tabela técnica `attendance_mark_clock` e `record_attendance` com `tab_id` e `seq` por marcação. Outra conta na mesma aba é recusada. Migration `20261222000100`.
### Segurança
- O "Sair" apaga o que a chamada guardou na aba (SEC-AO-01). Limite de 128 KB no corpo da rota (SEC-AO-02).
### Testes
- 1454 unitários, 990 asserções pgTAP, 31 sabotagens e 99 mutações, todas pegas. E2E 84 passaram e 1 pulado duas vezes. Relatório: `docs/sprints/ATTENDANCE_ORDERING.md`.

## 0.5.0 — 2026-12-19 — Sprint 04: graduação
### Adicionado
- **Graduação (`/graduation`):** cinco listas ("Passagem para o adulto", "Prontos para avaliação", "Próximos", "Sem critério definido" e "Faixa a confirmar"), com filtro de trilha e busca; um cartão por aluno com a faixa atual, os passos e cada critério com a origem (IBJJF ou academia). Elegibilidade não é aprovação: o app mostra quem está pronto; quem gradua é o mestre.
- **Aprovar graduação** (dono e professores com "Aprova graduações"): destino já no próximo passo, data (a situação é recalculada nessa data), exceções oficiais que valem para o passo, observação, justificativa e selos separados ("Fora da regra da IBJJF", "Fora do critério da academia"), avisos do aprovador e confirmação.
- **Confirmar faixa atual:** o ponto de partida do histórico, com a faixa declarada já preenchida; a declarada trava na primeira confirmação.
- **Ficha do aluno:** seção "Graduação" com a faixa atual, os passos, o histórico com quem aprovou e os selos, e "Anular" só no passo mais recente, com motivo.
- **Critérios de graduação:** abas Infantil e Adulto, regra oficial só para leitura e critérios da academia editáveis pelo dono, com as sugestões da IBJJF (trimestral e quadrimestral).
- **Equipe:** "Aprova graduações" com interruptor para o dono; aviso quando falta a ficha de professor com faixa.
- **Lista de alunos, cabeçalho da ficha e início:** faixa atual (ou a declarada, com o rótulo "declarada"); card "Graduação" no início e item no menu.
- **Banco:** 4 tabelas (`belt_systems`, `belt_levels`, `graduations`, `student_ranks`), regras oficiais da IBJJF v3.3 em tabela privada, 7 RPCs, histórico imutável, trigger do aprovador e seed com o login `demo.aprovador@beltflow.test`. Migrations `20261221000100` a `20261221000500`.
### Segurança
- Só o dono altera a ficha de professor de quem aprova graduação (S4-SEC-01).
### Desempenho
- Elegibilidade de 500 alunos com 20 mil presenças em cerca de 190 ms no banco local (eram 4,3 s na primeira versão).
### Testes
- 1399 unitários, 966 asserções pgTAP (446 novas), 83 E2E (26 novos da graduação, computador e celular), 99 mutações e 28 sabotagens, todas pegas. Relatório: `docs/sprints/SPRINT_04.md`.

## 0.4.0 — 2026-12-18 — Sprint 03: turmas, horários, aulas e frequência
### Adicionado
- **Chamada (`/attendance`):**
  - as aulas do dia no fuso da academia, da grade e extras, cada uma com status e a ação certa (abrir, continuar, ver ou corrigir);
  - "Chamadas em aberto" dos 7 dias anteriores, "Aula extra" e consulta dos últimos 30 dias.
- **Chamada da aula, pensada para o celular:**
  - Presente, Falta e Justificada com 56 px, gravando a cada toque, sem recarregar a página;
  - "Marcar todos presentes" (ou "Marcar restantes", que nunca passa por cima de marcação não salva), contagens ao vivo, matrícula em cada linha, menor e experimental sinalizados, "Afastados" à parte e inclusão de avulso;
  - fechar com confirmação (quem ficou sem marcação leva falta), cancelar com motivo e trocar o professor da aula;
  - falha de gravação visível e recuperável: "Não salvo: Falta.", "Tentar de novo", "Tentar todas" e aviso no topo da academia se a falha acontecer depois de sair da chamada (também pelo voltar do navegador), com o link de volta;
  - gravação sem resposta (conexão caída, 20 s sem resposta) deixa a linha em dúvida ("Sem confirmação: Falta.") até o banco confirmar, porque a marcação pode ter sido gravada; a fila espera a gravação presa, e uma marcação antiga nunca vence uma nova;
  - formulários da chamada sem conexão mostram o erro e mantêm a chamada na tela; o foco vai para o próximo controle depois de "Tentar de novo", "Tentar todas" e "Marcar todos";
  - janela de 48 h do professor, com aviso; dono e admin corrigem sem prazo;
  - aviso de aula que ainda não começou ("Esta aula começa às 19:00.") e, ao fechar antes do fim, de aula que ainda não terminou, sem bloquear.
- **Turmas:** lista e arquivadas; cadastro e edição com a grade semanal (React Hook Form); página da turma com matrículas, busca com aviso de faixa etária, grade e últimas aulas.
- **Ficha do aluno:** seções "Turmas" (matricular e remover) e "Frequência" (percentual dos últimos 30 dias, contagens e últimas aulas para a equipe; só o percentual para o financeiro).
- **Início e menu:** card "Chamadas de hoje", com os outros cards numa coluna ao lado no computador, e os itens "Chamada" e "Turmas".
- **Banco:**
  - 5 tabelas (`classes`, `class_schedules`, `class_enrollments`, `class_sessions` e `attendance`) com RLS, grants explícitos, FKs compostas e auditoria;
  - 10 RPCs, com abertura de aula idempotente, registro único por aluno e aula e falta gravada ao fechar;
  - migration `20261220000100`; seed com 3 turmas, grade, matrículas, 18 aulas e 161 presenças fictícias.
- **Testes:** 1225 unitários (774 novos, inclusive um teste de modelo da chamada), 520 asserções pgTAP (330 novas) e 58 E2E (40 novos, desktop e celular; o do aviso de aula que ainda não começou só roda antes das 22:30).
- **Scripts de verificação:** `scripts/db-mirror-mutations.mjs` (52 mutações, todas pegas) e `scripts/pgtap-sabotage.mjs` (12 sabotagens, todas pegas), também no CI. Os scripts das capturas das Sprints 02 e 03 também estão no repositório.
- **Documentação:** relatório `docs/sprints/SPRINT_03.md` com capturas, contratos da sprint, revisão de UX, decisões de implementação e das revisões, DATABASE e SECURITY atualizados.

### Segurança
- Revisão adversarial do banco: 1 achado médio (o financeiro remontava a chamada pelo resumo) e 5 baixos ou informativos, todos corrigidos com teste.
- Revisão de segurança do app: 3 achados baixos e 5 informativos, corrigidos ou aceitos e documentados; toda ação confere o id contra a academia da URL antes da RPC.
- O financeiro recebe só o percentual de frequência também no banco (D-S3-10).
- Revisão final em 4 lentes (chamada, segurança, páginas e testes): 23 achados, todos confirmados por verificadores independentes e corrigidos com teste. Entre eles: "Sair" é um POST nativo para `/auth/sign-out`, que confere a origem e recarrega a página (a marcação não salva de um usuário nunca passa para quem entra depois na mesma aba); só chaves de erro conhecidas chegam ao navegador; o id da matrícula não vai mais à ficha do aluno.
- Segunda revisão das correções, em 3 lentes: 24 achados confirmados, 22 corrigidos com prova por mutação e 2 para decisão. "Sair" nunca falha aberto (com o servidor de autenticação fora, a sessão sai deste aparelho mesmo assim); cookies de sessão HttpOnly; o proxy não redireciona Server Actions e cada ação exige a própria sessão; a gravação da chamada recusa outra conta conectada na mesma aba.
- Terceira revisão, com um teste de modelo de milhões de passos sobre a chamada: 30 achados confirmados, 20 corrigidos com prova por mutação. "Sair" encerra só a sessão deste aparelho (decisão do fundador), apaga os cookies de verdade e espera no máximo 3 s pelo servidor de autenticação; cookies de sessão Secure em HTTPS; a troca de senha exige sessão. Fica para decisão do fundador a defesa no banco contra a inversão de marcações.

### Alterado
- Menu, botões do cabeçalho e logotipo com 44 px de altura; página de não encontrado dentro da academia, com o menu.
- `getAcademySettings` lança erro quando a leitura falha, em vez de usar o fuso de São Paulo em silêncio.
- Erro inesperado numa página da academia troca só o conteúdo (cabeçalho, menu e aviso ficam), com "Tentar de novo".
- Horários ("10:00–11:00") nunca quebram no travessão; textos de arquivar turma dizem que as aulas já abertas continuam na Chamada.
- `SubmitButton` não destrava durante o envio quando recebe `disabled={false}`.
- "Tentar de novo" (e "Tente de novo") com o mesmo ícone em todo o app; botão destrutivo com contraste de pelo menos 4,5:1 também no hover.
- Recarregar ou fechar a aba pergunta antes em qualquer página quando há marcação de chamada não salva; o aviso do topo da academia mostra até 3 marcações por chamada.
- Todo formulário do app, sem conexão, mostra o erro nele mesmo e guarda o que foi digitado (nunca a senha); as páginas de erro dizem o mesmo, com "Tentar de novo" e "Voltar ao início".
- Gravação presa na chamada: a tela explica a espera, as marcações seguintes aparecem "Na fila", e fechar a chamada espera com o motivo.

## 0.3.0 — 2026-12-18 — Sprint 02: alunos, responsáveis, professores e configurações
### Adicionado
- **Alunos:**
  - lista com busca sem acento (também por matrícula), filtros de status, paginação e arquivados;
  - cadastro e edição com React Hook Form, aviso de menor, faixa e grau declarados e registro de ciência de uso dos dados;
  - ficha completa: foto, dados, status com motivo, arquivar, responsáveis, observações privadas, histórico e ciência.
- **Responsáveis:** vincular existente, cadastrar e vincular numa transação só, editar com retorno à ficha e desvincular (o único responsável legal de um menor ativo fica travado, com explicação).
- **Professores:** lista, cadastro, edição, ativo ou inativo, e ligação ao acesso de um membro da equipe.
- **Configurações da academia:** nome, fuso horário (16 fusos do Brasil), telefone, cidade e UF.
- **Início:** card "Alunos ativos", com os experimentais, e o atalho "Cadastrar aluno".
- **Banco:**
  - 8 tabelas novas com RLS, enums de status, parentesco e faixas, busca com `unaccent` e `pg_trgm`;
  - 14 RPCs, matrícula sequencial e histórico de status imutável;
  - bucket privado de fotos com policies por papel;
  - migrations `20261219000100`, `20261219000200` e `20261219000300`.
- **Componentes:** `PhoneField` (máscara BR), `TextareaField`, `Textarea`; menu da academia com a seção atual marcada e, no celular, numa linha com rolagem lateral.
- **Testes:** 451 unitários (407 novos), 190 asserções pgTAP (134 novas) e 18 E2E (12 novos), com sabotagens comprovadas.
- **Documentação:** relatório `docs/sprints/SPRINT_02.md` com capturas, decisões D-S2-1 a D-S2-9, ADR-0009, decisões de implementação e da revisão de segurança, DATABASE e SECURITY atualizados.

### Segurança
- Revisão em 4 lentes com verificação adversarial. Corrigidos:
  - open redirect no `next` do login (Sprint 01);
  - motivo do status só para a equipe;
  - foto com caminho estrito, sem sobrescrita, regravada no servidor (sem EXIF/GPS) e só com responsável legal para menores;
  - injeção em `mailto:`;
  - CHECKs mais estritos;
  - professor só ligado a acessos de equipe.
- O arquivo de foto é conferido pela assinatura dos bytes, não pelo tipo informado.

### Alterado
- `<select>` nativo com o visual dos campos de texto; caixa de marcação com área de toque de 44 px; página de Equipe no mesmo padrão de cabeçalho.
- `sharp` vira dependência explícita (já vinha com o Next).
- Telefones fictícios do seed passam para o DDD 20, não atribuído no Brasil.

## 0.2.0 — 2026-12-18 — Identidade visual v3
### Adicionado
- Identidade v3 do zero: brief, filosofia visual, lettering próprio "beltflow", símbolo "fl", ícones de app, favicon, patches, grafismo "linha de fluxo", templates e tokens.
- Manual de marca v3 (PDF, 12 páginas).
- Exportações pelo Adobe Illustrator: 21 arquivos `.ai` e 21 PDFs vetoriais. PNGs de 16 a 2400 px.
- Prancha de conceitos (3 rotas, 4 temas) como registro da decisão.
- Skill do projeto `beltflow-brand` (logo, cores, tipografia, voz, imagem e movimento).
- App:
  - tema "Tatame azul" claro e escuro;
  - fonte Manrope;
  - logotipo oficial;
  - `favicon.ico`, `icon.svg`, `apple-icon.png` e `manifest`;
  - landing nova;
  - tokens de faixa e de estado;
  - `prefers-reduced-motion` global.

## 0.1.0 — 2026-12-18 — Sprint 01: Fundação
### Adicionado
- Aplicação Next.js 16 (App Router, TypeScript strict, Tailwind 4, shadcn/ui) com identidade BeltFlow (claro/escuro, Space Grotesk + Inter, contraste AA).
- Autenticação por e-mail e senha: cadastro com confirmação, login, logout, recuperação e troca de senha.
- Modelo multi-tenant: `profiles`, `academies`, `academy_memberships`, `academy_invitations`, `platform_admins`, `audit_logs`, com RLS em todas as tabelas e escrita sensível só por funções SQL.
- Área do Super Admin para criar academia e gerar convite do dono (piloto sem autocadastro).
- Convites por link de uso único (hash SHA-256, 7 dias, preso ao e-mail confirmado); aceite, revogação.
- Gestão de equipe: listar membros, alterar papel, remover membro, convites pendentes.
- Auditoria automática de academias, vínculos, convites e Super Admins.
- Testes: 56 asserções pgTAP (RLS, isolamento, papéis, convites), 44 testes unitários (Vitest), 6 testes E2E (Playwright, desktop e celular).
- CI no GitHub Actions (lint, typecheck, unit, build, pgTAP, db lint).
- Documentação: DECISIONS (D1–D11, ADR-0001 a 0007), DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, relatório da sprint.

### Segurança
- Cabeçalhos HTTP de segurança; proteção contra open redirect; mensagens sem enumeração de contas; privilégios padrão revogados para tabelas futuras.

## 0.0.1 — 2026-12-17
- Kit de planejamento inicial BeltFlow.
- PRD, negócio, outcomes, arquitetura, banco, segurança, design, roadmap, piloto e instruções Claude.
- Nenhum código de aplicação implementado ou testado.
