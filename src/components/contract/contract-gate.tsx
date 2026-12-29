"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Enquanto o dono não aceita o contrato, toda página da academia mostra o contrato, menos a Assinatura e a de exportar os dados. É no
 * cliente porque o layout não é refeito na navegação dentro do app: o caminho lido no servidor ficaria velho.
 */
export function ContractGate({
  openPaths,
  contract,
  children,
}: {
  openPaths: readonly string[];
  contract: ReactNode;
  children: ReactNode;
}) {
  return openPaths.includes(usePathname()) ? children : contract;
}
