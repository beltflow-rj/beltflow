"""
BeltFlow v3 — lettering próprio (sem fonte).

Minúsculas geométricas desenhadas por esqueleto + traço de espessura única
(o mesmo traço dos símbolos). Unidades: altura-x 500, ascendente 730, y para cima.
"""

from __future__ import annotations

import math

import pathops

S = 112.0          # espessura do traço
X = 500.0          # altura-x
A = 730.0          # ascendente
OS = 12.0          # overshoot: redondas passam 12 da base e da altura-x (correção óptica)
R = X / 2 - S / 2 + OS  # raio do eixo das letras redondas (206)
GAP = 38.0         # espaço entre letras


# ---------------------------------------------------------------- primitivas
def _arc(p: pathops.Path, cx: float, cy: float, r: float, a0: float, a1: float) -> None:
    """Acrescenta um arco (graus, anti-horário positivo) a partir do ponto atual."""
    steps = max(1, int(math.ceil(abs(a1 - a0) / 90.0)))
    da = (a1 - a0) / steps
    for i in range(steps):
        t0 = math.radians(a0 + da * i)
        t1 = math.radians(a0 + da * (i + 1))
        k = 4 / 3 * math.tan((t1 - t0) / 4)
        p0 = (cx + r * math.cos(t0), cy + r * math.sin(t0))
        p3 = (cx + r * math.cos(t1), cy + r * math.sin(t1))
        p1 = (p0[0] - k * r * math.sin(t0), p0[1] + k * r * math.cos(t0))
        p2 = (p3[0] + k * r * math.sin(t1), p3[1] - k * r * math.cos(t1))
        p.cubicTo(*p1, *p2, *p3)


def stroke(build, width: float = S, join=pathops.LineJoin.MITER_JOIN) -> pathops.Path:
    p = pathops.Path()
    build(p)
    p.stroke(width, pathops.LineCap.BUTT_CAP, join, 10)
    return p


def line(x0, y0, x1, y1, width: float = S) -> pathops.Path:
    return stroke(lambda p: (p.moveTo(x0, y0), p.lineTo(x1, y1)), width)


def ring(cx, cy, r, width: float = S) -> pathops.Path:
    def b(p):
        p.moveTo(cx + r, cy)
        _arc(p, cx, cy, r, 0, 360)
        p.close()
    return stroke(b, width)


def arc_stroke(cx, cy, r, a0, a1, width: float = S) -> pathops.Path:
    def b(p):
        p.moveTo(cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0)))
        _arc(p, cx, cy, r, a0, a1)
    return stroke(b, width)


def rect(x0, y0, x1, y1) -> pathops.Path:
    p = pathops.Path()
    p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1); p.lineTo(x0, y1); p.close()
    return p


def union(*ps: pathops.Path) -> pathops.Path:
    out = ps[0]
    for q in ps[1:]:
        out = pathops.op(out, q, pathops.PathOp.UNION)
    return out


def diff(a, b) -> pathops.Path:
    return pathops.op(a, b, pathops.PathOp.DIFFERENCE)


def inter(a, b) -> pathops.Path:
    return pathops.op(a, b, pathops.PathOp.INTERSECTION)


def grow(p: pathops.Path, g: float) -> pathops.Path:
    s = pathops.Path()
    s.addPath(p)
    s.stroke(g * 2, pathops.LineCap.BUTT_CAP, pathops.LineJoin.MITER_JOIN, 4)
    return union(p, s)


def moved(p: pathops.Path, dx: float, dy: float = 0.0) -> pathops.Path:
    from fontTools.pens.transformPen import TransformPen
    q = pathops.Path()
    p.draw(TransformPen(q.getPen(), (1, 0, 0, 1, dx, dy)))
    return q


def clip_band(p: pathops.Path, y0: float = 0.0, y1: float = A) -> pathops.Path:
    return inter(p, rect(-1000, y0, 5000, y1))


# ---------------------------------------------------------------- glifos
H = S / 2
CX = H + R  # centro das letras redondas quando a haste está em x = S/2


def g_o() -> pathops.Path:
    return ring(CX, X / 2, R)


def g_b() -> pathops.Path:
    return union(line(H, 0, H, A), ring(CX, X / 2, R))


def disk(cx, cy, r) -> pathops.Path:
    p = pathops.Path()
    p.moveTo(cx + r, cy)
    _arc(p, cx, cy, r, 0, 360)
    p.close()
    return p


def g_e() -> pathops.Path:
    bowl = arc_stroke(CX, X / 2, R, 0, 322)
    # barra contida no círculo externo: sem quinas escapando
    bar = inter(line(CX - R - H, X / 2, CX + R + H, X / 2), disk(CX, X / 2, R + H))
    return union(bowl, bar)


def g_l() -> pathops.Path:
    return line(H, 0, H, A)


def g_t() -> pathops.Path:
    stem_x = 150.0
    stem = line(stem_x, 0, stem_x, 640)
    bar = line(30, X - H, 268, X - H)
    return union(stem, bar)


def g_f() -> pathops.Path:
    stem_x, r3 = 150.0, 110.0
    top = A - H
    cy = top - r3
    stem = line(stem_x, 0, stem_x, cy)
    hook = arc_stroke(stem_x + r3, cy, r3, 180, 90)
    tail = line(stem_x + r3 - 1, top, stem_x + r3 + 90, top)
    bar = line(20, X - H, 300, X - H)
    return union(stem, hook, tail, bar)


def g_w() -> pathops.Path:
    pts = [(28, X + 60), (158, 0), (290, X), (422, 0), (552, X + 60)]

    def b(p):
        p.moveTo(*pts[0])
        for q in pts[1:]:
            p.lineTo(*q)
    w = stroke(b, S * 0.94, pathops.LineJoin.MITER_JOIN)
    return clip_band(w, 0, X)


GLYPHS = {"o": g_o, "b": g_b, "e": g_e, "l": g_l, "t": g_t, "f": g_f, "w": g_w}


def set_word(glyphs: list[pathops.Path], gap: float = GAP, kerns: dict[int, float] | None = None) -> tuple[pathops.Path, float]:
    """Compõe glifos lado a lado pelos limites reais (+ ajustes ópticos por índice)."""
    out = pathops.Path()
    x = 0.0
    kerns = kerns or {}
    for i, g in enumerate(glyphs):
        x0, _, x1, _ = g.bounds
        out.addPath(moved(g, x - x0 + kerns.get(i, 0.0)))
        x += (x1 - x0) + gap + kerns.get(i, 0.0)
    return out, x - gap


def word(text: str = "beltflow", kerns: dict[int, float] | None = None) -> tuple[pathops.Path, float]:
    return set_word([GLYPHS[c]() for c in text], kerns=kerns)
