# Sprint 08 — Plano: ações da academia (08a) e campeonatos (08b)

**Status:** **aprovado pelo fundador em 20/12/2026, como está**: a divisão (08a primeiro) e todas as decisões da seção 11 com a recomendação.
**Base:** `develop` em `fc6a1ac` (Sprints 01 a 07b integradas). Branches: `feature/sprint-08a-actions` e depois `feature/sprint-08b-championships`.
**Aceite do roadmap:** "alertas deduplicados, métricas verificáveis, links oficiais".
- **PRD:** Intelligence = "Alertas, ações e relatórios de impacto"; Championships = "Calendário por local/federação, links oficiais, equipes, categorias, resultados, medalhas".
- **OUTCOMES:** "Prazos configuráveis, regras determinísticas primeiro. Registrar sinal, ação, responsável, data, status, resultado e evidência. Deduplicar alertas, permitir silenciar e respeitar consentimentos. Não enviar mensagens externas automaticamente".
- **ARCHITECTURE:** "Campeonatos: cadastro manual e links oficiais primeiro […] Não presumir APIs".
- **Calendário:** o ROADMAP põe esta sprint em 16/02 a 02/03, depois do piloto. Fazer agora adianta o trabalho; a calibração dos prazos com o mestre (D10) fica para o piloto.

## Resumo para o fundador (uma página)
- **Proposta: dividir em duas entregas**, cada uma com relatório e PR, como a 06 e a 07:
  - **08a, "Ações":** todo dia o app olha os dados da academia e monta uma **lista do que fazer**. Exemplos: "Bruno não treina há 8 dias: mande uma mensagem"; "A mensalidade da Carla venceu há 5 dias"; "Interessado sem contato há 1 dia"; "Ana está pronta para avaliação: o mestre revisa"; "Certificado da graduação de sábado ainda não emitido". Cada item tem um botão que resolve, mostra o que foi feito e é registrado. Um aviso igual nunca aparece duas vezes. Quando o aluno volta a treinar ou paga, o aviso se fecha sozinho, com a prova.
  - **A página "Resultados"** mostra, mês a mês, os números do OaaS: frequência, inadimplência, conversão de interessados, retenção e reengajamento. Cada número abre a lista de registros que o formam, para qualquer um conferir. Os números são observações; nenhum diz que a ação causou o resultado.
  - **08b, "Campeonatos":** um calendário de campeonatos com o **link oficial** de cada um, cadastrado à mão pela equipe BeltFlow (IBJJF, CBJJ, CBJJE, AJP, federações estaduais). A academia pode acrescentar eventos locais. Ela marca quais alunos vão, a categoria e depois o resultado (medalha). O aluno e o responsável veem os resultados no portal.
- **Ordem recomendada: 08a primeiro.** É o coração do OaaS e dá ao piloto a linha de base dos indicadores. A 08b é independente e menor (D-S8-0).
- **Nada sai do app sozinho:** sem e-mail, WhatsApp integrado nem notificação push. O botão "Abrir WhatsApp" abre o aplicativo do próprio aparelho com a mensagem pronta e editável; **quem aperta enviar é a pessoa** (é a "aprovação humana" do OUTCOMES). Para aluno menor, a mensagem vai ao responsável legal (D-S8-4).
- **Sem IA:** regras fixas e prazos que o dono ajusta. Nenhum dado de aluno sai do app.
- **Campeonatos sem integração:** nenhuma API de federação, nenhuma raspagem de site. Só o link oficial, conferido por gente, com a data da última conferência à vista.
- **O que preciso de você:** aprovar o plano e a divisão, e responder às decisões da seção 11. As que mais pesam: a ordem (D-S8-0), quem vê qual aviso (D-S8-3), os prazos padrão (D-S8-2) e quem cadastra campeonatos (D-S8-9).

