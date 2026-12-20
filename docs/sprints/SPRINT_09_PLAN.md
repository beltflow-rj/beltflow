# Sprint 09 — Plano: assinaturas da BeltFlow (09a) e pagamento online (09b)

**Status:** **aprovado pelo fundador em 20/12/2026**, com todas as recomendações da seção 13. A 09a está em andamento na `feature/sprint-09a-billing`; a 09b espera a D-S9-10 (gateway), depois do piloto.
**Base proposta:** `develop` depois do merge da 08a e da 08b (hoje elas estão só locais). Branches: `feature/sprint-09a-billing` e, se aprovada, `feature/sprint-09b-online-payment`.
**Aceite do roadmap (item 9):** "Evolução comercial: assinaturas, editor avançado, avaliação técnica, pagamentos e Super Admin conforme capacidade; não bloquear piloto por recursos avançados".
- **PRD, módulo Super Admin:** "Academias, planos, assinaturas, trials, cupons, suporte, feature flags, logs, métricas, eventos, status". **Fora do MVP:** "cobrança automática".
- **BUSINESS:** três planos propostos (Belt Start, Pro e Elite, com limite de alunos ativos), "teste de 14 dias", "Piloto gratuito", "Cliente fundador com condição especial após piloto", "Recursos sujeitos à entrega; não vender como disponíveis antes de implementar" e "Remuneração variável por resultado somente após validação de métricas e contrato".
- **ARCHITECTURE:** "Separar cobrança da plataforma e cobranças da academia. Não armazenar cartão." "Webhooks futuros com assinatura, deduplicação e reconciliação." Cita "Asaas ou Mercado Pago" como opções a avaliar.
- **ROADMAP, gate de lançamento:** "cobrança testada". A janela de assinaturas é **03 a 17/03**, depois do piloto. Fazer agora adianta o trabalho; o piloto continua gratuito.
- **O que já existe:** `academies.status` (`active`/`suspended`) desde a Sprint 01, mas **nada muda o status e nada é bloqueado** (`docs/DATABASE.md`: "entra com a cobrança da plataforma, Sprint 09"). O site da 07b já sai do ar com a academia suspensa, e o convite do portal (07a) já é recusado. A `/platform` só conta as suspensas.

> **Não confundir:** a Sprint 05 é a **academia cobrando o aluno** (`membership_plans`, `student_subscriptions`, `invoices`, `payments`). A Sprint 09 é a **BeltFlow cobrando a academia**. São tabelas, telas e papéis separados; nenhuma tabela da Sprint 05 muda.

## Resumo para o fundador (uma página)
- **Proposta: dividir em duas entregas.**
  - **09a, "Assinaturas com cobrança manual":** a BeltFlow passa a ter planos, período de teste e a situação de cada academia (teste, em dia, atrasada, suspensa). A cobrança é **manual**: a equipe BeltFlow gera a fatura do mês e registra o pagamento quando ele chega (Pix, transferência ou boleto feito fora do app). Nenhum gateway, nenhuma chave.
  - **Telas:** a área da plataforma ganha a gestão das academias clientes (plano, situação, faturas, pagamentos, teste, suspensão). O dono ganha **Configurações → Assinatura**, onde vê o plano, a situação, o uso do limite de alunos e as faturas.
  - **Academia suspensa:** proposta de **modo somente leitura**. A equipe entra e vê tudo, mas não grava nada. Os dados não somem. O site já sai do ar (07b).
  - **09b, "Pagamento online":** só **depois** que você escolher o gateway e criar a conta da BeltFlow nele. Recomendo deixar para depois do piloto.
- **Nada de cobrança automática agora.** O PRD a põe fora do MVP. Também não proponho bloqueio automático: a suspensão é sempre um ato da equipe BeltFlow, com motivo registrado.
- **O piloto continua gratuito.** A academia do mestre fica na situação "piloto", sem fatura.
- **OaaS:** os documentos não pedem preço por resultado agora. Só falam em remuneração variável "após validação de métricas e contrato". Nada disso entra; deixo como hipótese (seção 7).
- **O que preciso de você:** aprovar o plano e a divisão, e responder às decisões da seção 13. As que pesam mais: a ordem e se a 09a entra antes do piloto (D-S9-0), os preços e limites (D-S9-1), o que a suspensão bloqueia (D-S9-5) e o que acontece ao passar do limite de alunos (D-S9-7).

