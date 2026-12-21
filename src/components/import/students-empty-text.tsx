"use client";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";

/**
 * O texto da lista de alunos vazia para quem cadastra (Sprint 10a, UX-B4): lembra a planilha, o
 * jeito mais rápido de começar, para quem pode importar. Na academia suspensa ou encerrada não
 * convida a cadastrar o que não pode ser salvo.
 */
export function StudentsEmptyText({ canImport }: { canImport: boolean }) {
  const readOnly = useAcademyReadOnly();
  if (readOnly)
    return <>Cadastrar e importar alunos voltam a funcionar quando a academia for reativada.</>;
  return canImport ? (
    <>Cadastre o primeiro aluno ou importe a planilha que você já usa.</>
  ) : (
    <>Cadastre o primeiro aluno para começar.</>
  );
}