## 1. Objetivo
1. **08a:** transformar os dados que o app já tem (frequência, mensalidades, interessados, elegibilidade e certificados) em **avisos com ação**, sem repetição, com responsável, situação, resultado e evidência registrados. Mostrar os **indicadores do OUTCOMES** com a definição, a janela, o denominador e a lista que os comprova.
2. **08b:** dar à academia um **calendário de campeonatos com links oficiais** e o registro de quem competiu, em que categoria e com que resultado, sem prometer inscrição, pagamento nem dados que dependam de integração.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Envio automático por e-mail, WhatsApp, SMS ou push | Depois do SMTP próprio e de uma integração aprovada (D-S8-4) |
| IA para recomendações ou relatórios em texto | Depois do piloto, sem dados reais de aluno (CLAUDE.md) |
| Agendamento diário no banco (`pg_cron`) | Entra com o Supabase de nuvem; no local, os avisos são atualizados ao abrir as páginas (D-S8-1) |
| Mural de avisos da academia no portal (vindo da 07) | Decisão D-S8-7 (recomendação: depois do piloto) |
| Professor indicar aluno para avaliação, com aviso ao mestre (D-S4-3) | Decisão D-S8-8 (recomendação: depois da D10) |
| Inscrição, pagamento de taxa e chaveamento pelo app | Fora: sempre no site oficial (D-S8-11) |
| Importar calendário ou resultados de federações | Fora: só cadastro manual, até haver parceria (ARCHITECTURE) |
| Peso medido do aluno | Fora: guardar só o nome da categoria (minimização; D-S8-10) |
| Certificado de campeonato | Depois do piloto, com o editor de certificados |
| Ranking entre academias, perfil público de atleta | Fora do MVP |
| Relatório em PDF ou planilha | Depois do piloto; a página e as listas bastam |
| Avaliação técnica (PRD) | Sprint 09 ou depois |

## 3. Ações da academia (08a)
### 3.1 Sinais e o que cada um oferece
Prazos padrão propostos, ajustáveis pelo dono em Configurações → Ações (D-S8-2):
| Sinal (OUTCOMES) | Quando abre | Ação oferecida | Fecha sozinho quando | Quem vê (D-S8-3) |
|---|---|---|---|---|
| Sem treinar (aviso leve) | Aluno ativo há 7 dias sem presença, tendo treinado antes | "Mandar mensagem" (WhatsApp ou telefone) e "Registrar contato" | Ele treina de novo (evidência: a presença) | Dono, admin, professor das turmas dele |
| Possível abandono | 15 dias sem presença (substitui o leve, mantendo o histórico) | As mesmas, com texto próprio | Ele treina de novo, ou muda de situação (afastado, inativo, cancelado) | Os mesmos |
| Mensalidade vencida | Fatura aberta vencida há 3 dias | "Mandar lembrete" (texto com valor e vencimento; sem Pix no texto) | A fatura é paga ou cancelada (evidência: o pagamento) | Dono, admin, financeiro |
| Interessado sem atendimento | Lead `new` há 24 h | "Abrir WhatsApp", "Registrar contato" | O lead sai de `new` | Dono, admin |
| Pronto para avaliação | Elegível no cálculo da Sprint 04 | "Ver na Graduação" (o mestre decide) | O aluno gradua ou deixa de ser elegível | Dono e quem aprova graduação |
| Certificado pendente | Graduação sem certificado emitido há 7 dias | "Emitir certificado" | O certificado é emitido ou a graduação anulada | Dono, admin, professor |
| Turma com baixa frequência | Frequência da turma abaixo de 50% nas últimas 4 semanas, com pelo menos 4 aulas | "Ver a turma" | Volta a 50% ou mais | Dono, admin |
- **Afastado, inativo, cancelado, arquivado e experimental** não geram aviso de ausência. Aluno sem nenhuma presença ainda não gera (não há "voltar").
- **"Queda de matrículas"** (OUTCOMES) fica como indicador em Resultados, não como aviso: com uma academia, a queda de um mês não é sinal confiável (D-S8-6).

