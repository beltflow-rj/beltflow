# Sprint 05 — Plano: mensalidades e painel da academia

**Status:** **aprovado como proposto pelo fundador em 19/12/2026** (D-S5-1 a D-S5-6 com as recomendações; `docs/DECISIONS.md`).
**Começa quando:** o fundador aprovar a Sprint 04 e este plano e responder às decisões da seção 9 (as marcadas "antes de começar").
**Base:** `develop` depois do merge da Sprint 04 (ou a branch da Sprint 04, se o merge ainda não tiver acontecido). Branch: `feature/sprint-05-finance`.
**Aceite do roadmap:** "valores corretos, pagamentos manuais, pendências e dados reais do banco". PRD: planos, bolsas, descontos, vencimentos, mensalidades, pagamentos manuais, receitas previstas e recebidas, inadimplência; e o painel com alunos ativos, receitas, inadimplência, frequência, crescimento e ações.

## Resumo para o fundador (uma página)
- **O que muda para a academia:** o dono cadastra os planos (por exemplo "Adulto 3x por semana, R$ 180,00"), liga cada aluno a um plano com desconto ou bolsa, e o financeiro gera as mensalidades do mês com um botão. Cada pagamento é registrado à mão (Pix, dinheiro, cartão ou transferência), com quem registrou e quando. A tela mostra o que está em aberto, vencido e pago, e o início ganha o painel da academia.
- **O que não faz nesta sprint:** cobrança automática, boleto, Pix integrado ou lembrete por WhatsApp. Tudo isso fica para depois do piloto (PRD: "cobrança automática" fora do MVP).
- **Dinheiro sempre em centavos inteiros**, como manda o CLAUDE.md; competência e vencimento no fuso da academia.
- **Nada some:** pagamento não se apaga nem se edita; um engano se corrige estornando, com motivo. Mensalidade se cancela com motivo, nunca se apaga.
- **O que preciso de você antes de começar:** aprovar a Sprint 04 e este plano; responder às decisões D-S5-1 a D-S5-6 (seção 9), principalmente multa e juros, pagamento parcial e quem mexe no financeiro.

## 1. Objetivo
A academia sabe, sem planilha, quanto vai receber no mês, quanto recebeu, quem está devendo e há quanto tempo. O financeiro registra um pagamento em segundos no celular. O dono vê o painel da academia com números que vêm do banco, cada um com a fonte e o período.

Para o OaaS, entrega a base do sinal "Mensalidade vencida → Lembrete aprovado → Valor recebido após ação" (OUTCOMES): a inadimplência medida pela fórmula do OUTCOMES (valor vencido em aberto ÷ valor vencido no período). O lembrete em si chega com os avisos (Sprint 08).

## 2. Fora do escopo
| Item | Onde |
|---|---|
| Cobrança automática, boleto, Pix integrado, cartão online, conciliação bancária | Depois do piloto (PRD) |
| Lembrete de vencimento por WhatsApp ou e-mail | Sprint 08 (avisos), com aprovação humana |
| Taxa de exame de graduação | Item opcional da D-S5-6 (pode entrar como cobrança avulsa) |
| Nota fiscal, contabilidade, comissão de professor | Fora do MVP |
| Portal do aluno e do responsável com as mensalidades | Sprint 07 |
| Assinatura da própria BeltFlow (cobrar as academias) | Sprint 09 |

## 3. Modelo de dados (migration nova, versionada)
| Tabela | Campos principais | Observações |
|---|---|---|
| `membership_plans` | `name`, `amount_cents`, `active`, `description` | O dono cria e edita; arquivar em vez de apagar. Mudar o valor não muda mensalidades já geradas |
| `student_subscriptions` | `student_id`, `plan_id`, `starts_on`, `ends_on`, `discount_kind` (`none`, `percent`, `fixed`, `scholarship`), `discount_value`, `due_day`, `notes` | Uma assinatura aberta por aluno (índice parcial). Histórico guardado: trocar de plano encerra a anterior. Bolsa = 100% |
| `invoices` | `student_id`, `subscription_id`, `competence` (primeiro dia do mês), `due_on`, `amount_cents` (cópia do valor já com desconto), `status` (`open`, `paid`, `cancelled`), `cancel_reason`, `generated_by/at` | Uma por assinatura e competência (único). Valor copiado na geração: imutável depois (D-S5-3). "Vencida" é calculado (aberta e `due_on` antes de hoje), não guardado |
| `payments` | `invoice_id`, `amount_cents`, `paid_on`, `method` (`pix`, `cash`, `card`, `transfer`, `other`), `reference`, `recorded_by/at`, `reversed_by/at`, `reversal_reason` | **Imutável**, como o histórico de graduação: só o estorno, uma vez, com motivo. O status da mensalidade é recalculado na mesma transação |

