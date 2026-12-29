import { cn } from "@/lib/utils";

/** O texto exato do contrato: as quebras de linha dele, sem formatação nenhuma por cima. */
export function ContractText({ body, className }: { body: string; className?: string }) {
  return (
    <div
      data-contract-text
      className={cn(
        "max-w-[72ch] text-base leading-relaxed break-words whitespace-pre-wrap",
        className,
      )}
    >
      {body}
    </div>
  );
}
