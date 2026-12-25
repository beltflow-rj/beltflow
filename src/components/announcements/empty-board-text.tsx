"use client";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";

/** O texto do Mural vazio. Na academia suspensa ou encerrada não convida a escrever o que não pode ser salvo. */
export function EmptyBoardText({ canManage }: { canManage: boolean }) {
  const readOnly = useAcademyReadOnly();
  if (!canManage)
    return <>Quando o dono ou um administrador publicar um recado, ele aparece aqui.</>;
  if (readOnly) return <>Escrever recados volta a funcionar quando a academia for reativada.</>;
  return (
    <>
      Sábado sem treino, exame de faixa, mudança de horário: escreva aqui, e o recado fica no portal
      até o dia que você escolher.
    </>
  );
}