## 1. Objetivo
1. **09a:** registrar, no banco e com auditoria, o **contrato comercial de cada academia com a BeltFlow**: plano, preço, teste, faturas, pagamentos e situação. A equipe BeltFlow gere tudo pela plataforma; o dono acompanha a própria assinatura. A suspensão passa a ter efeito real e testado.
2. **09b:** receber o pagamento pela internet por um gateway escolhido por você, com webhooks assinados, sem duplicidade e com conciliação. Só começa com a decisão D-S9-10 respondida e a conta criada por você.

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Integração com gateway, cartão, boleto ou Pix gerados pelo app | 09b, depois da D-S9-10 (recomendação: depois do piloto) |
| Cobrança recorrente automática e suspensão automática | Fora do MVP (PRD); suspensão sempre manual (D-S9-6) |
| Autocadastro de academia com teste sozinho ("assine já") | Depois do lançamento; hoje a academia nasce pela plataforma (D5) |
| Cupons | Depois; a "condição especial" do cliente fundador vira desconto na assinatura (D-S9-9) |
| Nota fiscal de serviço (NFS-e) | **Suposição minha**: os documentos não falam disso, mas a cobrança real deve exigir. Fica com o fundador e o contador |
| Preço por resultado (OaaS) | Hipótese; só depois de métricas validadas e contrato (BUSINESS) |
| Bloqueio de recursos por plano (site, CRM, campeonatos etc.) | Decisão D-S9-8 (recomendação: não bloquear na 09a) |
| Exportação dos dados da academia na saída | Fluxo próprio antes do lançamento (LGPD); risco na seção 12 |
| Editor avançado de certificados, avaliação técnica | Também no item 9 do roadmap, mas são sprints próprias (D-S9-14) |
| Feature flags, suporte, logs e métricas gerais da plataforma | Depois; a 09a só traz os números de assinatura |
| Várias unidades por academia, domínio personalizado | Recursos do Elite ainda não existem; não são vendidos (D-S9-1) |

## 3. Planos da BeltFlow
Valores **propostos** no BUSINESS, a confirmar (D-S9-1). Em centavos no banco.
| Plano | Mensalidade | Limite de alunos ativos | Recursos que já existem hoje |
|---|---:|---:|---|
| Belt Start | R$ 79,90 | 50 | Alunos, frequência, graduação, mensalidades manuais, certificados, portal do aluno |
| Belt Pro | R$ 149,90 | 200 | Start + site, CRM, responsáveis, Resultados, Ações, campeonatos |
| Belt Elite | R$ 299,90 | 500 | Pro + suporte prioritário. **Unidades, automações, domínio personalizado e relatório de impacto ainda não existem** |
- O plano é um **catálogo versionado**: mudar o preço cria uma versão nova; a assinatura guarda o preço que valia ao contratar. Nenhum reajuste muda faturas já geradas.
- A tela do dono **só lista recursos que existem**. Recurso planejado não aparece como incluso (regra do BUSINESS e do `CLAUDE.md`).
- **"Responsáveis" no Pro é um problema:** desde a D-S2-4, aluno menor só fica ativo com responsável legal. Tirar responsáveis do Start impediria a academia Start de ter alunos menores ativos. Por isso a D-S9-8 recomenda não bloquear recurso nenhum na 09a.

