# Design system
BeltFlow — Menos burocracia. Mais Jiu-Jitsu. Wordmark BELT branco / FLOW laranja em fundo preto como direção conceitual, não logo final.
| Token | Hex |
|---|---|
| Tatame | #101010 |
| Grafite | #202124 |
| Energia | #E45735 |
| Kimono | #F5F5F0 |
| Neutro | #858585 |
Space Grotesk para títulos, Inter para UI. Premium, esportivo, minimalista, responsivo, claro/escuro, contraste acessível, foco visível, navegação por teclado. Não usar cor como único indicador. Estados loading, empty, erro, sucesso. Chamada mobile com poucos toques.

## Telas
Dashboard mestre: alunos ativos, receita prevista/recebida, inadimplência, frequência, gráfico de crescimento, central de ações. Aluno: faixa visual e graus, tempo, treinos, presença, horários, certificados e mensalidades. Responsável: seletor de filhos. Certificado: logo, título, nome, graduação, data, assinaturas, QR opcional; modelo A4 configurável. Site público: hero, CTA aula experimental, modalidades Kids/adultos/iniciantes, equipe, fotos, horários, endereço e formulário. CRM: funil e histórico. Avaliação: barras individuais sem ranking público. Super Admin: métricas e academias. Dados demonstrativos apenas em ambiente de demonstração.

## Implementação (Sprint 01)
Tokens em `src/app/globals.css`; desde a Sprint 13, três versões escolhidas pela pessoa (`docs/design/DESIGN_V2.md`); a tabela abaixo é da Sprint 01, histórica. Contraste medido (WCAG 2.x):
| Uso | Cores | Contraste | Resultado |
|---|---|---|---|
| Primário modo claro (botão) | branco sobre `#B93E22` (Energia profunda) | 5,56:1 | AA |
| Primário modo escuro (botão) | `#101010` sobre `#E45735` | 5,18:1 | AA |
| Energia sobre branco | `#E45735` / `#FFFFFF` | 3,68:1 | Reprovado para texto normal → só detalhes/wordmark |
| Texto secundário claro | `#5F5F5F` sobre Kimono | 5,84:1 | AA (Neutro `#858585` = 3,37:1, reprovado) |
| Texto secundário escuro | `#A3A3A3` sobre Tatame | 7,54:1 | AAA |
Acessibilidade aplicada: link "Pular para o conteúdo", foco visível global, labels associados, erros com `aria-invalid`/`aria-describedby`, mensagens com ícone + texto (não só cor), alvos de toque ≥ 40–44 px, `lang="pt-BR"`. Verificado por teste E2E: nenhuma página com rolagem horizontal em celular (Pixel 7).
Escolha manual: Minha conta → Aparência (Sprint 13).

## Identidade v3 (18/12/2026), substitui o que está acima
A identidade oficial é a v3 (rota Fluxo, tema Tatame azul). Fonte da verdade: `brand/BRAND.md`, o manual `brand/exports/beltflow-manual-de-marca-v3.pdf` e a skill `.claude/skills/beltflow-brand/`. Os tokens Tatame, Energia e Kimono e o wordmark "BELT/FLOW" descritos acima estão obsoletos.
