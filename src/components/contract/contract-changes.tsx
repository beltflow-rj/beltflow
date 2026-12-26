import type { ContractChange } from "@/lib/data/contract";

/** O que mudou em cada versão. */
export function ContractChanges({ changes }: { changes: readonly ContractChange[] }) {
  return (
    <ul className="grid gap-3 text-sm">
      {changes.map((change) => (
        <li key={change.version} className="grid min-w-0 gap-0.5">
          <span className="font-bold">Versão {change.version}</span>
          <span className="break-words whitespace-pre-line">{change.summary}</span>
        </li>
      ))}
    </ul>
  );
}
