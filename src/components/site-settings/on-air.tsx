"use client";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { StatusPill } from "@/components/app/status-pill";

import { SITE_STATE_LABELS, type SiteState } from "./view";

// O site publicado só abre com a academia ativa (public_site não devolve academia suspensa nem com
// o contrato encerrado). Sem isto, a tela dizia "No ar" com o endereço respondendo "página não
// encontrada". A publicação não se perde: reativada a academia, o site volta sozinho.

/** A situação do site na pílula. Publicado com a academia parada é "Fora do ar". */
export function SiteStatePill({ state }: { state: SiteState }) {
  const stopped = useAcademyReadOnly() !== null;
  const shown = state === "published" && stopped ? "unpublished" : state;
  return (
    <StatusPill tone={shown === "published" ? "active" : "inactive"}>
      {SITE_STATE_LABELS[shown]}
    </StatusPill>
  );
}

/** Desde quando está no ar; com a academia parada, por que o endereço não abre. */
export function PublishedText({ since }: { since: string }) {
  const kind = useAcademyReadOnly();
  if (!kind)
    return (
      <p className="text-sm">
        No ar desde {since}. Quem abrir o endereço vê a página e pode pedir uma aula experimental.
      </p>
    );
  return (
    <p className="text-sm">
      Publicado, mas fora do ar enquanto{" "}
      {kind === "cancelled" ? "o contrato estiver encerrado" : "a academia estiver suspensa"}: o
      endereço mostra “página não encontrada”. Quando a academia voltar, o site volta junto.
    </p>
  );
}
