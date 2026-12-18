import { AppHeader, NavLink } from "@/components/app/app-header";
import { isPlatformAdmin } from "@/lib/auth/session";
import { attendancePath, classesPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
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
        {children}
      </main>
    </>
  );
}
