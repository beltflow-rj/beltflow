# Fontes
- **Manrope** (variável, 200–800, subconjunto latino): família única da interface e da comunicação. SIL Open Font License 1.1.
- **Manrope estática em TTF** (`Manrope-Regular.ttf`, `Manrope-SemiBold.ttf`, `Manrope-Bold.ttf`): usada só no PDF do certificado (Sprint 06a), embutida e recortada pelo `pdfkit`. A versão variável em WOFF2 não serve para PDF.
  - **Origem:** repositório oficial da fonte, `googlefonts/manrope`, pasta `fonts/ttf/`, no commit `6f81ebecdf65e4463b798cc07b16a4f8d5216917` (o mesmo que o `google/fonts` registra como fonte da Manrope).
  - **Cobertura:** 742 glifos, latim estendido (inclui "ã", "ç", "ü", "Ł"), sem tabela `fvar` (estática de verdade). Conferido com o `fontkit`.
  - **Licença:** SIL Open Font License 1.1, texto em `OFL.txt` (copiado do mesmo commit).
  - **sha256:**
    - `Manrope-Regular.ttf`: `2d9a9960fd191a7f1d9060768818074dd2b76ba84a64a35efd2c22bf39030903`
    - `Manrope-SemiBold.ttf`: `e80a2c37e47ec09bff5a9960257bf9001e87d5fb7bf35719ef4958763a0c70ac`
    - `Manrope-Bold.ttf`: `2da33eb378d59e6314ed7afdfa837cdcb60e41ac8b1f5d3c4909471b95fcf7d9`
  - Trocar um desses arquivos muda os bytes do PDF: suba a `RENDER_VERSION` em `src/lib/certificates/types.ts`.
- **Inter**: usada só na prancha de conceitos (histórico). SIL Open Font License 1.1.

O logotipo é lettering próprio (`brand/scripts/lettering.py`) e não depende de fonte.
