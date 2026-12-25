/** Um texto com valores: "R$" e o número nunca quebram em linhas diferentes no celular. */
export function MoneyText({ children }: { children: string }) {
  return children.split(/(R\$ [\d.]+,\d{2})/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