### 3.2 Deduplicação, silêncio e fechamento
- Cada aviso tem uma **chave de deduplicação** única por academia: tipo + assunto + episódio. Exemplos: `absence:<aluno>:<data da última presença>`, `invoice_overdue:<fatura>`, `lead_unattended:<lead>`. Um índice único no banco garante que o mesmo aviso não nasce duas vezes, nem com duas abas ou duas rotinas ao mesmo tempo.
- **Episódio novo, aviso novo:** se o aluno volta e some de novo, a última presença muda e um aviso novo nasce. O antigo fica fechado no histórico.
- **Silenciar:** "Lembrar em 3 dias", "em 7 dias" ou numa data escolhida (até 30 dias). Some da lista e volta na data, se ainda valer.
- **Dispensar** com motivo de lista fechada ("Já resolvido fora do app", "Aluno avisou", "Não se aplica", "Outro" com nota curta). Some até o próximo episódio.
- **Fechamento automático** quando a condição acaba, com a evidência (o id da presença, do pagamento, do certificado ou da mudança de etapa) e o momento.
- **Situação:** `open`, `snoozed`, `done` (ação registrada e condição acabou), `dismissed`, `resolved` (fechou sozinho sem ação), `expired` (o assunto deixou de existir).

### 3.3 Registro da ação (o que o OUTCOMES pede)
- Cada ação vira um evento do aviso: quem fez, quando, o canal (WhatsApp, telefone, pessoalmente, outro), o resultado da lista ("Conversamos", "Não atendeu", "Deixei recado", como no CRM) e nota curta opcional.
- **"Abrir WhatsApp" não prova envio.** O app abre o aplicativo e, ao voltar, pergunta "Mandou a mensagem?". Só o "Sim" registra a ação. Isso evita contar como feito o que não foi.
- O aviso guarda **sinal, ação, responsável, data, situação, resultado e evidência**, as sete colunas do OUTCOMES.

### 3.4 Mensagens (sem envio automático)
- Textos padrão provisórios, curtos, sem dado de saúde nem financeiro além do valor e do vencimento. O dono pode editar cada modelo; o app guarda a versão.
- **Aluno menor:** a mensagem vai ao responsável legal (telefone dele); sem responsável legal com telefone, o botão some e o aviso diz o porquê.
- **Consentimento:** aluno ou responsável marcado "não quer mensagens" (campo novo, controlado pela equipe) não recebe a oferta de WhatsApp; o aviso sugere contato pessoalmente.
- Os links usam `https://wa.me/<telefone>?text=<mensagem>` (o mesmo padrão do CRM, já revisado) e `tel:`.

### 3.5 Onde aparece
- **Página "Ações"** (`/app/<slug>/actions`) no grupo Academia do menu, com contador no item. Lista agrupada por tipo, a mais antiga primeiro, filtros por tipo e "Meus" (o que o papel vê). No celular, cartões com o botão principal à mão.
- **Visão geral:** o cartão de destaque passa a mostrar a ação mais urgente quando houver; o resto do painel fica igual.
- **Ficha do aluno e do interessado:** os avisos abertos dele no topo.
- **Histórico do aviso:** quem abriu, cada ação, silêncio e fechamento, com a evidência.

### 3.6 Como os avisos nascem (D-S8-1)
- Uma função no banco, `refresh_academy_alerts(academy)`, compara os dados com os sinais e abre ou fecha avisos. É idempotente: rodar duas vezes não muda nada.
- **No piloto local**, ela roda ao abrir a página Ações e a Visão geral, no máximo uma vez a cada 10 minutos por academia (trava consultiva). **Em produção**, também roda de madrugada pelo `pg_cron`, entre os itens do checklist do Supabase de nuvem.
- Nada é calculado no navegador; o professor recebe só os avisos que o papel dele pode ver (RLS e a função de leitura).