- Escrita só por RPC `SECURITY DEFINER` com `search_path = ''`, `require_role` com lista literal e trava da linha (`for update`). Chaves compostas `(academy_id, ...)`, RLS só de SELECT, grants explícitos, auditoria nas quatro tabelas, CHECKs com nome (o db-mirror lê).
- **RPCs:** `save_membership_plan`, `set_plan_archived`, `subscribe_student` (abre ou troca o plano), `end_subscription`, `generate_invoices(academy, competence)` (idempotente: gera só o que falta), `cancel_invoice(invoice, reason)`, `record_payment(invoice, amount_cents, paid_on, method, reference)`, `reverse_payment(payment, reason)`, `finance_summary(academy, from, to)` (números do painel e da tela).
- **Seed sintético:** 3 planos, assinaturas para a maioria dos alunos (com um desconto, uma bolsa e um aluno sem plano), mensalidades dos últimos 3 meses com pagos, abertos, vencidos, um parcial (se a D-S5-2 aprovar) e um estorno.

## 4. Permissões (proposta)
| Ação | Dono | Admin | Professor | Financeiro |
|---|---|---|---|---|
| Ver planos, assinaturas, mensalidades e pagamentos | ✅ | ✅ | ❌ | ✅ |
| Criar e editar planos | ✅ | ❌ | ❌ | ✅ (D-S5-5) |
| Ligar aluno a plano, desconto e bolsa | ✅ | ❌ | ❌ | ✅ |
| Gerar mensalidades, registrar pagamento | ✅ | ❌ | ❌ | ✅ |
| Cancelar mensalidade, estornar pagamento | ✅ | ❌ | ❌ | ✅, com motivo |
| Painel com receita e inadimplência | ✅ | ✅ | ❌ | ✅ |

O professor não vê dinheiro de ninguém (SECURITY.md: o financeiro não vê avaliação privada; o simétrico vale para o professor e os pagamentos). O admin, pela D-S5-5, só consulta.

## 5. Regras de negócio
1. **Valor da mensalidade:** plano menos o desconto da assinatura (percentual arredondado para o centavo mais próximo, ou valor fixo), nunca negativo; bolsa = 0, e mensalidade de valor zero não é gerada (o aluno bolsista aparece como "Bolsa" na lista).
2. **Competência e vencimento:** a competência é o mês; o vencimento é o `due_day` da assinatura (padrão da academia nas configurações, D-S5-4) naquele mês; dia 31 em mês de 30 dias vence no último dia.
3. **Geração:** `generate_invoices` cria, para a competência, uma mensalidade por assinatura ativa em algum dia do mês. Rodar de novo não duplica. Aluno que entra no meio do mês: valor cheio ou proporcional pela D-S5-1.
4. **Pagamento:** soma dos pagamentos ativos ≥ valor → `paid`. Pagamento parcial pela D-S5-2. Data do pagamento não pode ser futura. Valor sempre em centavos, maior que zero.
5. **Estorno:** só o dono ou o financeiro, com motivo de 10 a 300 caracteres; a mensalidade volta para `open` se a soma ficar abaixo do valor. Nada se apaga.
6. **Cancelamento:** mensalidade sem pagamento ativo pode ser cancelada com motivo (aluno trancou, cobrança errada); com pagamento, estorne antes.
7. **Multa e juros:** pela D-S5-3 (recomendação: desligados no MVP).
8. **Inadimplência (OUTCOMES):** valor vencido em aberto ÷ valor vencido no período, no fuso da academia; mostrada com o período e a fórmula.
9. **Aluno trancado, inativo ou cancelado:** a assinatura continua até alguém encerrá-la; a tela avisa quando um aluno inativo ainda tem assinatura aberta (não encerra sozinho: decisão humana).

