/* eslint-disable @typescript-eslint/no-require-imports */
// Só do ensaio: o relógio do servidor segue o mesmo desvio do banco (shift.txt, em segundos).
const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "shift.txt");
const Real = Date;
let shift = 0;
let read = -1e9;
const off = () => {
  const t = performance.now();
  if (t - read > 500) {
    read = t;
    try {
      shift = Number(fs.readFileSync(file, "utf8")) * 1000 || 0;
    } catch {}
  }
  return shift;
};
globalThis.Date = new Proxy(Real, {
  construct: (r, a, n) => Reflect.construct(r, a.length ? a : [r.now() + off()], n),
  apply: (r) => new r(r.now() + off()).toString(),
  get: (r, k) => (k === "now" ? () => r.now() + off() : Reflect.get(r, k)),
});