### 3.7 Resultados (métricas verificáveis)
Página `/app/<slug>/results`, só dono e admin. Mês corrente e anteriores, cada número com a **definição, janela, denominador e fonte**, e um "Ver os registros" que abre a lista exata que o forma.
| Indicador | Definição (OUTCOMES, com a implementação) |
|---|---|
| Frequência | Presenças ÷ (presenças + faltas) nas aulas não canceladas do mês (a regra da Sprint 03) |
| Inadimplência | Valor vencido em aberto ÷ valor vencido no mês (a regra da Sprint 05) |
| Conversão | Interessados da coorte do mês que viraram alunos ativos ÷ interessados da coorte (D-S7-15) |
| Retenção | Alunos ativos no início do mês ainda ativos no fim ÷ ativos no início |
| Reengajamento | Avisos de ausência com ação registrada em que o aluno treinou de novo em até 14 dias ÷ avisos de ausência com ação. **Sem alegar causa** |
| Recebido após lembrete | Soma paga, em até 14 dias, das faturas com lembrete registrado. **Sem alegar causa** |
| Avaliações realizadas | Graduações aprovadas no mês, dentro e fora dos critérios (anuladas fora) |
| Novas matrículas | Alunos que passaram a ativos no mês. *Definição trocada em 22/12/2026: vale a data de matrícula (R8, `docs/DATABASE.md`)* |
- **Linha de base:** a página marca o mês de início do piloto, informado pelo dono, e mostra os números de antes e de depois lado a lado. Ela não compara com academias de fora.
- Todo número sai de **uma função SQL testada com relógio fixo** e um cenário montado à mão, com o valor esperado escrito no teste.

## 4. Campeonatos (08b)
### 4.1 Calendário
- **Catálogo da BeltFlow:** a equipe da plataforma (`platform_admins`) cadastra o evento à mão: nome, organizador (lista: IBJJF, CBJJ, CBJJE, AJP Tour, federação estadual com a UF, outro), datas, cidade e UF, **link oficial** (https), prazo de inscrição quando houver, situação (anunciado, inscrições abertas, encerradas, realizado, cancelado) e a **data da última conferência**. Todas as academias veem.
- **Eventos da academia** (D-S8-9): dono e admin cadastram eventos locais (festival interno, copa da região), visíveis só para a academia.
- A lista tem filtros por UF, organizador e mês, com os próximos primeiro. O link sempre abre o site oficial numa aba nova (`rel="noopener noreferrer"`). O app nunca baixa nada do site do evento.
- Um aviso no topo explica: "Datas e regras podem mudar. Confira sempre no site oficial." Evento sem conferência há mais de 30 dias aparece com "Conferido em <data>" em destaque.

### 4.2 Atletas, categorias e resultados
- Para cada evento, a equipe marca quem vai, com situação (interessado, inscrito, confirmado, desistiu) e categoria: faixa, divisão de idade e **nome** da divisão de peso, como o regulamento traz ("Leve", "Médio"). O peso medido não é guardado.
- Depois do evento: resultado por categoria (ouro, prata, bronze, participação, desclassificado, não compareceu) e, opcionalmente, o absoluto.
- **Quadro de medalhas** da academia por ano e por evento; na ficha do aluno, os campeonatos e resultados dele.
- **Portal:** o aluno adulto e o responsável legal conferido veem os campeonatos e resultados do aluno (D-S8-10).
- Quem edita: dono, admin e professor (o professor só dos alunos das turmas dele). O financeiro não vê.