## 4. Situação da assinatura
### 4.1 Situações
| Situação | Nome na tela | Quando | O que a academia pode fazer |
|---|---|---|---|
| `pilot` | Piloto | Academia do piloto, sem cobrança, até a data que a plataforma definir | Tudo |
| `trial` | Em teste | Do início até o fim do teste (padrão: 14 dias, BUSINESS) | Tudo |
| `active` | Em dia | Nenhuma fatura vencida além da carência | Tudo |
| `past_due` | Atrasada | Fatura vencida há mais que a carência (proposta: 5 dias, D-S9-4) | Tudo, com aviso para o dono |
| `suspended` | Suspensa | **Só quando a equipe BeltFlow suspende**, com motivo | Somente leitura (D-S9-5) |
| `cancelled` | Encerrada | Contrato encerrado pela plataforma | Somente leitura até a exportação e a remoção (fora da 09a) |
### 4.2 Regras de passagem
- **"Atrasada" é calculada**, não gravada: o banco olha as faturas a cada leitura. Pagar volta para "Em dia" na hora.
- **"Suspensa" é um ato humano** da equipe BeltFlow, com motivo de lista fechada ("Falta de pagamento", "Pedido da academia", "Outro" com nota). Reativar também é um ato, com motivo.
- O `academies.status` (já existente) acompanha: `suspended` quando a assinatura é suspensa ou encerrada; `active` nos outros casos. Uma função só faz as duas coisas, na mesma transação.
- **Fim do teste:** a primeira fatura vence no dia seguinte ao fim do teste. Sem pagamento, segue o fluxo normal (atrasada depois da carência). Estender o teste é um ato da plataforma, com motivo (até 30 dias por vez, proposta).
- **Fim do piloto:** a plataforma passa a academia para `trial` ou `active`, com a condição de cliente fundador (D-S9-9).
- Cada mudança gera um evento imutável: quem, quando, de qual situação para qual, motivo.

### 4.3 O que acontece com a academia suspensa (proposta, D-S9-5)
| Área | Atrasada | Suspensa |
|---|---|---|
| App da equipe (todas as telas) | Normal; faixa de aviso só para o dono | **Somente leitura**: entra, vê tudo, não grava. Faixa explicando e com o contato da BeltFlow |
| Chamada, graduação, mensalidades, certificados | Normal | Recusadas no banco com `academy_suspended` |
| Baixar certificado já emitido | Normal | Permitido (é leitura) |
| Portal do aluno e do responsável | Normal | Continua só leitura, como já é. Convite novo já é recusado (07a) |
| Site público e formulário de interessados | Normal | Fora do ar, já é assim desde a 07b |
| Rodada noturna de avisos (08a) | Normal | Não roda (ela já só pega academias ativas) |
| Dados | Intactos | **Intactos.** Nada é apagado por suspensão |
- **Como garantir no banco (a confirmar na implementação):** um guarda central, `private.require_writable_academy(academy)`, chamado por `private.require_role` e pelas políticas de UPDATE direto que existem (ex.: o nome da academia). Um **teste de catálogo** lista todas as funções `SECURITY DEFINER` que gravam em tabelas de academia (hoje são perto de 300 funções no total) e falha se alguma não passar pelo guarda. Assim, função nova esquecida quebra o teste.
- **Exceção:** a plataforma continua podendo gravar na assinatura da academia suspensa (para registrar o pagamento e reativar).

## 5. Cobrança manual (09a)
- **Fatura da plataforma:** uma por academia e mês de competência, com valor do plano menos o desconto, vencimento no dia escolhido (padrão: o dia do início da assinatura, limitado a 28). Gerada pela equipe BeltFlow, uma a uma ou "gerar as do mês" para todas; gerar de novo não duplica (índice único academia + competência).
- **Pagamento:** a equipe BeltFlow registra valor, data, forma (Pix, transferência, boleto, outro) e uma referência curta. Aceita pagamento parcial (como a D-S5-2). Estorno: cancelar o pagamento com motivo, nunca apagar.
- **Sem multa e juros** no MVP (como a D-S5-3), a confirmar (D-S9-3).
- **Como a academia paga:** a tela do dono mostra as **instruções de pagamento** que a equipe BeltFlow escreve (ex.: a chave Pix da BeltFlow). É texto, sem botão "Pagar" fingindo integração. O texto fica numa configuração da plataforma; **eu não preencho chave nenhuma**, você preenche quando a conta existir.
- **Números da plataforma:** MRR contratado (soma das assinaturas em dia e atrasadas), recebido no mês, em aberto, academias por situação e testes que terminam em 7 dias. O ARR aparece como "anualizado", não como receita recebida (BUSINESS).

