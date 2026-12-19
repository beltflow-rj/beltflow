"""Recorta as capturas reais do app (v2 claro, dados fictícios do seed) para os mockups dos posts.

Rode da raiz do repositório:  python -X utf8 brand/social/instagram/scripts/recortar-telas.py

As capturas de celular têm 750 px de largura (2x). O indicador "N" do Next.js em modo
de desenvolvimento aparece por volta de y = 1475 a 1590 na primeira tela, por isso os
recortes do topo param em 1460.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
SRC = ROOT / "docs/design/v2-implementation"
OUT = ROOT / "brand/social/instagram/src/assets/telas"
OUT.mkdir(parents=True, exist_ok=True)

# nome de saída: (arquivo de origem, caixa x0, y0, x1, y1)
CROPS = {
    "visao-geral": ("claro/depois-visao-geral-celular.png", (0, 0, 750, 1460)),
    "chamada": ("claro/depois-chamada-celular.png", (0, 0, 750, 1460)),
    "financeiro": ("claro/depois-financeiro-celular.png", (0, 0, 750, 1460)),
    "graduacoes": ("claro/depois-graduacoes-celular.png", (0, 0, 750, 1460)),
    "certificados": ("claro/depois-certificados-celular.png", (0, 0, 750, 1460)),
    "frequencia": ("compartilhado/depois-frequencia-celular.png", (0, 0, 750, 1460)),
    # o fim da tela de aprovar: "Pronto para avaliação" e o botão do mestre
    "aprovar": ("compartilhado/depois-graduacao-aprovar-celular.png", (0, 2090, 750, 2930)),
}

for name, (src, box) in CROPS.items():
    im = Image.open(SRC / src).convert("RGB").crop(box)
    im.save(OUT / f"{name}.png", optimize=True)
    print(name, im.size)
