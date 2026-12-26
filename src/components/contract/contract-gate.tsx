"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Enquanto o dono não aceita o contrato, toda página da academia mostra o contrato, menos a de exportar os dados. É no
 * cliente porque o layout não é refeito na navegação dentro do app: o caminho lido no servidor ficaria velho.
 */
export function ContractGate({
  openPath,
  contract,
  children,
}: {
  openPath: string;
  contract: ReactNode;
  children: ReactNode;
}) {
  return usePathname() === openPath ? children : contract;
}
