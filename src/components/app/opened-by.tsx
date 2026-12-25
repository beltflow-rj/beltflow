"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

const OpenedByContext = createContext("");

/**
 * Quem abriu o app nesta aba. As gravações que saem em nome de alguém (pagamento, estorno, abrir chamada) levam este
 * id, e o servidor recusa a sessão de outra conta (refuseOtherAccount). Vale o primeiro: se outra pessoa entra noutra
 * aba, a tela que se atualiza traria o id dela, e o que esta pessoa começou sairia no nome da outra. Só o login, que
 * fica fora do layout da academia, troca.
 */
export function OpenedByProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [first] = useState(userId);
  return <OpenedByContext.Provider value={first}>{children}</OpenedByContext.Provider>;
}

/** O id de quem abriu o app nesta aba. Fora da academia, vazio: o servidor recusa. */
export const useOpenedBy = (): string => useContext(OpenedByContext);