## 5. Modelo de dados (migrations novas, versionadas, sem nada destrutivo)
### 08a
| Tabela | Colunas principais |
|---|---|
| `alert_settings` | `academy_id` (PK), prazos por sinal, sinais ligados, `pilot_started_on`, `updated_by/at` |
| `alerts` | `id`, `academy_id`, `kind` (texto com CHECK nomeado), `subject_type`, `subject_id`, `dedupe_key` (único por academia), `status`, `opened_at`, `snoozed_until`, `closed_at`, `close_reason`, `evidence` (jsonb pequeno: tipo e id), `details` (jsonb sem dado pessoal: dias, valor, datas) |
| `alert_events` | `id`, `academy_id`, `alert_id`, `kind` (`action`, `snooze`, `dismiss`, `reopen`, `auto_close`), `channel`, `outcome`, `note`, `actor_id`, `created_at` (imutável) |
| `message_templates` | `academy_id`, `kind`, `body`, `version`, `updated_by/at` |
| `students.contact_opt_out`, `guardians.contact_opt_out` | booleano, só a equipe muda, auditado |
- Escrita só por funções `SECURITY DEFINER` (`refresh_academy_alerts`, `act_on_alert`, `snooze_alert`, `dismiss_alert`, `save_alert_settings`, `save_message_template`); nada de `INSERT/UPDATE/DELETE` direto para `authenticated`.
- Funções de métricas: `academy_results(academy, month)` e `academy_results_rows(academy, month, metric)` (a lista de prova), as duas só para dono e admin.
- **Guarda:** avisos fechados ficam **13 meses** (o relatório anual) e depois saem por `purge_old_alerts` (D-S8-13). Nota e campos livres sem caractere de controle (`private.has_unsafe_text`).
- **Auditoria:** configurações e modelos entram no mapa da 06b. `alerts` e `alert_events` não entram: eles já são o registro, e o mapa recusaria por padrão.
### 08b
| Tabela | Colunas principais |
|---|---|
| `championships` | `id`, `academy_id` (nulo = catálogo BeltFlow), `name`, `organizer`, `state`, `city`, `starts_on`, `ends_on`, `registration_deadline`, `official_url` (CHECK `https://`), `status`, `checked_at`, `created_by` |
| `competition_entries` | `id`, `academy_id`, `championship_id`, `student_id`, `belt`, `age_division`, `weight_division` (texto curto), `status`, único (evento, aluno, categoria) |
| `competition_results` | `id`, `academy_id`, `entry_id`, `placement` (lista), `is_open_class`, `recorded_by/at` |
- O catálogo BeltFlow é lido por todos os autenticados e escrito só pela plataforma; o da academia segue o RLS do tenant. Inscrições e resultados são do tenant, com auditoria.

## 6. Permissões (proposta, D-S8-3)
| Ação | Dono | Admin | Professor | Financeiro | Aluno/Resp. |
|---|---|---|---|---|---|
| Ver avisos de ausência | ✅ | ✅ | Só alunos das turmas dele | — | — |
| Ver avisos de mensalidade | ✅ | ✅ | — | ✅ | — |
| Ver avisos de interessado e de turma | ✅ | ✅ | — | — | — |
| Ver "Pronto para avaliação" | ✅ | — | Só quem aprova graduação | — | — |
| Ver "Certificado pendente" | ✅ | ✅ | ✅ | — | — |
| Agir, silenciar ou dispensar | Os avisos que vê | Os que vê | Os que vê | Os que vê | — |
| Configurar prazos e modelos | ✅ | — | — | — | — |
| Ver Resultados | ✅ | ✅ | — | — | — |
| Cadastrar evento da academia | ✅ | ✅ | — | — | — |
| Marcar atletas e resultados | ✅ | ✅ | Alunos das turmas dele | — | — |
| Ver campeonatos e resultados | ✅ | ✅ | ✅ | — | Os próprios (portal) |
A matriz entra em `private.can_manage_role` e em `src/lib/permissions/roles.ts`, com os testes espelhados e as mutações.

## 7. Regras
1. Nenhum aviso decide nada: elegibilidade continua sendo só um convite à revisão do mestre (CLAUDE.md).
2. Datas no fuso da academia; "dias sem treino" contam dias de calendário desde a última presença.
3. Um aviso por chave; nenhuma corrida cria duplicata (índice único e `on conflict do nothing`).
4. Fechamento automático só com evidência gravada.
5. Toda métrica mostra definição, janela, denominador e fonte, e a lista de prova bate com o número.
6. Nenhuma mensagem sai sem a pessoa apertar enviar no próprio aparelho.
7. Link oficial sempre `https`, aberto em aba nova, sem buscar conteúdo de fora.
8. Isolamento: aviso, evento de aviso, inscrição e resultado de outra academia são invisíveis e intocáveis (teste negativo por UUID conhecido).