## 6. Pagamento online (09b, só com a D-S9-10)
- **Opções para você decidir** (não escolhi): Asaas e Mercado Pago (os dois citados na ARCHITECTURE), ou outro que você preferir. Antes de decidir, comparar na documentação oficial de cada um: taxas de Pix, boleto e cartão; assinatura recorrente; webhooks assinados; ambiente de testes (sandbox); emissão de nota fiscal; exigências de CNPJ. **Não afirmo preço nem recurso de nenhum deles** sem essa leitura.
- **Quem cria a conta e as chaves é você**, numa conta própria da BeltFlow (regra do `CLAUDE.md`: nada de contas de outras empresas). As chaves vão só para o `.env.local` e para a Vercel, nunca para o chat.
- **Como seria (desenho, não compromisso):** o app pede ao gateway a cobrança da fatura já existente; o gateway avisa o pagamento por webhook; o app confere a assinatura do webhook, ignora repetidos (id do evento único) e registra o pagamento pela mesma função da cobrança manual. Uma conciliação diária compara as duas pontas. Cartão nunca passa pelo app nem é guardado.
- **Primeiro no sandbox**, com testes do webhook (assinatura errada, repetido, fora de ordem, valor divergente). Produção só com sua autorização.
- **A cobrança manual continua** como caminho de reserva, mesmo com o gateway.

## 7. Ligação com o OaaS (hipóteses)
- O OUTCOMES mede resultado para mostrar valor; ele não fala de preço. O BUSINESS diz: "Remuneração variável por resultado somente após validação de métricas e contrato". **Na 09 não entra preço por resultado.**
- **Hipótese 1** (não implementar): mostrar ao dono, na tela da assinatura, um atalho para os Resultados (08a) do mês. É só um link; não muda preço.
- **Hipótese 2** (não implementar): depois de 3 a 6 meses de linha de base do piloto, testar um componente variável ligado a um indicador da 08a (ex.: valor recebido após lembrete). Exige contrato, definição jurídica e métricas auditadas. Nenhuma coluna no banco antecipa isso.
- O "relatório de impacto" do plano Elite ainda não existe; não é vendido.

## 8. Modelo de dados (migrations novas, versionadas, nada destrutivo)
Prefixo `platform_` para não confundir com as tabelas da Sprint 05.
| Tabela | Colunas principais |
|---|---|
| `platform_plans` | `id`, `code` (`start`, `pro`, `elite`), `name`, `version`, `price_cents` (inteiro > 0), `student_limit` (inteiro > 0), `features` (lista fechada, só para exibir), `is_current`, `created_by/at`. Único (`code`, `version`) |
| `platform_subscriptions` | `academy_id` (PK, uma por academia), `plan_id`, `stored_status` (`pilot`, `trial`, `active`, `suspended`, `cancelled`), `pilot_until`, `trial_ends_on`, `started_on`, `due_day` (1–28), `price_cents` (cópia do plano ao contratar), `discount_cents` ou `discount_percent` (a condição especial), `discount_until`, `grace_days` (padrão 5), `notes` (curto, sem dado de aluno), `updated_by/at` |
| `platform_invoices` | `id`, `academy_id`, `period` (primeiro dia do mês), `amount_cents`, `due_on`, `status` (`open`, `partial`, `paid`, `cancelled`), `cancel_reason`, `created_by/at`. Único (`academy_id`, `period`) |
| `platform_payments` | `id`, `academy_id`, `invoice_id`, `amount_cents` (> 0), `paid_on`, `method` (`pix`, `transfer`, `boleto`, `other`), `reference` (curto), `voided_at`, `void_reason`, `recorded_by/at`. Na 09b ganha `gateway_event_id` único |
| `platform_subscription_events` | `id`, `academy_id`, `kind` (`status_change`, `plan_change`, `trial_extended`, `discount_set`, `invoice_generated`, `payment_recorded`, `payment_voided`), `from_value`, `to_value`, `reason`, `actor_id`, `created_at` (imutável) |
| `platform_settings` | Linha única: `payment_instructions` (texto que o dono vê), `default_trial_days` (14), `default_grace_days` (5), `updated_by/at` |
- **Situação efetiva** numa função só, `private.platform_subscription_status(academy)`: devolve `past_due` quando a assinatura gravada é `trial`/`active` e há fatura vencida além da carência; senão, a gravada. Testada com relógio fixo.
- **Escrita só por funções `SECURITY DEFINER`** que exigem `private.is_platform_admin()`: `save_platform_plan`, `set_academy_plan`, `extend_trial`, `set_subscription_discount`, `generate_platform_invoices`, `cancel_platform_invoice`, `record_platform_payment`, `void_platform_payment`, `suspend_academy`, `reactivate_academy`, `cancel_academy_subscription`, `save_platform_settings`. Nenhum `INSERT/UPDATE/DELETE` direto.
- **`create_academy`** (Sprint 01) passa a criar a assinatura junto: `trial` com 14 dias por padrão, ou `pilot` quando a plataforma marcar.
- **Leitura do dono:** `my_platform_subscription(academy)` e `my_platform_invoices(academy)`, só para o dono (D-S9-11). Devolvem o plano, a situação efetiva, o uso do limite (contagem de alunos ativos), as faturas, os pagamentos e as instruções de pagamento.
- **Leitura da plataforma:** `platform_academies_overview()` devolve, por academia, nome, slug, plano, situação, fim do teste, próximo vencimento, valor em aberto e **só a contagem** de alunos ativos. Nenhum nome de aluno nem outro dado privado chega ao Super Admin (segue a regra da `/platform` de hoje).
- **Valores:** sempre centavos inteiros; datas da plataforma no fuso `America/Sao_Paulo` (a cobrança é da BeltFlow, não da academia).
- **Auditoria:** as tabelas novas entram no mapa da 06b, para o dono ver no Histórico de alterações "Equipe BeltFlow mudou o plano" ou "suspendeu a academia". Além disso, `platform_subscription_events` é o registro próprio, imutável.
- **Grants:** RLS ligada em todas, nenhum grant direto (como `competition_entries`). `auto_expose_new_tables = false` já vale.

