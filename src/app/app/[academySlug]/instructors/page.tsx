import { ChevronDown, GraduationCap, UserCheck } from "lucide-react";
import type { Metadata } from "next";

import { InitialsAvatar } from "@/components/app/app-shell";
import { Beltinho } from "@/components/app/beltinho";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusPill } from "@/components/app/status-pill";
import { BeltChip } from "@/components/students/belt-chip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { listInstructors } from "@/lib/data/instructors";
import { listLinkableMembers } from "@/lib/data/students";
import { can, ROLE_LABELS } from "@/lib/permissions/roles";

import { CreateInstructorForm, EditInstructorForm, type MemberOption } from "./instructor-forms";

export const metadata: Metadata = { title: "Professores" };

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export default async function InstructorsPage({
  params,
}: PageProps<"/app/[academySlug]/instructors">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Todos os papéis consultam a lista; só dono e administrador cadastram e editam.
  // A interface só esconde os controles: quem decide de verdade é a RPC save_instructor.
  const canManage = can.manageInstructors(membership.role);
  const [instructors, linkable] = await Promise.all([
    listInstructors(academy.id),
    listLinkableMembers(academy.id),
  ]);

  const members: MemberOption[] = linkable
    .map((m) => ({ id: m.id, label: m.id === membership.id ? `${m.label} (você)` : m.label }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  const memberLabel = new Map(members.map((m) => [m.id, m.label]));
  // Vínculo com acesso que saiu da lista (suspenso, removido ou agora Financeiro): só então a equipe
  // é consultada, para a lista dizer o que houve em vez de afirmar um acesso que não existe mais.
  const hasStaleLink = instructors.some((i) => i.membershipId && !memberLabel.has(i.membershipId));
  const team = new Map((hasStaleLink ? await getTeam(academy.id) : []).map((m) => [m.id, m]));
  const accessText = (membershipId: string): string => {
    const label = memberLabel.get(membershipId);
    if (label) return `Acesso ao painel: ${label}`;
    const member = team.get(membershipId);
    if (!member || member.status === "removed") return "Acesso ao painel removido";
    if (member.status === "suspended") return `Acesso ao painel suspenso: ${member.fullName}`;
    return `Acesso ao painel: ${member.fullName} (${ROLE_LABELS[member.role]})`;
  };
  // Cada acesso liga a um professor só (índice único no banco): quem já tem vínculo sai das opções.
  const linked = new Set(instructors.flatMap((i) => (i.membershipId ? [i.membershipId] : [])));
  const freeMembers = members.filter((m) => !linked.has(m.id));
  const activeCount = instructors.filter((i) => i.active).length;

  const withAccess = instructors.filter((i) => i.membershipId && memberLabel.has(i.membershipId));
  const h2 = "text-xl font-extrabold tracking-[-0.02em]";

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Professores"
        description="Quem dá aula na academia."
        action={
          canManage && instructors.length > 0 ? (
            <ActionLink href="#cadastrar-professor">Novo professor</ActionLink>
          ) : null
        }
      />

      {instructors.length === 0 && canManage ? (
        <HighlightCard
          title="Cadastre o primeiro professor"
          description="Com a faixa e o grau de quem dá aula, as turmas e a graduação ficam completas."
          action={<HighlightLink href="#cadastrar-professor">Cadastrar agora</HighlightLink>}
          beltinho={{ pose: "guarda", decorative: true }}
        />
      ) : null}

      {instructors.length > 0 ? (
        <section aria-label="Números dos professores" className="grid gap-4 sm:grid-cols-2">
          <StatCard
            headingLevel={2}
            title="Professores ativos"
            icon={<GraduationCap />}
            tone="navy"
            value={activeCount}
            support={`de ${count(instructors.length, "professor cadastrado", "professores cadastrados")}`}
          />
          <StatCard
            headingLevel={2}
            title="Com acesso ao painel"
            icon={<UserCheck />}
            tone="purple"
            value={withAccess.length}
            support="ligados a alguém da equipe"
          />
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className={h2}>Equipe de professores</h2>
          </CardTitle>
          {instructors.length > 0 ? (
            <CardDescription>
              {count(instructors.length, "professor", "professores")},{" "}
              {activeCount === 0 ? "nenhum ativo" : count(activeCount, "ativo", "ativos")}.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent>
          {instructors.length === 0 ? (
            <div className="flex flex-wrap items-center gap-4">
              <Beltinho pose="duvida" decorative small className="[--beltinho-size:5.5rem]" />
              <p className="text-muted-foreground min-w-0 flex-1 basis-56 text-base">
                Nenhum professor cadastrado ainda.
                {canManage ? " Cadastre o primeiro abaixo." : null}
              </p>
            </div>
          ) : (
            <ul className="divide-border/70 divide-y">
              {instructors.map((i) => {
                const accessLabel = i.membershipId ? memberLabel.get(i.membershipId) : undefined;
                return (
                  <li key={i.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                        <InitialsAvatar name={i.fullName} />
                        <div className="grid min-w-0 gap-0.5">
                          <h3 className="text-base font-bold wrap-anywhere">{i.fullName}</h3>
                          {i.membershipId ? (
                            <p className="text-muted-foreground text-sm wrap-anywhere">
                              {accessText(i.membershipId)}
                            </p>
                          ) : (
                            <p className="text-muted-foreground text-sm">Sem acesso ao painel</p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-[3.25rem] sm:pl-0">
                        <BeltChip belt={i.belt} degree={i.degree} />
                        <StatusPill tone={i.active ? "active" : "inactive"}>
                          {i.active ? "Ativo" : "Inativo"}
                        </StatusPill>
                      </div>
                    </div>
                    {canManage ? (
                      <details className="group/edit sm:pl-[3.25rem]">
                        <summary
                          className="bg-muted hover:bg-muted/70 focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 [&::-webkit-details-marker]:hidden"
                          aria-label={`Editar ${i.fullName}`}
                        >
                          Editar
                          <ChevronDown
                            aria-hidden
                            className="size-4 transition-transform duration-200 ease-(--ease-brand) group-open/edit:rotate-180"
                          />
                        </summary>
                        <div className="bg-muted/40 mt-3 rounded-2xl p-4 sm:p-5">
                          <EditInstructorForm
                            slug={academy.slug}
                            instructorId={i.id}
                            updatedAt={i.updatedAt}
                            values={{
                              fullName: i.fullName,
                              belt: i.belt ?? "",
                              // Grau 0 no banco é "sem grau".
                              degree: i.degree ? String(i.degree) : "",
                              membershipId: i.membershipId ?? "",
                              active: i.active,
                            }}
                            // Opções: acessos livres + o acesso que já é deste professor, mesmo o que saiu
                            // da lista (suspenso, removido ou agora Financeiro): sem ele, salvar a ficha
                            // desfaria a ligação, e os certificados voltariam ao nome do dia.
                            members={[
                              ...(i.membershipId && !accessLabel
                                ? [{ id: i.membershipId, label: accessText(i.membershipId) }]
                                : []),
                              ...members.filter(
                                (m) => !linked.has(m.id) || m.id === i.membershipId,
                              ),
                            ]}
                            staleLink={Boolean(i.membershipId) && !accessLabel}
                          />
                        </div>
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {canManage ? (
        <Card id="cadastrar-professor" className="scroll-mt-6 xl:max-w-3xl">
          <CardHeader>
            <CardTitle>
              <h2 className={h2}>Cadastrar professor</h2>
            </CardTitle>
            <CardDescription>
              Se a pessoa também usa o BeltFlow, ligue o cadastro ao acesso dela na equipe.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateInstructorForm slug={academy.slug} members={freeMembers} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
