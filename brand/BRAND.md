# BeltFlow — identidade visual v3

**Aprovada pelo fundador em 18/12/2026:** rota **Fluxo** com o tema **Tatame azul**. Substitui as versões anteriores (a v2, "f" com nó, foi descartada e só existe na branch `feature/brand-identity-v2`).

- **Estratégia e filosofia:** `strategy/BRIEF.md`, `strategy/DESIGN_PHILOSOPHY.md`.
- **Manual (11 seções):** `exports/beltflow-manual-de-marca-v3.pdf` (fonte: `guidelines/index.html`).
- **Arquivos:**
  - `logo/`: SVG.
  - `exports/ai/`, `exports/pdf/`: salvos pelo Adobe Illustrator 2027.
  - `exports/png/`: gerados dos SVGs por `scripts/export-png.mjs`.
  - `templates/`: post e story.
  - `tokens/beltflow-tokens.json`.
- **Regras para o Claude e para a equipe:** `.claude/skills/beltflow-brand/` (logo, cores, tipografia, voz, imagem e movimento).
- **Exploração:** `concepts/` guarda as três rotas e os quatro temas apresentados para escolha (histórico da decisão).

## Regenerar
```
python brand/scripts/build_v3.py          # SVGs, templates e tokens
npm run brand:png                         # PNGs, favicon.ico e ícones do app, direto dos SVGs
npm run brand:png -- --check              # só confere se cada imagem bate com o SVG
python brand/scripts/concept_board.py     # (histórico) pranchas de conceito
```
Exportações para o Illustrator: abrir cada SVG de `logo/` e salvar como .ai e PDF (feito por automação COM e ExtendScript, documentado em `docs/DECISIONS.md`, ADR-0008).