## 9. Permissões (proposta, D-S9-11)
| Ação | Super Admin | Dono | Admin | Professor | Financeiro | Aluno/Resp. | Anônimo |
|---|---|---|---|---|---|---|---|
| Ver plano e situação da própria academia | ✅ (todas) | ✅ | Só a faixa de aviso de suspensão | Só a faixa | Só a faixa | — | — |
| Ver faturas e pagamentos da BeltFlow | ✅ (todas) | ✅ | — | — | — | — | — |
| Mudar plano, teste, desconto | ✅ | — | — | — | — | — | — |
| Gerar fatura, registrar ou cancelar pagamento | ✅ | — | — | — | — | — | — |
| Suspender, reativar, encerrar | ✅ | — | — | — | — | — | — |
| Ver números da plataforma | ✅ | — | — | — | — | — | — |
- O **financeiro** cuida das mensalidades dos alunos (Sprint 05), não da conta da academia com a BeltFlow. Por isso fica de fora, salvo decisão sua.
- A matriz entra em `src/lib/permissions/roles.ts` (e em `private.can_manage_role`, se algum papel novo de academia ganhar acesso), com testes espelhados e mutações.

## 10. Telas (mobile primeiro, visual v2, sem botão inerte)
- **Plataforma → Academias** (`/platform/academies`): lista com filtros por situação e plano, os números da seção 5 no topo, e ação laranja "Gerar faturas do mês".
- **Plataforma → Academia** (`/platform/academies/<slug>/subscription`): plano, situação, teste, desconto, faturas, pagamentos e histórico de eventos. Folhas para "Registrar pagamento", "Mudar plano", "Estender teste", "Suspender" e "Reativar", todas com motivo quando mudam situação.
- **Plataforma → Planos** e **Instruções de pagamento**: editar o catálogo (versão nova a cada mudança de preço) e o texto que o dono vê.
- **Configurações → Assinatura** (`/app/<slug>/settings/subscription`, só dono): plano, situação, dias de teste que faltam, "X de 50 alunos ativos", faturas com situação, como pagar, contato da BeltFlow. Sem botão "Pagar" na 09a.
- **Faixa de aviso** no topo do app: "Em teste: faltam N dias" (dono), "Fatura vencida" (dono), "Academia suspensa: somente leitura" (toda a equipe).
- Capturas a 1440x900 e 375x812 na revisão de UX, como na 08.