## 8. Telas (mobile primeiro, visual v2)
- **08a:** Ações (lista, filtros, cartão com o botão principal laranja, folha de ação, silenciar e dispensar), histórico do aviso, Configurações → Ações (prazos, sinais ligados, modelos com prévia), Resultados (cartões por indicador, "Ver os registros", linha de base), avisos na ficha do aluno e do interessado, destaque na Visão geral. Beltinho no estado vazio ("Tudo em dia por aqui").
- **08b:** Campeonatos (lista com filtros e aviso de conferência), ficha do evento (link oficial, atletas, resultados), quadro de medalhas, "Campeonatos" na ficha do aluno e no portal, editor do catálogo em `/platform/championships`.
- Capturas a 1440x900 e 375x812 na revisão de UX, como na 07.

## 9. Critérios de aceitação
### 08a
- **A1** Cada sinal da tabela 3.1 abre o aviso no cenário certo e não abre nos casos de borda (afastado, experimental, sem presença nunca, fatura cancelada), em pgTAP com relógio fixo.
- **A2 Deduplicação:** rodar a atualização duas vezes, e em duas sessões ao mesmo tempo, não cria duplicata; episódio novo cria aviso novo.
- **A3 Fechamento automático** com evidência para presença, pagamento, mudança de etapa, emissão de certificado e graduação.
- **A4 Silenciar e dispensar** funcionam e voltam na data certa; o motivo é obrigatório na dispensa.
- **A5 Registro completo:** sinal, ação, responsável, data, situação, resultado e evidência consultáveis no histórico do aviso.
- **A6 Papéis:** cada papel vê só os avisos da tabela 6 (pgTAP positivo e negativo); o professor não vê aviso de aluno de turma alheia.
- **A7 Mensagem:** menor vai ao responsável legal; `contact_opt_out` some com o WhatsApp; "Abrir WhatsApp" só conta como ação depois do "Sim".
- **A8 Métricas verificáveis:** cada indicador bate com o valor calculado à mão no cenário do teste, e a lista de prova tem exatamente os registros do número.
- **A9 Desempenho:** `refresh_academy_alerts` com 2 mil alunos, 100 mil presenças e 20 mil faturas em menos de 500 ms local (script de desempenho como o S10 da 07b).
- **A10 Isolamento** entre academias em todas as tabelas e funções novas.
### 08b
- **C1** O catálogo BeltFlow só é escrito pela plataforma; o evento da academia só é visto por ela.
- **C2** Link oficial recusado sem `https://`; aberto com `noopener noreferrer`; nenhuma busca externa (teste estático).
- **C3** Inscrição única por evento, aluno e categoria; resultado só para inscrição da mesma academia; nada de peso medido no esquema.
- **C4** Quadro de medalhas e ficha do aluno batem com os resultados; o portal mostra só os do próprio aluno ou do filho com vínculo conferido.
- **C5** Papéis e isolamento como no A6 e no A10.
### As duas
- **G1** `npm run check`, `test:db`, sabotagens, mutações, `db lint` e E2E completo duas vezes no mesmo servidor, desktop e celular.
- **G2** Documentos: DATABASE, SECURITY, ARCHITECTURE, DATA_INVENTORY (sinais e campeonatos), DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY e relatório de cada entrega.
- **G3** Revisões independentes de segurança, de banco adversarial e de UX com capturas, e rodada de correções, como na 07.

