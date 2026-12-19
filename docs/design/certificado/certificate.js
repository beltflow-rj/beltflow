/*
 * Renderizador das maquetes de certificado (SVG em mm). Só desenha o que a biblioteca de PDF
 * também desenha: retângulos, linhas, arcos, texto numa linha de base e uma imagem (o logo).
 * As regras de quebra e de encolher o texto são as mesmas descritas no LAYOUT_SPEC.md.
 */
(function () {
  const PT = 25.4 / 72; // 1 pt em mm
  const NS = "http://www.w3.org/2000/svg";
  const CAP = 0.72; // altura das maiúsculas da Manrope (em em)
  const C = {
    tinta: "#0E1726",
    cinza: "#4A5568",
    borda: "#D5DBE4",
  };

  // Mesmas cores e nomes de src/lib/students/domain.ts (BELTS).
  const BELTS = {
    white: { label: "Branca", colors: ["#FFFFFF"] },
    grey_white: { label: "Cinza e branca", colors: ["#9AA3AE", "#FFFFFF"], kids: true },
    grey: { label: "Cinza", colors: ["#9AA3AE"], kids: true },
    grey_black: { label: "Cinza e preta", colors: ["#9AA3AE", "#111111"], kids: true },
    yellow_white: { label: "Amarela e branca", colors: ["#E8C547", "#FFFFFF"], kids: true },
    yellow: { label: "Amarela", colors: ["#E8C547"], kids: true },
    yellow_black: { label: "Amarela e preta", colors: ["#E8C547", "#111111"], kids: true },
    orange_white: { label: "Laranja e branca", colors: ["#E07B39", "#FFFFFF"], kids: true },
    orange: { label: "Laranja", colors: ["#E07B39"], kids: true },
    orange_black: { label: "Laranja e preta", colors: ["#E07B39", "#111111"], kids: true },
    green_white: { label: "Verde e branca", colors: ["#2E8B57", "#FFFFFF"], kids: true },
    green: { label: "Verde", colors: ["#2E8B57"], kids: true },
    green_black: { label: "Verde e preta", colors: ["#2E8B57", "#111111"], kids: true },
    blue: { label: "Azul", colors: ["#1F5FC7"] },
    purple: { label: "Roxa", colors: ["#6B3FB8"] },
    brown: { label: "Marrom", colors: ["#6E4423"] },
    black: { label: "Preta", colors: ["#111111"] },
    red_black: { label: "Coral (vermelha e preta)", colors: ["#C1121F", "#111111"] },
    red_white: { label: "Coral (vermelha e branca)", colors: ["#C1121F", "#FFFFFF"] },
    red: { label: "Vermelha", colors: ["#C1121F"] },
  };

  const MONTHS = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
  ];

  function dateLong(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return `${d === 1 ? "1º" : d} de ${MONTHS[m - 1]} de ${y}`;
  }

  function beltText(belt, degree) {
    const name = (BELTS[belt]?.label ?? belt).toLowerCase();
    return `faixa ${name}${degree ? `, ${degree}º grau` : ""}`;
  }

  function beltAndDegreeLabel(belt, degree) {
    const name = BELTS[belt]?.label ?? belt;
    return degree ? `Faixa ${name.toLowerCase()}, ${degree}º grau` : `Faixa ${name.toLowerCase()}`;
  }

  function fillBody(body, d) {
    return body
      .replaceAll("{nome}", d.student_name)
      .replaceAll("{faixa}", beltText(d.belt_color, d.degree))
      .replaceAll("{data}", dateLong(d.graduated_on))
      .replaceAll("{cidade}", d.academy_city ?? "")
      .replaceAll("{academia}", d.academy_name)
      .replace(/\s+/g, " ")
      .trim();
  }

  // Contraste WCAG; o destaque só pinta texto se tiver ao menos 4,5:1 sobre o branco (AA).
  function luminance(hex) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  function contrastOnWhite(hex) {
    return 1.05 / (luminance(hex) + 0.05);
  }

  // Medição: sem kerning nem ligaduras, como a biblioteca de PDF (widthOfTextAtSize).
  const ctx = document.createElement("canvas").getContext("2d");
  if ("fontKerning" in ctx) ctx.fontKerning = "none";
  function measure(text, pt, weight) {
    ctx.font = `${weight} 100px Manrope`;
    return (ctx.measureText(text).width / 100) * pt * PT;
  }

  function wrap(text, maxW, pt, weight) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (!cur || measure(t, pt, weight) <= maxW) cur = t;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // Duas linhas equilibradas: o espaço que deixa a linha mais larga o menor possível.
  function split2(text, pt, weight) {
    const words = text.split(" ");
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const w = Math.max(measure(a, pt, weight), measure(b, pt, weight));
      if (!best || w < best.w) best = { w, lines: [a, b] };
    }
    return best ?? { w: measure(text, pt, weight), lines: [text] };
  }

  function shrinkToFit(text, maxW, maxPt, minPt, weight) {
    for (let pt = maxPt; pt >= minPt; pt -= 0.5) {
      if (measure(text, pt, weight) <= maxW) return pt;
    }
    return minPt;
  }

  function fitName(text, L) {
    for (let pt = L.maxPt; pt >= L.minPt; pt -= 1) {
      if (measure(text, pt, 700) <= L.maxW) return { pt, lines: [text] };
    }
    for (let pt = L.minPt; pt >= L.floorPt; pt -= 1) {
      const s = split2(text, pt, 700);
      if (s.w <= L.maxW) return { pt, lines: s.lines };
    }
    return { pt: L.floorPt, lines: split2(text, L.floorPt, 700).lines };
  }

  function fitBody(text, L) {
    for (const s of L.steps) {
      const lines = wrap(text, L.maxW, s.pt, 400);
      if (lines.length <= s.maxLines) return { ...s, lines };
    }
    const s = L.steps[L.steps.length - 1];
    return { ...s, lines: wrap(text, L.maxW, s.pt, 400) };
  }

  // Linhas de base de um bloco com entrelinha "leadPt" numa caixa [top, top + h].
  function baselines(n, leadPt, pt, top, h, valign) {
    const lead = leadPt * PT;
    const blockTop = valign === "top" ? top : top + (h - n * lead) / 2;
    return Array.from({ length: n }, (_, i) => blockTop + i * lead + lead / 2 + (CAP / 2) * pt * PT);
  }

  // ---------- primitivas SVG ----------
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (parent) parent.appendChild(e);
    return e;
  }
  function rect(g, x, y, w, h, fill, stroke, strokePt) {
    return el("rect", {
      x, y, width: w, height: h,
      fill: fill ?? "none",
      stroke: stroke ?? "none",
      "stroke-width": strokePt ? strokePt * PT : 0,
    }, g);
  }
  function line(g, x1, y1, x2, y2, stroke, strokePt) {
    return el("line", { x1, y1, x2, y2, stroke, "stroke-width": strokePt * PT }, g);
  }
  function text(g, x, y, str, pt, weight, fill, anchor = "start") {
    const t = el("text", {
      x, y,
      "font-size": pt * PT,
      "font-weight": weight,
      fill,
      "text-anchor": anchor,
    }, g);
    t.textContent = str;
    return t;
  }

  // Faixa desenhada: corpo, tarja (faixas de duas cores), ponteira e graus.
  function drawBelt(g, x, y, w, h, belt, degree) {
    const info = BELTS[belt] ?? BELTS.white;
    const [main, stripe] = info.colors;
    const red = belt === "red" || belt === "red_black" || belt === "red_white";
    rect(g, x, y, w, h, main);
    const px = x + w * 0.7;
    const pw = w * 0.22;
    if (stripe) rect(g, x, y + h / 3, w, h / 3, stripe); // a tarja corre a faixa inteira; a ponteira cobre
    if (!red) {
      rect(g, px, y, pw, h, belt === "black" ? "#C1121F" : "#111111");
      const tw = w * 0.018;
      const gap = w * 0.014;
      for (let i = 0; i < (degree ?? 0); i++) {
        const tx = px + pw - w * 0.015 - tw - i * (tw + gap);
        rect(g, tx, y, tw, h, "#FFFFFF");
      }
    }
    rect(g, x, y, w, h, "none", C.tinta, 0.75);
  }

  function drawLogo(g, L, logo, cx) {
    const x = L.align === "right" ? L.right - L.maxW : cx - L.maxW / 2;
    el("image", {
      href: logo,
      x, y: L.top, width: L.maxW, height: L.maxH,
      preserveAspectRatio: L.align === "right" ? "xMaxYMin meet" : "xMidYMin meet",
    }, g);
  }

  function drawSignatures(g, L, sigs) {
    const xs = L.anchors[sigs.length];
    sigs.forEach((s, i) => {
      const ax = xs[i];
      const x0 = L.anchorIs === "center" ? ax - L.slotW / 2 : ax;
      const tx = L.anchorIs === "center" ? ax : ax;
      const anchor = L.anchorIs === "center" ? "middle" : "start";
      line(g, x0, L.lineY, x0 + L.slotW, L.lineY, C.tinta, L.strokePt);
      let y = L.lineY + 5;
      let namePt = 9.5;
      let nameLines = [s.name];
      if (measure(s.name, 9.5, 600) > L.slotW) {
        namePt = 8.5;
        nameLines = wrap(s.name, L.slotW, 8.5, 600).slice(0, 2);
      }
      nameLines.forEach((ln, j) => {
        text(g, tx, y, ln, namePt, 600, C.tinta, anchor);
        if (j < nameLines.length - 1) y += 3.8;
      });
      for (const sub of s.lines) {
        for (const ln of wrap(sub, L.slotW, 8, 400)) {
          y += 3.6;
          text(g, tx, y, ln, 8, 400, C.cinza, anchor);
        }
      }
    });
  }

  function render(container, key, d) {
    const L = window.CERT_LAYOUTS[key];
    const accent = d.accent_color;
    const accentText = contrastOnWhite(accent) >= 4.5 ? accent : C.tinta;
    const colorOf = (c) => (c === "accent" ? accentText : C[c]);
    const cx = L.cx ?? 148.5;
    const align = L.align;
    const tx = align === "center" ? cx : L.x;
    const anchor = align === "center" ? "middle" : "start";

    const svg = el("svg", {
      xmlns: NS,
      viewBox: "0 0 297 210",
      width: "297mm",
      height: "210mm",
      class: "cert",
    });
    rect(svg, 0, 0, 297, 210, "#FFFFFF");
    const g = el("g", { "font-family": "Manrope" }, svg);

    // ornamentos do modelo
    if (key === "classic") {
      const F = L.frame;
      rect(g, F.outer.x, F.outer.y, F.outer.w, F.outer.h, "none", accent, F.outer.strokePt);
      rect(g, F.inner.x, F.inner.y, F.inner.w, F.inner.h, "none", accent, F.inner.strokePt);
      const ox = [F.outer.x, F.outer.x + F.outer.w - F.cornerSquare];
      const oy = [F.outer.y, F.outer.y + F.outer.h - F.cornerSquare];
      for (const x of ox) for (const y of oy) rect(g, x, y, F.cornerSquare, F.cornerSquare, accent);
      const ix = [F.inner.x, F.inner.x + F.inner.w];
      const iy = [F.inner.y, F.inner.y + F.inner.h];
      const r = F.cornerArcR;
      for (const x of ix)
        for (const y of iy) {
          const sx = x === ix[0] ? 1 : -1;
          const sy = y === iy[0] ? 1 : -1;
          const sweep = sx * sy > 0 ? 1 : 0;
          el("path", {
            d: `M ${x + sx * r} ${y} A ${r} ${r} 0 0 ${sweep} ${x} ${y + sy * r}`,
            fill: "none",
            stroke: accent,
            "stroke-width": F.cornerArcStrokePt * PT,
          }, g);
        }
    }
    if (key === "modern") {
      rect(g, L.bar.x, L.bar.y, L.bar.w, L.bar.h, accent);
      rect(g, L.rule.x, L.rule.y, L.rule.w, L.rule.h, accent);
    }
    if (key === "minimal") {
      line(g, L.rule.x1, L.rule.y, L.rule.x2, L.rule.y, accent, L.rule.strokePt);
    }

    // logo e academia
    if (d.logo) drawLogo(g, L.logo, d.logo, cx);
    const A = L.academy;
    text(g, tx, d.logo ? A.yWithLogo : A.yNoLogo, d.academy_name, A.pt, A.weight, colorOf(A.color), anchor);

    // título
    const T = L.title;
    const tPt = shrinkToFit(d.title, T.maxW, T.maxPt, T.minPt, T.weight);
    text(g, tx, T.y, d.title, tPt, T.weight, C.tinta, anchor);

    if (key === "classic") {
      const D = L.divider;
      line(g, cx - D.halfGap - D.lineLen, D.y, cx - D.halfGap, D.y, accent, D.strokePt);
      line(g, cx + D.halfGap, D.y, cx + D.halfGap + D.lineLen, D.y, accent, D.strokePt);
      const s = D.diamond;
      el("path", { d: `M ${cx} ${D.y - s} L ${cx + s} ${D.y} L ${cx} ${D.y + s} L ${cx - s} ${D.y} Z`, fill: accent }, g);
    }

    // nome do aluno
    const N = L.name;
    const nf = fitName(d.student_name, N);
    baselines(nf.lines.length, nf.pt * N.lead, nf.pt, N.top, N.h, "middle").forEach((y, i) =>
      text(g, tx, y, nf.lines[i], nf.pt, 700, C.tinta, anchor));

    // faixa conferida
    const conferred = `conferida a ${beltText(d.belt_color, d.degree)}`;
    if (L.beltRow) {
      const B = L.beltRow;
      const tw = measure(conferred, B.pt, B.weight);
      const total = B.beltW + B.gap + tw;
      const x0 = align === "center" ? cx - total / 2 : L.x;
      drawBelt(g, x0, B.cy - B.beltH / 2, B.beltW, B.beltH, d.belt_color, d.degree);
      text(g, x0 + B.beltW + B.gap, B.cy + (CAP / 2) * B.pt * PT, conferred, B.pt, B.weight, C.tinta);
    } else {
      const B = L.belt;
      drawBelt(g, cx - B.w / 2, B.y, B.w, B.h, d.belt_color, d.degree);
      text(g, cx, L.conferred.y, conferred, L.conferred.pt, L.conferred.weight, C.tinta, "middle");
    }

    // texto editável
    const Bo = L.body;
    const bf = fitBody(fillBody(d.body, d), Bo);
    baselines(bf.lines.length, bf.lead, bf.pt, Bo.top, Bo.h, Bo.valign).forEach((y, i) =>
      text(g, tx, y, bf.lines[i], bf.pt, 400, colorOf(Bo.color), anchor));

    // linhagem (opcional)
    if (d.lineage_line) {
      const Li = L.lineage;
      const pt = shrinkToFit(d.lineage_line, Li.maxW, Li.maxPt, Li.minPt, Li.weight);
      text(g, tx, Li.y, d.lineage_line, pt, Li.weight, colorOf(Li.color), anchor);
    }

    // cidade e data
    const place = d.academy_city ? `${d.academy_city}, ${dateLong(d.graduated_on)}` : dateLong(d.graduated_on);
    text(g, tx, L.place.y, place, L.place.pt, 400, C.tinta, anchor);

    // assinaturas: a principal é sempre a primeira
    const sigs = [
      {
        name: d.approver_name,
        lines: [d.approver_belt ? beltAndDegreeLabel(d.approver_belt, d.approver_degree) : null, "Aprovou a graduação"].filter(Boolean),
      },
      ...(d.extra_signatures ?? []).map((s) => ({ name: s.name, lines: [s.role] })),
    ];
    drawSignatures(g, L.signatures, sigs);

    // rodapé
    if (L.hairline) line(g, L.hairline.x1, L.hairline.y, L.hairline.x2, L.hairline.y, C.borda, L.hairline.strokePt);
    const Fo = L.footer;
    text(g, Fo.left, Fo.y, `Certificado nº ${d.number}`, Fo.pt, 400, C.cinza);
    text(g, Fo.center, Fo.y, `Emitido em ${dateLong(d.issued_on)}`, Fo.pt, 400, C.cinza, Fo.centerAnchor === "start" ? "start" : "middle");
    text(g, Fo.right, Fo.y, "Gerado pelo BeltFlow", Fo.pt, 400, C.cinza, "end");

    container.appendChild(svg);
    return { namePt: nf.pt, nameLines: nf.lines.length, bodyPt: bf.pt, bodyLines: bf.lines.length };
  }

  window.renderCertificate = render;
})();
