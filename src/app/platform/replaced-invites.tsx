"use client";

import { createContext, type ReactNode, use, useCallback, useMemo, useState } from "react";

type ReplacedInvites = {
  /** As academias que ganharam outro convite de dono nesta visita: o link criado antes não vale. */
  replaced: readonly string[];
  replace: (academyId: string) => void;
};

const ReplacedInvitesContext = createContext<ReplacedInvites>({ replaced: [], replace: () => {} });

export const useReplacedInvites = () => use(ReplacedInvitesContext);

/**
 * Liga "Gerar novo convite" a "Nova academia": trocar o convite de uma academia recém-criada tira da
 * tela o link que nasceu com ela, para ninguém copiar um link morto.
 */
export function ReplacedInvitesProvider({ children }: { children: ReactNode }) {
  const [replaced, setReplaced] = useState<readonly string[]>([]);
  const replace = useCallback((academyId: string) => setReplaced((ids) => [...ids, academyId]), []);
  const value = useMemo(() => ({ replaced, replace }), [replaced, replace]);
  return <ReplacedInvitesContext value={value}>{children}</ReplacedInvitesContext>;
}