## 11. Critérios de aceitação
### 09a
- **B1 Situação:** cada situação da tabela 4.1 aparece no cenário certo, com relógio fixo: teste no prazo, teste vencido sem pagamento, atrasada depois da carência, volta para em dia ao pagar, piloto sem fatura (pgTAP).
- **B2 Faturas:** gerar o mês duas vezes, ou em duas sessões ao mesmo tempo, não duplica; valor = preço da assinatura menos o desconto vigente; mudança de preço do catálogo não altera fatura já gerada.
- **B3 Pagamentos:** parcial muda a fatura para `partial`, total para `paid`; cancelar pagamento volta a situação; nada é apagado; valores só em centavos inteiros.
- **B4 Suspensão somente leitura:** com a academia suspensa, uma amostra de cada módulo (aluno, chamada, graduação, mensalidade, certificado, lead, aviso, campeonato, configurações) é recusada com `academy_suspended`, e a leitura continua. Reativar devolve a escrita.
- **B5 Teste de catálogo:** toda função `SECURITY DEFINER` que grava em tabela de academia passa pelo guarda de escrita; a lista de exceções é explícita e revisada.
- **B6 Papéis:** só o Super Admin grava; o dono lê só a própria assinatura; admin, professor, financeiro, portal e anônimo não leem faturas nem pagamentos (pgTAP positivo e negativo).
- **B7 Isolamento:** o dono da academia A não lê a assinatura, as faturas nem os pagamentos da B por UUID conhecido, nem pela função de leitura com o id da B.
- **B8 Sem dado privado na plataforma:** `platform_academies_overview` devolve só contagem de alunos; teste estático e pgTAP conferem as colunas.
- **B9 Registro:** toda mudança de plano, situação, teste, desconto, fatura e pagamento gera evento imutável com autor e motivo, e aparece no Histórico de alterações do dono como "Equipe BeltFlow".
- **B10 Sem integração inventada:** teste estático: nenhuma chave de gateway, nenhuma chamada a host de pagamento, nenhum botão "Pagar".
- **B11 Desempenho:** `platform_academies_overview` com 1.000 academias e 24 meses de faturas em menos de 300 ms local.
### 09b (só se aprovada)
- **P1** Webhook com assinatura inválida é recusado; evento repetido não duplica pagamento; valor divergente fica para conferência, não é aceito em silêncio.
- **P2** Conciliação diária aponta diferenças entre o gateway e o banco.
- **P3** Nenhum dado de cartão passa pelo app; chaves só em variáveis de ambiente do servidor; tudo testado no sandbox.
### As duas
- **G1** `npm run check`, `test:db`, sabotagens, mutações, `db lint` e E2E completo duas vezes no mesmo servidor, desktop e celular.
- **G2** Documentos: DATABASE, SECURITY, ARCHITECTURE, DEPLOYMENT, DATA_INVENTORY (dados de cobrança da academia), DECISIONS, CHANGELOG, ROADMAP, PROJECT_MEMORY e relatório de cada entrega.
- **G3** Revisões independentes de segurança, de banco adversarial e de UX com capturas, e rodada de correções.

## 12. Riscos
| Risco | Mitigação |
|---|---|
| Uma função de escrita esquecida continua gravando com a academia suspensa | Guarda central em `require_role` e teste de catálogo que falha com função nova sem o guarda (B5) |
| Suspensão por engano tira a academia do ar no meio da aula | Suspensão só manual, com motivo e confirmação; reativação imediata; nada apagado; faixa de aviso antes ("Atrasada") |
| Bloquear recurso por plano quebra regra legal (menor sem responsável) | Sem bloqueio de recurso na 09a (D-S9-8) |
| Vender recurso que não existe (Elite) | A tela só lista recursos existentes; preços e recursos confirmados por você (D-S9-1) |
| Super Admin vê dado de aluno ao gerir a cobrança | Funções da plataforma devolvem só contagens; teste B8 |
| Fiscal e jurídico: nota fiscal, contrato, termos de uso | Fora do app; checklist para você e o contador antes de cobrar de verdade (suposição minha sobre NFS-e) |
| Gateway escolhido às pressas prende a BeltFlow | 09b só depois da comparação na documentação oficial e da sua decisão; a cobrança manual continua como reserva |
| Academia encerrada sem receber os dados de volta (LGPD) | Encerrada fica em somente leitura; exportação vira fluxo próprio antes do lançamento |
| Adiantar a cobrança atrasa o piloto | A 09a não bloqueia o piloto: a academia do mestre fica em "piloto", sem fatura |

