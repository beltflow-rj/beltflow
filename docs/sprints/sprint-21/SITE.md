# Sprint 21d: a página de vendas

> 26/12/2026. Plano: `docs/sprints/SPRINT_21_PLAN.md`, itens 14 e 15, escolhas VP1, VP2, VP3 e VP9. Sem migration.

## A chave: desligada por padrão
`SALES_PAGE=on` (só no servidor) troca a página inicial pela de vendas e abre `/privacidade` (`src/lib/sales/gate.ts`). Só vale com um número certo em `NEXT_PUBLIC_SALES_WHATSAPP`.

| Situação | Página inicial | `/privacidade` |
|---|---|---|
| Sem a chave, ou com a chave e sem número certo | A de antes, igual, com "Criar conta" | 404 |
| Chave e número, na produção, com a política em rascunho | A de antes | 404 |
| Chave e número, na prévia ou no computador | A de vendas | O rascunho, com o aviso |
| Chave e número, na produção, com a política pronta | A de vendas | A política |

`npm run cloud:preflight` recusa a chave ligada sem o número, sem as chaves dos avisos (a página promete os avisos) ou com colchete ou "rascunho" na política. **Nas prévias,** só pede o número. Passo a passo: `docs/CLOUD_RUNBOOK.md`, seção 6d.

## O que entrou
- **Página de vendas** (`src/components/sales/sales-home.tsx`): o que resolve, telas do app, o que mais vem, os três preços, dez perguntas e o rodapé. No celular, a tela do alto é a do celular.
- **Quero conhecer** abre o WhatsApp da BeltFlow com a mensagem pronta. Quem já entrou vê **Abrir o painel**, sem o botão de venda.
- **Quem entrou e não tem academia** vê, na tela que manda pedir convite, "Quero conhecer o BeltFlow para a minha academia". Só com a página ligada.
- **Política de privacidade,** rascunho 2, completada pelo inventário de dados (4.10, 4.13 a 4.15).
- **Título, descrição e imagem de compartilhamento** só da página de vendas. O site de cada academia não herda a imagem.

As telas são do app local com a Academia Demo. Para refazer: `node docs/sprints/sprint-21/capture-site.mjs http://localhost:3131`, e olhe as imagens antes de commitar. Se a página continuar com a imagem antiga, apague `.next/cache/images`.

## Escolhas feitas na construção (a confirmar pelo fundador)
| | Escolha | Por quê |
|---|---|---|
| **S1** | (**confirmado pelo fundador em 26/12/2026**) **"E depois dos 14 dias?"** O teste é grátis e não pede cartão. Se quiser continuar, a primeira mensalidade vence depois do teste. Se não quiser, é só avisar, e a BeltFlow encerra sem cobrar | O banco já faz assim: a primeira fatura vence no dia seguinte ao fim do teste. **Quem encerra é a equipe, à mão:** sem encerrar, a fatura pode sair |
| **S2** | (**confirmado pelo fundador em 26/12/2026**) **"Suporte prioritário: respondemos primeiro"** | Diz o que é, sem prometer prazo. Depende de gente: o app não põe o Belt Elite na frente |
| S3 | Na página de vendas não há "Criar conta" | A academia começa por conversa (VP3). Continua na tela de entrar e nos convites |
| S4 | A página de vendas pode aparecer no Google; a de antes, não | `/privacidade` só entra na busca quando deixar de ser rascunho |
| S5 | Os preços ficam em `src/lib/sales/plans.ts`, e não vêm do banco | Visitante não lê o catálogo, e abrir isso pediria migration. Um teste compara com a migration `20261230000100` |
| S6 | As telas aparecem sempre na versão Claro, também no Escuro e no Azul | Visitante vê o Claro |
| S7 | "(fictício)" continua à vista nos nomes das telas | É a tela de verdade, sem retoque |

## O catálogo que o dono vê
Já dizia "Todos os recursos do BeltFlow, como em todos os planos" em Assinatura e em Plataforma, Planos. **Nada mudou.** `featuresForDisplay` só decide a linha do suporte prioritário. No banco, a lista do Belt Start ainda tem 6 recursos, mas nenhuma tela a mostra e nada é bloqueado por ela. Igualar pede uma versão nova do plano, na Plataforma.

## Onde cada promessa foi conferida
| Promessa | Onde |
|---|---|
| Primeira mensalidade depois do teste, e encerrar no teste | `20261230000300_billing_review_fixes.sql` (`trial_ends_on + 1`), `subscriptionActionsFor` em `lib/billing/domain.ts` |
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
| O dono baixa os principais dados, e a tela diz o que não vem | `settings/export/page.tsx`, `EXPORT_EXCLUDED` em `lib/export/academy.ts` |

**Dependem de gente, e não do código:** o suporte prioritário e a conversa para começar.

## Limites
- **Mudou o preço na Plataforma?** Mude também em `src/lib/sales/plans.ts`: a página não acompanha sozinha, e o teste só compara com o catálogo inicial.
- **Os R$ 100 da personalização** estão anunciados, mas a linha na fatura é da 21c.
- **A política conta com a 21a:** o e-mail de erro à equipe está na `feature/sprint-21a-alerts`. Publicar a página antes dela deixaria essa frase sobrando. A Stripe (21c) pede revisão do texto.
- **Falta no inventário (4.13):** com os avisos, a aba guarda também o código da conta (`beltflow.push-owner`, em `device-memory.ts`). A política já diz.
- **No CI, o navegador roda só o lado desligado.** O lado ligado é rodado à mão, com as variáveis do começo do `sales.spec.ts`; os unitários cobrem os dois.
- **O WhatsApp de verdade** não foi testado: não há número. Os testes usam um fictício e conferem só o link.
- **A prévia do link no WhatsApp** não foi vista num celular.

## Provas (26/12/2026)
| Prova | Resultado |
|---|---|
| Unitários | 312 arquivos, 8.146 testes passaram, 4 pulados de antes. Em duas rodadas com a máquina cheia, 1 falhou; na segunda foi o PDF de todas as faixas, que passou do tempo e passou sozinho. A causa da primeira não foi vista. A rodada boa usou 6 processos |
| Tipos, lint e build | Sem erro (um aviso antigo do lint) |
| `sales.spec.ts`, desligada | 4 de 4 no computador e no celular; 2 de 2 no motor do Safari |
| `sales.spec.ts`, ligada com número fictício | 12 de 12 no computador e no celular; 6 de 6 no motor do Safari |
| Produção com rascunho, e chave sem número | Página de antes e `/privacidade` 404, no app montado |
| Specs antigos que passam pela página inicial | 5 de 5, com a chave desligada e com ela ligada. Nenhum precisou mudar |
| Contraste e leitor de tela (axe-core) | 12 telas (duas páginas, três versões, 360 e 1280 px), nenhuma violação |
| Visita à página de vendas | Nenhum cookie, nada guardado no navegador, nenhuma chamada a outro site e nenhuma violação da CSP |

O link da tela sem academia só foi provado nos unitários: o banco de teste não tem conta sem academia, e criar uma gravaria nele.