## 10. Riscos
| Risco | Mitigação |
|---|---|
| Avisos demais cansam a equipe e viram ruído | Prazos ajustáveis, sinais desligáveis, silenciar, e um limite visível ("e mais 12") em vez de lista infinita; calibrar com o mestre no piloto |
| Número bonito lido como causa ("o app trouxe o aluno de volta") | Texto fixo "observação, não causa" em reengajamento e recebido após lembrete; nenhuma comparação com academias de fora |
| A atualização na abertura da página pesa | Trava de 10 minutos por academia, índices nas colunas de data, meta de desempenho A9; em produção, a rodada noturna |
| Calendário desatualizado leva aluno a perder inscrição | Data da última conferência à vista, aviso "confira no site oficial", o link é sempre a fonte |
| Mensagem a menor sem base legal | Só ao responsável legal, com opção de não receber; textos provisórios até o advogado |
| Escopo cresce com pedidos do piloto | Divisão 08a e 08b, lista de fora do escopo e decisões registradas |

## 11. Decisões para o fundador (com recomendação)
| # | Pergunta | Opções | Recomendação | Antes de começar? |
|---|---|---|---|---|
| D-S8-0 | Dividir e em que ordem? | 08a e 08b separadas; uma só | **Dividir, 08a primeiro** | Sim |
| D-S8-1 | Quando os avisos nascem? | Ao abrir a página; rotina noturna; os dois | **Ao abrir (máx. a cada 10 min) no local; os dois em produção** | Sim |
| D-S8-2 | Prazos padrão | Os da tabela 3.1 | **7 e 15 dias sem treino; vencida há 3 dias; interessado novo há 24 h; certificado pendente há 7 dias; turma abaixo de 50% em 4 semanas.** O dono ajusta | Sim |
| D-S8-3 | Quem vê qual aviso | Tabela 6 | **Tabela 6** (professor só dos alunos das turmas dele; "pronto para avaliação" só dono e quem aprova) | Sim |
| D-S8-4 | Como a mensagem sai | Só abrir WhatsApp e telefone; integração | **Só abrir o app do aparelho, com "Mandou?" para registrar** | Sim |
| D-S8-5 | Fechar sozinho quando a condição acaba? | Sim, com evidência; só à mão | **Sim, com evidência** | Não |
| D-S8-6 | Indicadores da página Resultados | Tabela 3.7 | **Tabela 3.7**; "queda de matrículas" como número, não aviso | Não |
| D-S8-7 | Mural de avisos no portal (vindo da 07) | Agora; depois | **Depois do piloto**: sem envio, um mural pouco lido cria expectativa | Sim |
| D-S8-8 | Professor indica aluno para avaliação, com aviso ao mestre (D-S4-3) | Agora; depois | **Depois da entrevista com o mestre (D10)** | Não |
| D-S8-9 | Quem cadastra campeonatos | Só a BeltFlow; a academia também | **Os dois**: catálogo da BeltFlow para todos e eventos locais da academia | Sim |
| D-S8-10 | Resultados no portal? Peso? | Sim/não | **Sim no portal; nada de peso medido, só o nome da divisão** | Não |
| D-S8-11 | Inscrição e pagamento pelo app | Agora; nunca no MVP | **Nunca no MVP**: só o link oficial | Não |
| D-S8-12 | Contador no menu | Sim; não | **Sim**, só no app, sem push | Não |
| D-S8-13 | Guarda dos avisos fechados | 13 meses; para sempre | **13 meses**, depois apagados pela rotina | Não |
| D-S8-14 | Textos padrão das mensagens | Os propostos na implementação; você escreve | **Os propostos, provisórios, editáveis pelo dono** e revistos pelo advogado antes do piloto | Não |

## 12. Como vamos trabalhar
- Mesmo método da 07: contrato com nomes e tabela de donos de arquivos, frentes em paralelo (banco, app, telas), um só agente usa o banco por vez, integração pelo coordenador, E2E duas vezes num servidor só, revisões independentes e rodada de correções.
- Commits pequenos, migrations novas (nenhuma editada), seed só sintético. Os campeonatos do seed são fictícios; o calendário real é cadastrado pela equipe BeltFlow pela plataforma.
- Nada de push, merge ou deploy sem a sua autorização.