## 6. Telas (mobile primeiro, visual da versão 2 do design se já aprovada; senão, o atual)
- **Financeiro (`/finance`):** resumo do mês (previsto, recebido, em aberto, vencido), filtros (mês, situação, busca), lista de mensalidades com aluno, plano, vencimento e situação com ícone e texto; ação "Registrar pagamento" (folha no celular, com valor sugerido, data de hoje e forma de pagamento) e "Gerar mensalidades de {mês}" com a contagem antes de confirmar.
- **Planos (`/finance/plans`):** lista e formulário (nome, valor em reais com máscara, descrição), arquivar.
- **Ficha do aluno:** seção "Mensalidades" (plano atual, desconto, próximas e últimas mensalidades, pagamentos e estornos) para dono, admin e financeiro; o professor não vê a seção.
- **Início:** o painel da academia para dono, admin e financeiro: alunos ativos e novos no mês, receita prevista e recebida, inadimplência, frequência média dos últimos 30 dias, prontos para avaliação; cada número com a fonte e o período, sem projeção inventada.
- **Menu:** "Financeiro" para dono, admin e financeiro.

## 7. Critérios de aceitação
| # | Critério | Prova |
|---|---|---|
| F1 | Valores sempre corretos em centavos (desconto percentual, fixo, bolsa, arredondamento, dia 31) | pgTAP com tabela de exemplos e unitários do formatador de reais |
| F2 | Gerar mensalidades é idempotente e respeita início e fim da assinatura | pgTAP; E2E rodando duas vezes |
| F3 | Pagamento e estorno imutáveis, com quem, quando e motivo; status recalculado na mesma transação | pgTAP (UPDATE/DELETE recusados) e sabotagens |
| F4 | Matriz de papéis nos dois lados; professor sem acesso a dinheiro | pgTAP, db-mirror e E2E |
| F5 | Isolamento entre academias nas quatro tabelas e nas RPCs | pgTAP por UUID conhecido |
| F6 | Painel com dados reais do banco, a fonte e o período de cada número | E2E comparando com a RPC |
| F7 | No celular, o financeiro registra um pagamento em poucos toques | E2E no projeto mobile |
| F8 | Dois registros de pagamento ao mesmo tempo na mesma mensalidade não passam do valor (com a D-S5-2) | E2E com dois clientes |
| F9 | Lint, tipos, testes, build, revisão de segurança e de UX, documentação | saída dos comandos e relatório |

## 8. Riscos
- **Regras da academia do piloto:** valores, vencimento, multa e bolsas vêm da entrevista com o mestre (D10). Tudo que é dado se ajusta sem migration; multa e juros pedem migration se forem ligados depois.
- **Dinheiro é sensível (LGPD e confiança):** professor sem acesso; estornos e cancelamentos auditados; nada de valor em URL.
- **Prazo:** o roadmap divide 08–12/01 com a graduação, que já está pronta. A linha de corte, se apertar: primeiro sai o painel completo (fica o resumo do financeiro), depois a seção na ficha; testes e imutabilidade não saem.

## 9. Decisões para o fundador (com recomendação)
| ID | Pergunta | Alternativas | Recomendação | Quando |
|---|---|---|---|---|
| D-S5-1 | Aluno que entra no meio do mês paga o mês cheio? | Proporcional aos dias | **Cheio, com a opção de lançar a primeira mensalidade com desconto pontual.** Mais simples de explicar; a maioria das academias cobra cheio | Antes de começar |
| D-S5-2 | Aceita pagamento parcial? | Só integral | **Aceita parcial** (a mensalidade fica "Parcial" até completar). Acontece no balcão ("paguei metade agora") | Antes de começar |
| D-S5-3 | Multa e juros por atraso? | 2% de multa e 1% ao mês (limites do CDC) | **Desligados no MVP**, só o aviso de vencida. Ligar depois pede migration e a opinião jurídica | Antes de começar |
| D-S5-4 | Dia de vencimento | Um dia para a academia toda; por aluno | **Padrão da academia nas configurações, com troca por aluno** na assinatura | Pode ser depois |
| D-S5-5 | Quem mexe no financeiro? | Admin também | **Dono e financeiro gravam; admin só consulta.** Dinheiro com menos mãos; o admin cuida da operação | Antes de começar |
| D-S5-6 | Cobranças avulsas (taxa de exame, uniforme, evento)? | Só mensalidade | **Só mensalidade nesta sprint**; avulsas na seguinte, se o piloto pedir | Pode ser depois |
