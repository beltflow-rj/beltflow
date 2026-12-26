import { Download, FileSignature, ListChecks } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { Button } from "@/components/ui/button";
import { acceptContractAction } from "@/features/contract/actions";
import type { CurrentUser } from "@/lib/auth/session";
import {
  type ContractCopy,
  contractCopyPath,
  formatContractMoment,
  PLAN_CHANGE_NOTE,
} from "@/lib/contract/domain";
import type { ContractChange } from "@/lib/data/contract";

import { AcceptContractForm } from "./accept-form";
import { ContractChanges } from "./contract-changes";
import { ContractTermsList } from "./contract-terms";
import { ContractText } from "./contract-text";

/**
 * O contrato inteiro e o aceite. No primeiro acesso do dono, ocupa o lugar do painel (VP4); na versão nova, é uma página
 * da Assinatura, que ele abre quando quiser.
 */
export function ContractScreen({
  academy,
  user,
  contract,
  changes = [],
  first,
}: {
  academy: { name: string; slug: string };
  user: CurrentUser;
  contract: ContractCopy;
  changes?: readonly ContractChange[];
  /** Nunca aceitou nenhuma versão. */
  first: boolean;
}) {
  return (
    <div className="grid gap-6 lg:gap-8" data-contract-screen>
      <PageHeader
        title={first ? "Antes de começar, o contrato" : "Contrato da BeltFlow"}
        description={
          first
            ? "Leia o contrato da assinatura e aceite para usar o BeltFlow com a sua academia."
            : "Leia a versão que está em vigor. A academia continua funcionando enquanto você não aceita."
        }
      />
      {changes.length > 0 ? (
        <SectionCard icon={<FileSignature />} tone="orange" title="O que mudou">
          <ContractChanges changes={changes} />
        </SectionCard>
      ) : null}
      <SectionCard
        roomy
        className="max-w-4xl"
        icon={<ListChecks />}
        tone="green"
        title={
          contract.acceptedAt ? "As condições no dia do aceite" : "As condições da sua academia"
        }
        description="Valem junto com o contrato abaixo e ficam gravadas no aceite."
      >
        <div className="grid gap-3">
          <ContractTermsList terms={contract.terms} />
          <p className="text-muted-foreground text-sm text-pretty">{PLAN_CHANGE_NOTE}</p>
        </div>
      </SectionCard>
      <SectionCard
        roomy
        className="max-w-4xl"
        icon={<FileSignature />}
        title={contract.title}
        description={`Versão ${contract.version}, publicada em ${formatContractMoment(contract.publishedAt)}.`}
        action={
          <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
            <a href={contractCopyPath(academy.slug, contract.version)} download>
              <Download aria-hidden />
              {contract.acceptedAt ? "Baixar a cópia" : "Baixar o texto"}
            </a>
          </Button>
        }
      >
        <div className="grid gap-6">
          <ContractText body={contract.body} />
          <div className="border-border/70 border-t pt-6">
            {contract.acceptedAt ? (
              <p className="text-sm font-semibold break-words">
                Aceito por {contract.acceptedName ?? "quem era o dono"} em{" "}
                {formatContractMoment(contract.acceptedAt)}.
              </p>
            ) : (
              <AcceptContractForm
                action={acceptContractAction.bind(
                  null,
                  academy.slug,
                  first ? "home" : "subscription",
                )}
                version={contract.version}
                sha256={contract.sha256}
                termsSha256={contract.termsSha256}
                academyName={academy.name}
                person={{ name: user.fullName, email: user.email }}
              />
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
