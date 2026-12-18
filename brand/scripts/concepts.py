"""BeltFlow v3 — três rotas de logo, todas sobre o lettering próprio (lettering.py)."""

from __future__ import annotations

import math

import pathops

from lettering import (A, CX, GAP, H, R, S, X, arc_stroke, clip_band, diff, g_b, g_e, g_f, g_l, g_o, g_t, g_w,
                       grow, line, moved, rect, ring, set_word, stroke, union)


# ------------------------------------------------------------------ Rota 1
def graus_b() -> tuple[pathops.Path, pathops.Path]:
    """'b' cuja haste ascendente carrega 4 graus vazados por dentro (a ponta da faixa).
    Os graus não cortam a haste de lado a lado: a silhueta do b se mantém em qualquer tamanho."""
    b = g_b()
    notches = pathops.Path()
    w, gap, inset = 20.0, 24.0, 26.0
    y = A - 58
    for _ in range(4):
        notches.addPath(rect(inset, y - w, S - inset, y))
        y -= w + gap
    return diff(b, notches), notches


def rota_graus():
    b, _ = graus_b()
    rest = [g_e(), g_l(), g_t(), g_f(), g_l(), g_o(), g_w()]
    w, width = set_word([b, *rest])
    return {"word": w, "width": width, "symbol": b}


# ------------------------------------------------------------------ Rota 2
def lapela() -> pathops.Path:
    """Kimono fechado visto de frente: lapelas em V simétrico (esquerda por cima), faixa e nó na cintura."""
    band = S
    top = A
    meet_y = 300.0
    cx = 320.0
    left = line(70, top, cx + 34, meet_y - 40, band)
    right = line(570, top, cx - 34, meet_y - 40, band)
    belt_y0, belt_y1 = 110.0, 110.0 + band
    belt = rect(0, belt_y0, 640, belt_y1)
    knot = rect(cx - 70, belt_y0 - 26, cx + 70, belt_y1 + 26)
    gap = 18.0
    right_cut = diff(right, grow(left, gap))
    lapels = clip_band(union(left, right_cut), belt_y1 + gap, A)
    belt_cut = diff(belt, grow(knot, gap))
    return union(lapels, belt_cut, knot)


def rota_lapela():
    w, width = set_word([g_b(), g_e(), g_l(), g_t(), g_f(), g_l(), g_o(), g_w()])
    return {"word": w, "width": width, "symbol": lapela()}


# ------------------------------------------------------------------ Rota 3
def fl_ligature() -> pathops.Path:
    """'fl' em traço contínuo: a haste do f sobe, faz o arco e desce como o l.
    A barra do f é uma faixa que passa por cima da haste (com respiro)."""
    r = 120.0
    fx = H
    lx = fx + 2 * r
    top = A - H + 12.0   # overshoot do arco no topo
    cy = top - r
    arch = union(line(fx, 0, fx, cy), arc_stroke(fx + r, cy, r, 180, 0), line(lx, cy, lx, 0))
    bar = line(-78, X - H, fx + 120, X - H)
    g = 16.0
    arch = diff(arch, grow(bar, g))
    return union(arch, bar)


def rota_fluxo():
    fl = fl_ligature()
    w, width = set_word([g_b(), g_e(), g_l(), g_t(), fl, g_o(), g_w()])
    return {"word": w, "width": width, "symbol": fl}


ROUTES = {
    "graus": ("Rota 1 · Graus no b", "Letra que vira símbolo: a haste do b é a ponta da faixa, com os quatro graus vazados.", rota_graus),
    "lapela": ("Rota 2 · Lapela", "Universo marcial: o kimono fechado, lapela esquerda sobre a direita, e a faixa na cintura.", rota_lapela),
    "fluxo": ("Rota 3 · Fluxo", "Linha contínua: o f sobe, faz a curva e desce como o l, e a barra do f passa por cima, como uma faixa.", rota_fluxo),
}
