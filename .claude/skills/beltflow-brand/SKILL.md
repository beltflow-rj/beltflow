---
name: beltflow-brand
description: Aplica a identidade visual da BeltFlow (logotipo, cores Tatame azul, tipografia Manrope, voz, ícones, imagem e movimento) a qualquer coisa feita para a empresa ou para o app. Use para telas e componentes do produto, landing pages, posts, apresentações, certificados, e-mails, patches e materiais impressos.
---

# BeltFlow, identidade v3

Marca de gestão para academias de Jiu-Jitsu. Posicionamento: "a gestão feita por quem é do tatame". Slogan: **Menos burocracia. Mais Jiu-Jitsu.**

Antes de criar qualquer coisa, leia a referência do que você está fazendo:

| Fazendo | Leia |
|---|---|
| Qualquer uso do logotipo ou do símbolo | `references/logo.md` |
| Cores, temas claro/escuro, graduação, estados | `references/colors.md` |
| Texto, títulos, escala | `references/typography.md` |
| Qualquer texto da marca (UI, post, e-mail) | `references/voice.md` |
| Fotos, ilustração, ícones, grafismo, animação | `references/imagery-motion.md` |

Regras que valem sempre:
1. **Nunca redesenhe nem redigite o logotipo.** Use os arquivos de `brand/logo/` (SVG) ou `brand/exports/` (PNG, PDF, AI). No app, use o componente `src/components/brand/logo.tsx`.
2. A marca funciona em preto e branco. A cor é informação, não enfeite.
3. Evite os sinais de design genérico: rótulo em caixa-alta espaçada acima do título, pontos médios como separador, uma palavra do título pintada de outra cor, fundo quase preto com um único acento chamativo.
4. Contraste mínimo WCAG AA. Os valores medidos estão em `references/colors.md`.

Fonte da verdade: `brand/BRAND.md` e o manual `brand/exports/beltflow-manual-de-marca-v3.pdf`. Geometria: `brand/scripts/` (`build_v3.py` regenera tudo).
