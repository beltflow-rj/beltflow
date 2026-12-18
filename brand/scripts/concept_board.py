"""Gera brand/concepts/: SVGs das três rotas e a prancha de escolha (HTML → PNG/PDF)."""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

sys.path.insert(0, str(Path(__file__).resolve().parent))
from concepts import ROUTES  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "concepts"
BASE = 800.0
INK = "#111111"


def d(p) -> str:
    pen = SVGPathPen(None)
    p.draw(TransformPen(pen, (1, 0, 0, -1, 0, BASE)))
    return pen.getCommands()


def box(p, pad=0.0):
    x0, y0, x1, y1 = p.bounds
    return (x0 - pad, BASE - y1 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad)


def svg(vb, inner, title):
    x, y, w, h = vb
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:.1f} {y:.1f} {w:.1f} {h:.1f}" role="img" aria-label="{title}">'
            f"<title>{title}</title>{inner}</svg>\n")


def square_vb(p, ratio):
    x, y, w, h = box(p)
    side = max(w, h) / ratio
    return (x + w / 2 - side / 2, y + h / 2 - side / 2, side, side)


def build() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for key, (title, _desc, fn) in ROUTES.items():
        r = fn()
        word, sym = r["word"], r["symbol"]
        (OUT / f"{key}-wordmark.svg").write_text(svg(box(word, 40), f'<path d="{d(word)}" fill="{INK}"/>', f"beltflow · {title}"), encoding="utf-8")
        (OUT / f"{key}-symbol.svg").write_text(svg(box(sym, 30), f'<path d="{d(sym)}" fill="{INK}"/>', f"símbolo · {title}"), encoding="utf-8")
        vb = square_vb(sym, 0.56)
        x, y, s, _ = vb
        icon = (f'<rect x="{x:.1f}" y="{y:.1f}" width="{s:.1f}" height="{s:.1f}" rx="{s * 0.225:.1f}" fill="{INK}"/>'
                f'<path d="{d(sym)}" fill="#FFFFFF"/>')
        (OUT / f"{key}-icon.svg").write_text(svg(vb, icon, f"ícone · {title}"), encoding="utf-8")
        vb = square_vb(sym, 0.50)
        x, y, s, _ = vb
        cx, cy = x + s / 2, y + s / 2
        patch = (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{s / 2:.1f}" fill="{INK}"/>'
                 f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{s / 2 - s * 0.045:.1f}" fill="none" stroke="#FFFFFF" stroke-width="{s * 0.008:.1f}" stroke-dasharray="{s * 0.02:.1f} {s * 0.014:.1f}"/>'
                 f'<path d="{d(sym)}" fill="#FFFFFF"/>')
        (OUT / f"{key}-patch.svg").write_text(svg(vb, patch, f"patch · {title}"), encoding="utf-8")
    print("concepts ok:", len(list(OUT.glob("*.svg"))), "svgs")


if __name__ == "__main__":
    build()
