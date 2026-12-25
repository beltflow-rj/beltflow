import { KeyRound } from "lucide-react";
import type { ReactNode } from "react";

import { SectionCard } from "@/components/app/section-card";

import { type PortalAccessActions, PortalAccessPanel } from "./portal-access-panel";
import {
  type PortalAccessState,
  type PortalInviteBlock,
  type PortalKind,
  PORTAL_SECTION_TITLE,
} from "./view";

/**
 * A seção "Acesso ao portal" das fichas (aluno e responsável), num SectionCard. Quem chama decide
 * se a seção aparece (can.seePortalAccess) e se as ações vêm (can.managePortalAccess); sem a
 * situação (falha ao carregar), a seção avisa e o resto da ficha continua. O painel fica na mesma
 * posição da árvore mesmo assim: ele pode ter o link que só aparece uma vez.
 */
export function PortalAccessSection({
  id = "portal",
  academyName,
  kind,
  access,
  timeZone,
  actions,
  block,
  editHref,
  email,
  followedByGuardian,
  footnote,
}: {
  id?: string;
  academyName: string;
  kind: PortalKind;
  /** null: não foi possível carregar a situação agora. */
  access: PortalAccessState | null;
  timeZone: string;
  actions: PortalAccessActions | null;
  block: PortalInviteBlock;
  editHref?: string;
  /** O e-mail do cadastro (o convite só vale para ele). */
  email?: string | null;
  /** Aluno menor acompanhado por um responsável conferido com acesso ativo. */
  followedByGuardian?: boolean;
  /** Uma frase sobre o que a pessoa vê no portal. */
  footnote?: ReactNode;
}) {
  return (
    <SectionCard
      id={id}
      title={PORTAL_SECTION_TITLE}
      icon={<KeyRound />}
      tone="navy"
      contentClassName="grid gap-4"
    >
      {access ? null : (
        <p role="status" className="text-muted-foreground text-sm">
          Não foi possível carregar o acesso ao portal agora. Recarregue a página para tentar de
          novo.
        </p>
      )}
      <PortalAccessPanel
        academyName={academyName}
        kind={kind}
        access={access}
        timeZone={timeZone}
        now={new Date().toISOString()}
        actions={actions}
        block={block}
        editHref={editHref}
        email={email}
        followedByGuardian={followedByGuardian}
      />
      {footnote ? <p className="text-muted-foreground text-sm text-pretty">{footnote}</p> : null}
    </SectionCard>
  );
}
