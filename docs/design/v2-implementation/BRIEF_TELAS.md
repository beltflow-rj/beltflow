# Design v2 — instruções comuns para as frentes de tela

Branch: `feature/design-v2`. A fundação já está pronta: tokens, `AppShell`, `PageHeader`/`ActionLink`, `HighlightCard`/`HighlightLink`, `StatCard`, `Beltinho`, `Sheet`, `Button variant="action"` e `BeltChip`. As props estão em `docs/design/DESIGN_V2.md`, seção "Fundação implementada".

## Leia antes
- `CLAUDE.md`;
- `docs/design/DESIGN_V2.md`;
- as 5 referências em `docs/design/referencias-v2/` (abra com o Read tool);
- a Visão geral pronta, como exemplo: `src/app/app/[academySlug]/page.tsx` e a captura `docs/design/v2-implementation/depois-visao-geral-dono-computador.png`.

Use as skills `beltflow-brand` (obrigatória), `impeccable`, `high-end-visual-design` e `emil-design-eng`.

## Regras
- **O que muda:** só a apresentação. A lógica de dados, as permissões, as Server Actions e as rotas ficam iguais.
- **Cada tela:**
  - `PageHeader` com no máximo uma ação principal laranja;
  - um `HighlightCard` com o Beltinho quando fizer sentido para a mensagem da tela, na pose certa (manual: Faixa para graduação, Oss/Piscada para tudo em dia, Guarda para chamar à ação, Vitória para conquista, Dúvida para estado vazio, Tristeza para erro);
  - cartões, tabelas leves com avatar e nome em destaque, a faixa como informação com o `BeltChip`, e estados vazios com o Beltinho em Dúvida quando couber.
- **Nada inerte**, números só reais, foto da academia ou iniciais.
- **Celular primeiro:** alvos de 44 px, sem rolagem horizontal em 375 px, contraste AA, `prefers-reduced-motion`.
- **Componentes compartilhados:** **não mexa** em `src/components/app/**`, `src/components/ui/**` nem em `globals.css`. Se precisar de uma mudança neles, descreva-a no relatório final. Você pode criar componentes novos dentro das pastas da sua frente.
- **Servidor:** já existe um servidor de desenvolvimento no ar em http://localhost:3000, com o seed. Os usuários estão no `CLAUDE.md` e a senha é `BeltFlow2026`. Use-o para as capturas com Playwright, num script seu em `docs/design/v2-implementation/<frente>/capture.mjs`, gerando o antes (se ainda der) e o depois, no computador e no celular.
- **Proibido:** `db:reset`, `test:db`, `next build`, outro servidor e E2E. Também não grave nada no banco: só leitura. As capturas não podem emitir, pagar nem salvar.
- **Testes:** se um E2E depender de um texto que você mudou, atualize o spec, mas não rode; o coordenador roda.
- **Conferência:** rode `npx tsc --noEmit`, o eslint dos seus arquivos e os vitest afetados.
- **Commits:** pequenos, em inglês, terminando em "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>", só com `git add <arquivos da sua frente>`. Não faça push.
- **No fim, responda com:**
  - as telas feitas;
  - as decisões;
  - os pedidos para os componentes compartilhados;
  - os specs E2E alterados;
  - os commits;
  - as capturas.
