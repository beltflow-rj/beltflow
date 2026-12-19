# Sprint 05: capturas das telas

Geradas por `capture.mjs` (nesta pasta), só leitura, com os dados fictícios do seed (`npm run db:reset`), o app de produção local (`npx next build && npx next start -p 3000`) e o navegador em português (fuso America/Sao_Paulo). A folha de pagamento e a confirmação da geração são abertas, mas nada é enviado. As capturas atuais são as de depois das correções da revisão de UX e marca da Sprint 05.

`f` = computador (1280 px); `m` = celular (375 px, tela 2x). A página inteira, exceto a folha de pagamento (só a tela visível).

| Arquivo | Tela | Quem |
|---|---|---|
| `f01-financeiro-dono.png` | Financeiro, mês atual | dono |
| `f02-financeiro-mes-passado-dono.png` | Financeiro, mês passado (vencidas, parciais, estorno) | dono |
| `f03-folha-pagamento-dono.png` | Folha "Registrar pagamento" aberta | dono |
| `f04-gerar-confirmacao-dono.png` | Mês seguinte: resumo vazio e confirmação de "Gerar mensalidades" | dono |
| `f05-planos-dono.png` | Planos, com edição e vencimento padrão | dono |
| `f06-ficha-mensalidades-dono.png` | Ficha do aluno com pagamento estornado, seção Mensalidades | dono |
| `f07-inicio-dono.png` | Início com o painel da academia | dono |
| `f08-financeiro-financeiro.png` | Financeiro, mês atual | financeiro |
| `f09-inicio-financeiro.png` | Início com o painel (sem graduação, frequência só em %) | financeiro |
| `f10-planos-admin.png` | Planos só para consulta | admin |
| `f11-ficha-mensalidades-admin.png` | Ficha, Mensalidades só para consulta | admin |
| `f12-inicio-professor.png` | Início sem painel e sem dinheiro | professor |
| `m01-financeiro-financeiro.png` | Financeiro, mês atual | financeiro |
| `m02-financeiro-mes-passado-financeiro.png` | Financeiro, mês passado | financeiro |
| `m03-folha-pagamento-financeiro.png` | Folha "Registrar pagamento" (folha de baixo) | financeiro |
| `m04-gerar-confirmacao-financeiro.png` | Mês seguinte: confirmação de "Gerar mensalidades" | financeiro |
| `m05-planos-financeiro.png` | Planos | financeiro |
| `m06-ficha-mensalidades-financeiro.png` | Ficha com pagamento estornado | financeiro |
| `m07-inicio-financeiro.png` | Início com o painel | financeiro |
| `m08-financeiro-dono.png` | Financeiro, mês atual | dono |
| `m09-inicio-dono.png` | Início com o painel | dono |
| `m10-planos-admin.png` | Planos só para consulta | admin |
| `m11-ficha-mensalidades-admin.png` | Ficha, Mensalidades só para consulta | admin |
| `m12-inicio-professor.png` | Início sem painel | professor |

Observação: o campo de data aparece como mês/dia/ano nas capturas porque o Chromium sem interface desenha o calendário no idioma do próprio programa; num celular em português ele aparece como dia/mês/ano. O valor enviado é sempre AAAA-MM-DD.

Para refazer só algumas: `node docs/sprints/sprint-05/capture.mjs f01 m03` (prefixos).
