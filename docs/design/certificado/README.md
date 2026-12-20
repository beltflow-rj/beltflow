# Maquetes do certificado de graduação (Sprint 06a, frente DESIGN)

Três modelos que o dono da academia escolhe: `classic`, `modern` e `minimal`. Todos em A4 deitado, para imprimir e assinar à mão, só com Manrope (Regular, SemiBold e Bold) e com desenhos que a biblioteca de PDF faz (retângulos, linhas, arcos).

| Modelo | Ideia |
|---|---|
| `classic` (clássico) | moldura dupla no destaque, com quadrados e arcos nos cantos, divisor com losango; tudo centrado |
| `modern` (moderno) | barra lateral cheia no destaque, texto à esquerda, nome grande, logo no canto superior direito |
| `minimal` (mínimo) | sem moldura, um fio curto de destaque, a faixa como única cor forte; fio fino separa o rodapé |

## Arquivos
- `classic.html`, `modern.html`, `minimal.html`: cada um com 3 páginas em escala real (mm), empilhadas: **adulto** (faixa azul, 2º grau, logo, linhagem, 2 assinaturas extras), **infantil** (faixa cinza e branca, nome longo, sem logo, sem linhagem, sem assinaturas extras) e **limite** (todos os campos no tamanho máximo). Imprimir pelo navegador sai uma página A4 deitada por certificado.
- `layouts.js`: as medidas de cada modelo (fonte única). `certificate.js`: o desenho e as regras de quebra. `data.js`: dados fictícios no formato do snapshot.
- `LAYOUT_SPEC.md`: **o que a frente PDF implementa**, com posições em mm, fontes em pt, cores, espessuras e como o texto quebra.
- `png/<modelo>-<caso>.png`: as 9 capturas (2245 × 1587 px, 2× a escala real).
- `assets/logo-academia-exemplo.svg`: logo fictício de academia (no app, o dono envia PNG ou JPG).

## Gerar de novo os PNGs
```
node docs/design/certificado/capture.mjs
```
Usa o Chromium do Playwright do projeto. A fonte vem de `brand/fonts/Manrope-Variable-latin.woff2`.

## Decisões de desenho (para o fundador confirmar)
- A assinatura principal (quem aprovou) é sempre a primeira, da esquerda para a direita, com "Aprovou a graduação" embaixo da faixa dela.
- O rodapé diz "Gerado pelo BeltFlow" em texto pequeno, não o logotipo (o logotipo tem 25 mm de largura mínima impressa).
- A cor de destaque escolhida pelo dono pinta molduras e ornamentos sempre, mas só pinta texto se tiver contraste AA (4,5:1) com o branco; senão o texto sai na tinta.
- Sem foto do aluno. Todos os dados das maquetes são fictícios.
