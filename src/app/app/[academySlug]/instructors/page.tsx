import { CircleCheck, CircleMinus, UserPlus } from "lucide-react";
import type { Metadata } from "next";

import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { listInstructors, listLinkableMembers } from "@/lib/data/students";
import { can, ROLE_LABELS } from "@/lib/permissions/roles";
import { cn } from "@/lib/utils";

import { CreateInstructorForm, EditInstructorForm, type MemberOption } from "./instructor-forms";

export const metadata: Metadata = { title: "Professores" };

/** Situação do professor: ícone + texto (nunca só cor), no mesmo estilo do status de aluno. */
function InstructorStatus({ active }: { active: boolean }) {
  const Icon = active ? CircleCheck : CircleMinus;
  return (
    <span
      className={cn(
        "bg-muted inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        active ? "text-success" : "text-muted-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="text-foreground">{active ? "Ativo" : "Inativo"}</span>
    </span>
  );
}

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

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Professores</h1>
          <p className="text-muted-foreground mt-1 text-sm">Quem dá aula na academia.</p>
        </div>
        {canManage && instructors.length > 0 ? (
          <Button asChild className="h-11 px-4">
            <a href="#cadastrar-professor">
              <UserPlus aria-hidden />
              Cadastrar professor
            </a>
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Equipe de professores</h2>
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
            <p className="text-muted-foreground text-sm">
              Nenhum professor cadastrado ainda.{canManage ? " Cadastre o primeiro abaixo." : null}
            </p>
          ) : (
            <ul className="divide-y">
              {instructors.map((i) => {
                const accessLabel = i.membershipId ? memberLabel.get(i.membershipId) : undefined;
                return (
                  <li key={i.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <h3 className="min-w-0 flex-1 basis-48 text-base font-semibold wrap-anywhere">
                        {i.fullName}
                      </h3>
                      <BeltChip belt={i.belt} degree={i.degree} />
                      <InstructorStatus active={i.active} />
                    </div>
                    {i.membershipId ? (
                      <p className="text-muted-foreground text-sm wrap-anywhere">
                        {accessText(i.membershipId)}
                      </p>
                    ) : null}
                    {canManage ? (
                      <details className="rounded-lg border">
                        <summary
                          className="cursor-pointer px-4 py-3 font-semibold"
                          aria-label={`Editar ${i.fullName}`}
                        >
                          Editar
                        </summary>
                        <div className="border-t p-4">
                          <EditInstructorForm
                            slug={academy.slug}
                            instructorId={i.id}
                            values={{
                              fullName: i.fullName,
                              belt: i.belt ?? "",
                              // Grau 0 no banco é "sem grau".
                              degree: i.degree ? String(i.degree) : "",
                              membershipId: i.membershipId && accessLabel ? i.membershipId : "",
                              active: i.active,
                            }}
                            // Opções: acessos livres + o acesso que já é deste professor.
                            members={members.filter(
                              (m) => !linked.has(m.id) || m.id === i.membershipId,
                            )}
                            // Vínculo com acesso que saiu da lista (suspenso, removido ou agora Financeiro).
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
        <Card id="cadastrar-professor" className="scroll-mt-6">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Cadastrar professor</h2>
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
