"""
BeltFlow v3 — gerador do sistema de marca (rota Fluxo, tema Tatame azul).

Uso:  python brand/scripts/build_v3.py
Saída: brand/logo/*.svg, brand/templates/*.svg, brand/tokens/*.json|css
Geometria: lettering.py (letras) + concepts.fl_ligature (o "fl" contínuo).
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import pathops
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

sys.path.insert(0, str(Path(__file__).resolve().parent))
from concepts import fl_ligature, rota_fluxo  # noqa: E402
from lettering import A, S, X, _arc, line, union  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
LOGO, TPL, TOK = ROOT / "logo", ROOT / "templates", ROOT / "tokens"
BASE = 800.0

# ------------------------------------------------------------------ cores
C = {
    "azul-tatame": "#1B3A6B",     # cor da marca
    "azul-claro": "#8FB3EE",      # marca no modo escuro (8,6:1 sobre noite)
    "tinta": "#0E1726",           # texto principal
    "noite": "#0B1424",           # fundo escuro
    "nevoa": "#F4F6F9",           # fundo claro
    "branco": "#FFFFFF",
    "cinza-texto": "#4A5568",     # texto secundário (7,5:1 sobre névoa)
    "borda": "#D5DBE4",
}
BELTS = {
    "branca": "#FFFFFF", "azul": "#1F5FC7", "roxa": "#6B3FB8",
    "marrom": "#6E4423", "preta": "#111111", "tarja-vermelha": "#C1121F",
}
STATE = {
    "sucesso": ("#1F7A3D", "#4ADE80"), "aviso": ("#9A6A12", "#E3B341"),
    "erro": ("#B42318", "#F97066"), "info": ("#1F5FC7", "#8FB3EE"),
}


def d(p: pathops.Path) -> str:
    pen = SVGPathPen(None)
    p.draw(TransformPen(pen, (1, 0, 0, -1, 0, BASE)))
    return pen.getCommands()


def bbox(p: pathops.Path, pad: float = 0.0):
    x0, y0, x1, y1 = p.bounds
    return (x0 - pad, BASE - y1 - pad, (x1 - x0) + 2 * pad, (y1 - y0) + 2 * pad)


def fmt(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".")


def svg(vb, inner: str, title: str, width: float | None = None) -> str:
    x, y, w, h = vb
    if width is None:
        width = 600 if w > 2000 else w
    height = width * h / w
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{fmt(x)} {fmt(y)} {fmt(w)} {fmt(h)}" '
            f'width="{fmt(width)}" height="{fmt(height)}" role="img" aria-label="{title}"><title>{title}</title>{inner}</svg>\n')


def flow_line(width: float, height: float, r: float, stroke: float) -> str:
    """Grafismo "linha de fluxo": o arco do "fl" repetido num traço contínuo
    (sobe, faz a curva, desce, contorna por baixo). Coordenadas SVG (y para baixo)."""
    yt, yb = height * 0.22 + r, height * 0.78 - r   # centros dos arcos de cima e de baixo
    x = -2 * r
    parts = [f"M {x:.1f} {height + 50:.1f}", f"L {x:.1f} {yt:.1f}"]
    up = True
    while x < width + 2 * r:
        if up:
            parts.append(f"A {r:.1f} {r:.1f} 0 0 1 {x + 2 * r:.1f} {yt:.1f}")
            parts.append(f"L {x + 2 * r:.1f} {yb:.1f}")
        else:
            parts.append(f"A {r:.1f} {r:.1f} 0 0 0 {x + 2 * r:.1f} {yb:.1f}")
            parts.append(f"L {x + 2 * r:.1f} {yt:.1f}")
        x += 2 * r
        up = not up
    return f'<path d="{" ".join(parts)}" fill="none" stroke-width="{stroke}"/>'


def build() -> None:
    for folder in (LOGO, TPL, TOK):
        folder.mkdir(parents=True, exist_ok=True)
    for old in LOGO.glob("*.svg"):
        old.unlink()

    r = rota_fluxo()
    word, sym = r["word"], fl_ligature()
    wd, sd = d(word), d(sym)
    vb_w, vb_s = bbox(word), bbox(sym)

    # ---------- logotipo e símbolo ----------
    versions = {
        "azul": C["azul-tatame"],      # principal, fundo claro
        "branco": C["branco"],         # fundo azul ou escuro
        "tinta": C["tinta"],           # 1 cor escura
        "azul-claro": C["azul-claro"], # modo escuro do app
    }
    for name, col in versions.items():
        (LOGO / f"beltflow-logo-{name}.svg").write_text(svg(vb_w, f'<path d="{wd}" fill="{col}"/>', "beltflow"), encoding="utf-8")
        (LOGO / f"beltflow-simbolo-{name}.svg").write_text(svg(vb_s, f'<path d="{sd}" fill="{col}"/>', "beltflow — símbolo"), encoding="utf-8")

    # ---------- assinatura com slogan (slogan em contorno, Manrope Medium) ----------
    font_tag = TOK / ".." / "fonts" / "Manrope-Variable-latin.woff2"
    tag_d, tag_w = outline_text(font_tag, "Menos burocracia. Mais Jiu-Jitsu.", 160, 500)
    x, y, w, h = vb_w
    tag_y = y + h + 250
    vb_tag = (x, y, max(w, tag_w), tag_y + 50 - y)
    for name, col in (("azul", C["azul-tatame"]), ("branco", C["branco"])):
        inner = (f'<path d="{wd}" fill="{col}"/>'
                 f'<g transform="translate({fmt(x + 8)} {fmt(tag_y)})"><path d="{tag_d}" fill="{col}"/></g>')
        (LOGO / f"beltflow-logo-slogan-{name}.svg").write_text(svg(vb_tag, inner, "beltflow — Menos burocracia. Mais Jiu-Jitsu."), encoding="utf-8")

    # ---------- ícones ----------
    sx, sy, sw, sh = vb_s

    def icon(size: int, bg: str, fg: str, mark: float, radius: float) -> str:
        s = size * mark / sh
        ox = (size - sw * s) / 2 - sx * s
        oy = (size - sh * s) / 2 - sy * s
        inner = (f'<rect width="{size}" height="{size}" rx="{fmt(size * radius)}" fill="{bg}"/>'
                 f'<g transform="translate({ox:.2f} {oy:.2f}) scale({s:.5f})"><path d="{sd}" fill="{fg}"/></g>')
        return svg((0, 0, size, size), inner, "beltflow", width=size)

    (LOGO / "beltflow-icone-app.svg").write_text(icon(1024, C["azul-tatame"], C["branco"], 0.52, 0.225), encoding="utf-8")
    (LOGO / "beltflow-icone-app-noite.svg").write_text(icon(1024, C["noite"], C["azul-claro"], 0.52, 0.225), encoding="utf-8")
    (LOGO / "beltflow-icone-mascaravel.svg").write_text(icon(1024, C["azul-tatame"], C["branco"], 0.40, 0.0), encoding="utf-8")
    (LOGO / "beltflow-favicon.svg").write_text(icon(64, C["azul-tatame"], C["branco"], 0.66, 0.2), encoding="utf-8")

    # ---------- patch (bordado, 1 cor + linha) ----------
    def patch(bg: str, fg: str) -> str:
        R = 500
        s = (R * 1.02) / sh
        ox, oy = -(sx + sw / 2) * s, -(sy + sh / 2) * s
        inner = (f'<circle r="{R}" fill="{bg}"/>'
                 f'<circle r="{R - 34}" fill="none" stroke="{fg}" stroke-width="7" stroke-dasharray="22 14"/>'
                 f'<g transform="translate({ox:.2f} {oy:.2f}) scale({s:.5f})"><path d="{sd}" fill="{fg}"/></g>')
        return svg((-R, -R, 2 * R, 2 * R), inner, "beltflow — patch", width=1000)

    (LOGO / "beltflow-patch-azul.svg").write_text(patch(C["azul-tatame"], C["branco"]), encoding="utf-8")
    (LOGO / "beltflow-patch-branco.svg").write_text(patch(C["branco"], C["azul-tatame"]), encoding="utf-8")
    (LOGO / "beltflow-patch-preto.svg").write_text(patch("#111111", C["branco"]), encoding="utf-8")

    # ---------- grafismo: linha de fluxo ----------
    for name, bg, stroke_col in (("azul", C["azul-tatame"], "#24487F"), ("noite", C["noite"], "#16233A"), ("nevoa", C["nevoa"], "#E3E8EF")):
        inner = f'<rect width="1600" height="900" fill="{bg}"/><g stroke="{stroke_col}">{flow_line(1600, 900, 150, S)}</g>'
        (LOGO / f"beltflow-grafismo-{name}.svg").write_text(svg((0, 0, 1600, 900), inner, "beltflow — linha de fluxo", width=1600), encoding="utf-8")

    # ---------- construção ----------
    guides = "".join(
        f'<line x1="{fmt(vb_w[0] - 80)}" x2="{fmt(vb_w[0] + vb_w[2] + 80)}" y1="{fmt(BASE - yy)}" y2="{fmt(BASE - yy)}"/>'
        for yy in (0, X, A))
    labels = (f'<text x="{fmt(vb_w[0] + vb_w[2] + 100)}" y="{fmt(BASE - A + 14)}">ascendente 730</text>'
              f'<text x="{fmt(vb_w[0] + vb_w[2] + 100)}" y="{fmt(BASE - X + 14)}">altura-x 500</text>'
              f'<text x="{fmt(vb_w[0] + vb_w[2] + 100)}" y="{fmt(BASE + 14)}">linha de base</text>')
    cons = (f'<rect x="{fmt(vb_w[0] - 120)}" y="{fmt(BASE - A - 140)}" width="{fmt(vb_w[2] + 900)}" height="{fmt(A + 300)}" fill="#fff"/>'
            f'<path d="{wd}" fill="{C["azul-tatame"]}"/>'
            f'<g stroke="#C1121F" stroke-width="5" stroke-dasharray="18 12">{guides}</g>'
            f'<g font-family="Manrope, sans-serif" font-size="44" font-weight="600" fill="#C1121F">{labels}</g>')
    vb_c = (vb_w[0] - 120, BASE - A - 140, vb_w[2] + 900, A + 300)
    (LOGO / "beltflow-construcao.svg").write_text(svg(vb_c, cons, "beltflow — construção", width=1600), encoding="utf-8")

    # ---------- templates (post e story) ----------
    def social(w: int, h: int, lines: list[str], kicker: str) -> str:
        k = (w * 0.30) / vb_w[2]
        logo = (f'<g transform="translate({w * 0.08:.0f} {h * 0.90:.0f}) scale({k:.5f}) translate({-vb_w[0]:.0f} {-vb_w[1] - vb_w[3]:.0f})">'
                f'<path d="{wd}" fill="{C["branco"]}"/></g>')
        hs = w * 0.112
        y = h * 0.20 + hs
        txt = []
        for line_ in lines:
            dd, _ = outline_text(font_tag, line_, hs, 760)
            txt.append(f'<g transform="translate({w * 0.08:.0f} {y:.0f})"><path d="{dd}" fill="{C["branco"]}"/></g>')
            y += hs * 1.04
        kd, _ = outline_text(font_tag, kicker, w * 0.034, 500)
        kick = f'<g transform="translate({w * 0.08:.0f} {h * 0.20 - w * 0.02:.0f})"><path d="{kd}" fill="{C["azul-claro"]}"/></g>'
        g = f'<g stroke="#24487F" transform="translate(0 {h * 0.46:.0f}) scale({w / 1600:.4f})">{flow_line(1600, 900, 150, S)}</g>'
        return svg((0, 0, w, h), f'<rect width="{w}" height="{h}" fill="{C["azul-tatame"]}"/>{g}{kick}{"".join(txt)}{logo}', "beltflow — template", width=w)

    (TPL / "beltflow-post-1080x1350.svg").write_text(social(1080, 1350, ["Chamada em", "dez segundos."], "Para quem dá aula"), encoding="utf-8")
    (TPL / "beltflow-story-1080x1920.svg").write_text(social(1080, 1920, ["Menos", "burocracia.", "Mais", "Jiu-Jitsu."], "BeltFlow"), encoding="utf-8")

    # ---------- tokens ----------
    tokens = {
        "brand": "BeltFlow", "version": "3.0.0",
        "color": {k: v for k, v in C.items()},
        "belt": BELTS,
        "state": {k: {"claro": a, "escuro": b} for k, (a, b) in STATE.items()},
        "type": {"family": "Manrope", "weights": [400, 500, 600, 700, 800],
                 "scale_px": {"display": 56, "h1": 40, "h2": 30, "h3": 22, "body": 16, "small": 14, "caption": 12},
                 "body_line_height": 1.55, "max_line_chars": 72},
        "radius_px": {"sm": 8, "md": 12, "lg": 16, "pill": 999},
        "motion": {"fast_ms": 120, "base_ms": 220, "slow_ms": 480, "easing": "cubic-bezier(0.2, 0.8, 0.2, 1)"},
        "logo": {"min_width_px": 96, "symbol_min_px": 16, "clear_space": "altura-x (x) em todos os lados"},
    }
    (TOK / "beltflow-tokens.json").write_text(json.dumps(tokens, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"logo {vb_w[2]:.0f}x{vb_w[3]:.0f} · símbolo {sw:.0f}x{sh:.0f} · {len(list(LOGO.glob('*.svg')))} svgs")


def outline_text(font_path: Path, text: str, size: float, weight: int) -> tuple[str, float]:
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    f = instancer.instantiateVariableFont(TTFont(str(font_path)), {"wght": weight})
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
    s = size / f["head"].unitsPerEm
    x, out = 0.0, []
    for ch in text:
        n = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        gs[n].draw(TransformPen(pen, (s, 0, 0, -s, x, 0)))
        out.append(pen.getCommands())
        x += hmtx[n][0] * s
    return " ".join(out), x


if __name__ == "__main__":
    build()