## 13. Decisões para o fundador (com recomendação)
| # | Pergunta | Opções | Recomendação | Antes de começar? |
|---|---|---|---|---|
| D-S9-0 | Dividir? Em que ordem? Antes ou depois do piloto? | 09a e 09b; uma só; adiar tudo | **Dividir. Fazer a 09a agora (não atrapalha o piloto); a 09b depois do piloto** | Sim |
| D-S9-1 | Preços, limites e recursos dos planos | Os do BUSINESS; outros | **Os do BUSINESS (79,90 / 149,90 / 299,90; 50 / 200 / 500 alunos ativos)**, listando só o que existe | Sim |
| D-S9-2 | Teste | 14 dias; outro prazo; sem teste | **14 dias** (BUSINESS), extensível pela plataforma até 30 dias por vez | Sim |
| D-S9-3 | Multa e juros na fatura da BeltFlow | Sem; com | **Sem no MVP**, como na D-S5-3 | Não |
| D-S9-4 | Carência até "Atrasada" | 3, 5, 10 dias | **5 dias**, ajustável por academia pela plataforma | Não |
| D-S9-5 | O que a suspensão faz | Somente leitura; bloqueio total; só aviso | **Somente leitura** (tabela 4.3): entra e vê, não grava; nada apagado | Sim |
| D-S9-6 | Suspensão automática? | Manual; automática após N dias | **Sempre manual**, com motivo. "Atrasada" é automática e só avisa | Sim |
| D-S9-7 | Passou do limite de alunos ativos | Só aviso; bloquear novas ativações; cobrar excedente | **Só aviso** ao dono e na plataforma, que oferece mudar de plano. Nenhum aluno é desativado | Sim |
| D-S9-8 | Bloquear recursos por plano | Não; sim por módulo | **Não na 09a.** O plano define preço e limite. Rever depois do piloto (o Start sem responsáveis quebraria a D-S2-4) | Sim |
| D-S9-9 | Condição do cliente fundador | Desconto fixo ou %; meses grátis; preço congelado | **Desconto na assinatura com data de fim**, sem sistema de cupons. Você define o valor | Não |
| D-S9-10 | Gateway de pagamento | Asaas; Mercado Pago; outro; nenhum por ora | **Nenhum por ora.** Comparar na documentação oficial depois do piloto; você cria a conta | Não (só bloqueia a 09b) |
| D-S9-11 | Quem da academia vê a assinatura | Só o dono; dono e admin; dono e financeiro | **Só o dono.** A equipe vê só a faixa de suspensão | Sim |
| D-S9-12 | Fuso e vencimento das faturas da BeltFlow | Fuso de São Paulo; o da academia | **São Paulo**; vencimento no dia do início, limitado a 28 | Não |
| D-S9-13 | Preço por resultado (OaaS) | Agora; hipótese | **Só hipótese** (seção 7), depois de métricas validadas e contrato | Não |
| D-S9-14 | Editor avançado e avaliação técnica (também no item 9 do roadmap) | Nesta sprint; sprints próprias | **Sprints próprias, depois do piloto** | Sim |
| D-S9-15 | Instruções de pagamento (chave Pix etc.) | Você escreve; deixar vazio | **Você escreve pela plataforma quando a conta da BeltFlow existir.** Vazio, a tela diz "Fale com a equipe BeltFlow" | Não |
| D-S9-16 | Academia de teste criada antes da 09a (seed e Academia Demo) | Piloto; teste; em dia | **Seed sintético com uma academia em cada situação**; a Demo fica "piloto" | Não |

## 14. Como vamos trabalhar
- Mesmo método da 08: contrato com nomes e tabela de donos de arquivos, frentes em paralelo (banco, app, telas), um só agente usa o banco por vez, integração pelo coordenador, E2E duas vezes num servidor só, revisões independentes e rodada de correções.
- Commits pequenos, migrations novas (nenhuma editada), seed só sintético, sem preço real de cliente.
- Nenhuma conta, chave ou projeto de nuvem criado pelo Claude. Nada de push, merge ou deploy sem a sua autorização.
