/**
 * Relógio adiantado para os testes unitários: `BELTFLOW_TEST_NOW=2027-01-01T00:30:00-03:00`.
 * O tempo continua correndo, a partir do instante pedido. Sem a variável, nada muda.
 */
const target = process.env.BELTFLOW_TEST_NOW;

if (target) {
  const RealDate = Date;
  const offset = RealDate.parse(target) - RealDate.now();
  if (Number.isNaN(offset)) throw new Error(`BELTFLOW_TEST_NOW inválida: ${target}`);

  globalThis.Date = new Proxy(RealDate, {
    construct(real, args, newTarget) {
      const values = args.length === 0 ? [real.now() + offset] : args;
      return Reflect.construct(real, values, newTarget);
    },
    apply: (real) => new real(real.now() + offset).toString(),
    get(real, key) {
      return key === "now" ? () => real.now() + offset : Reflect.get(real, key);
    },
  });
}
