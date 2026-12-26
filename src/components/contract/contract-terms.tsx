import { type ContractTerms, contractTermsRows } from "@/lib/contract/domain";
import { cn } from "@/lib/utils";

/** As condições da academia que valem com o contrato: plano, limite, valor, desconto e datas. */
export function ContractTermsList({
  terms,
  className,
}: {
  terms: ContractTerms;
  className?: string;
}) {
  return (
    <dl data-contract-terms className={cn("text-sm", className)}>
      {contractTermsRows(terms).map(([label, value]) => (
        <div
          key={label}
          className="border-border/70 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b py-2 last:border-b-0"
        >
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
