import { AppHeader, NavLink } from "@/components/app/app-header";
import { UnsavedRollsNotice } from "@/components/classes/unsaved-rolls-notice";
import { isPlatformAdmin } from "@/lib/auth/session";
import { attendancePath, classesPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { financePath } from "@/lib/finance/paths";
import { graduationPath } from "@/lib/graduation/paths";
import { can } from "@/lib/permissions/roles";

export default async function AcademyLayout({
  children,
  params,
}: LayoutProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const admin = await isPlatformAdmin();
  const base = `/app/${academy.slug}`;

  return (
    <>
      <AppHeader
        user={user}
        isPlatformAdmin={admin}
        nav={
          <>
            <NavLink href={base} exact>
              Início
            </NavLink>
            <NavLink href={attendancePath(academy.slug)}>Chamada</NavLink>
            <NavLink href={classesPath(academy.slug)}>Turmas</NavLink>
            {can.seeGraduation(membership.role) ? (
              <NavLink href={graduationPath(academy.slug)}>Graduação</NavLink>
            ) : null}
            {can.seeFinance(membership.role) ? (
              <NavLink href={financePath(academy.slug)}>Financeiro</NavLink>
            ) : null}
            <NavLink href={`${base}/students`}>Alunos</NavLink>
            <NavLink href={`${base}/instructors`}>Professores</NavLink>
            <NavLink href={`${base}/team`}>Equipe</NavLink>
            {can.editSettings(membership.role) ? (
              <NavLink href={`${base}/settings`}>Configurações</NavLink>
            ) : null}
          </>
        }
      />
      <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <p className="text-muted-foreground text-sm">{academy.name}</p>
        {/* Marcação de chamada que não foi salva depois de a pessoa sair dela (UX-01), em toda
            página da academia. Só para quem vê o detalhe das presenças (D-S3-10). */}
        {can.seeAttendanceDetails(membership.role) ? (
          <UnsavedRollsNotice slug={academy.slug} userId={user.id} />
        ) : null}
        {children}
      </main>
    </>
  );
}
