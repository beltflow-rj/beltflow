"use client";

import { createContext, type ReactNode, use, useCallback, useMemo, useState } from "react";

import type { PortalNewLink } from "@/features/portal/actions";
import type { PortalCard } from "@/lib/students/portal-people";

// Os links criados em Convidar para o portal, guardados acima dos cartões (Sprint 16). O link não aparece de novo, e o
// cartão pode sumir com ele: a pessoa mudou de turma, a turma esvaziou, ou quem usa a tela tocou em outra pílula antes de a
// resposta chegar.

export type CreatedLink = PortalNewLink & {
  /** De quem é: a chave do cartão, e o nome para quando ele não está na tela. */
  key: string;
  name: string;
  /** Alguma lista já trouxe este convite aberto. Antes disso, a lista na tela é mais velha que ele. */
  listed: boolean;
  /** Já abriram o WhatsApp ou copiaram a mensagem. */
  used: boolean;
};

type PortalLinks = {
  /** `works`: o convite continua aberto, até onde a tela sabe. */
  links: readonly (CreatedLink & { works: boolean })[];
  keep: (card: PortalCard, link: PortalNewLink) => void;
  markUsed: (key: string) => void;
};

const PortalLinksContext = createContext<PortalLinks>({
  links: [],
  keep: () => {},
  markUsed: () => {},
});

export const usePortalLinks = () => use(PortalLinksContext);

/**
 * O último valor que carregou; null se nenhum carregou. Uma atualização que falha chega sem a lista, e a tela fica com a de
 * antes: um dos cartões pode ter o link que não aparece de novo.
 */
export function useLastLoaded<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}

export function PortalLinksProvider({
  tab,
  open,
  children,
}: {
  /** A turma escolhida. */
  tab: string | undefined;
  /** Os convites que ainda dá para aceitar, da academia toda (listPortalPeople); null se a lista não carregou. */
  open: readonly string[] | null;
  children: ReactNode;
}) {
  const [links, setLinks] = useState<readonly CreatedLink[]>([]);
  const [shownTab, setShownTab] = useState(tab);
  const lastOpen = useLastLoaded(open);

  // Outra turma: o link já usado fica para trás, com o cartão dele. O que ninguém mandou vai junto.
  if (tab !== shownTab) {
    setShownTab(tab);
    setLinks((all) => all.filter((link) => !link.used));
  }
  const isNews = (link: CreatedLink) => !link.listed && lastOpen?.includes(link.invitationId);
  if (links.some(isNews))
    setLinks((all) => all.map((link) => (isNews(link) ? { ...link, listed: true } : link)));

  const keep = useCallback<PortalLinks["keep"]>(
    ({ key, name }, link) =>
      setLinks((all) => [
        ...all.filter((other) => other.key !== key),
        { ...link, key, name, listed: false, used: false },
      ]),
    [],
  );
  const markUsed = useCallback(
    (key: string) =>
      setLinks((all) => all.map((link) => (link.key === key ? { ...link, used: true } : link))),
    [],
  );
  const value = useMemo(
    () => ({
      links: links.map((link) => ({
        ...link,
        works: !link.listed || (lastOpen?.includes(link.invitationId) ?? true),
      })),
      keep,
      markUsed,
    }),
    [links, lastOpen, keep, markUsed],
  );
  return <PortalLinksContext value={value}>{children}</PortalLinksContext>;
}
