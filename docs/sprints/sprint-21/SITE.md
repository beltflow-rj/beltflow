# Sprint 21d: a página de vendas

> 26/12/2026. Plano: `docs/sprints/SPRINT_21_PLAN.md`, itens 14 e 15, escolhas VP1, VP2, VP3 e VP9. Sem migration.

## O que entrou
- **Página inicial nova** (`src/app/page.tsx`): o que resolve, quatro telas do app, o que mais vem, os três preços, nove perguntas e o rodapé.
- **Quero conhecer** abre o WhatsApp da BeltFlow com a mensagem pronta. O número vem de `NEXT_PUBLIC_SALES_WHATSAPP` (`.env.example`). Vazio ou errado, o botão não aparece: a ação vira **Entrar**, e nenhum texto manda tocar no que não existe. Mudou o número, é preciso publicar de novo.
- **Quem já entrou** continua com **Abrir o painel**, sem o botão de venda.
- **Política de privacidade** em `/privacidade`, em rascunho, com o que falta entre colchetes.
- **Título, descrição e imagem de compartilhamento** só da página inicial. O site de cada academia não herda a imagem da BeltFlow.
- **`npm run cloud:preflight`** confere o formato do número, se ele existir.

As telas são do app local com a Academia Demo. Para refazer: `node docs/sprints/sprint-21/capture-site.mjs http://localhost:3131`, e olhe as imagens antes de commitar.

## Escolhas feitas na construção (a confirmar)
| | Escolha | Por quê |
|---|---|---|
| S1 | Saiu o botão "Criar conta" da página inicial | A academia começa por conversa (VP3), e conta sem convite não abre nada. "Criar conta" continua na tela de entrar e nos convites |
| S2 | A página só aparece no Google quando o número existir | Antes disso ela não atende ninguém. `/privacidade` fica fora da busca enquanto for rascunho |
| S3 | Os preços ficam em `src/lib/sales/plans.ts`, e não vêm do banco | Visitante não lê o catálogo, e abrir isso pediria migration. Um teste compara com a migration `20261230000100` |
| S4 | Número errado some com o botão, sem derrubar o app | É o mesmo app que as academias usam |
| S5 | As telas aparecem sempre na versão Claro, também no Escuro e no Azul | Visitante vê o Claro. Três jogos de imagens só serviriam a quem já é cliente |
| S6 | "(fictício)" continua à vista nos nomes das telas | É a tela de verdade, sem retoque |

## O catálogo que o dono vê
Já dizia "Todos os recursos do BeltFlow, como em todos os planos" em Assinatura e em Plataforma, Planos. **Nada mudou.** `featuresForDisplay` só decide a linha do suporte prioritário. No banco, a lista do Belt Start ainda tem 6 recursos, mas nenhuma tela a mostra e nada é bloqueado por ela. Igualar pede uma versão nova do plano, na Plataforma.

## Onde cada promessa foi conferida
| Promessa | Onde |
|---|---|
| Preço, limite e 14 dias de teste | `20261230000100_platform_billing.sql` (catálogo e `default_trial_days`), teste `sales-plans.test.ts` |
| Passou do limite, nada trava, o app avisa | `39_platform_billing.sql` (H15), aviso `over_limit`, `settings/subscription/page.tsx` |
| Chamada num toque, aula extra e experimental | `attendance/[sessionId]/page.tsx`, `extra-session-form.tsx` |
| Marcar sem internet, com a chamada aberta | `components/classes/roll-store.ts`, `tests/e2e/roll-offline.spec.ts` |
| Quem parou de vir aparece em Ações | `lib/actions/domain.ts` ("Sem treinar") |
| Quem atrasou e a mensagem pronta no WhatsApp | `finance/overdue/page.tsx`, `lib/finance/overdue.ts`, `whatsapp-link.tsx` |
| Caixa do dia, da semana e do mês, e recibo | `finance/cash/page.tsx`, `receipt-button.tsx` |
| O aluno não paga pelo app | O portal diz "O pagamento é feito direto com a academia", e a baixa é da equipe |
| Portal: faixa, frequência, mensalidades, horários e certificados | `components/portal/view.ts` (`PORTAL_TABS`) |
| Responsável só vê o filho depois de conferido; menor não tem conta | `20261226000100_portal.sql` (`verified_at`, `is_minor_on`) |
| Critérios da academia, e só o mestre aprova | `graduation/rules/page.tsx`, `approve_graduation` em `20261221000100_graduation.sql` |
| Certificado em PDF, com logo e nome do mestre | `lib/certificates/render.ts`, `types.ts` |
| Site, turmas, horários e pedido de aula; a equipe BeltFlow monta | `app/a/[slug]/page.tsx`, `site-schedule.tsx`, `lib/data/site.ts` |
| Interessados com o próximo passo | `components/leads/view.ts` |
| Aplicativo pelo navegador, com nome e ícone aprovados pelo dono | `academy-app/install-guide.tsx`, `approve_academy_app_look` em `20270101002700_academy_app.sql` |
| Avisos no celular, iguais com ou sem personalização | `lib/notices/domain.ts` (nenhuma regra olha a aparência) |
| Mural por turma | `announcement-form.tsx` |
| Campeonatos e quadro de medalhas | `championships/medals/page.tsx`, `lib/championships/domain.ts` |
| Resultados com a conta explicada | `components/results/view.ts` |
| Planilha com conferência antes de gravar | `student-import-flow.tsx` |
| O dono baixa os dados | `settings/export/page.tsx` (até 3 por hora) |

**Dependem de gente, e não do código:** o suporte prioritário e a conversa para começar.

## Limites
- **Mudou o preço na Plataforma?** Mude também em `src/lib/sales/plans.ts`: a página não acompanha sozinha, e o teste só compara com o catálogo inicial.
- **Os R$ 100 da personalização** estão anunciados, mas a linha na fatura é da 21c.
- **Os avisos no celular** só funcionam com as chaves de envio configuradas na nuvem (Sprint 20b).
- **A política** descreve o app de hoje. A Stripe (21c) e os e-mails de erro (21a) pedem revisão do texto. Antes de vender, preencher os colchetes: a página é pública.
- **O WhatsApp de verdade** não foi testado: não há número. Os testes usam um fictício e conferem só o link.
- **A prévia do link no WhatsApp** não foi vista num celular.

## Provas (26/12/2026)
| Prova | Resultado |
|---|---|
| Unitários | 312 arquivos, 8.132 testes passaram, 4 pulados de antes |
| Tipos, lint e build | Sem erro (um aviso antigo do lint) |
| Navegador, `sales.spec.ts` | 12 de 12 sem número e 12 de 12 com número fictício, no computador e no celular; 6 de 6 no motor do Safari, com número |
| Specs antigos que passam pela página inicial | 6 de 6: largura no celular, toque de 44 px e versões visuais. Nenhum precisou mudar |
| Contraste e leitor de tela (axe-core) | 12 telas (duas páginas, três versões, 360 e 1280 px), nenhuma violação |
| Visita | Nenhum cookie, nada guardado no navegador, nenhuma chamada a outro site e nenhuma violação da CSP |
