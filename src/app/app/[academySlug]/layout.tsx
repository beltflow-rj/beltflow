import { AppHeader, NavLink } from "@/components/app/app-header";
import { isPlatformAdmin } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";

export default async function AcademyLayout({
  children,
  params,
}: LayoutProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, user } = await requireAcademy(academySlug);
  const admin = await isPlatformAdmin();

  return (
    <>
      <AppHeader
        user={user}
        isPlatformAdmin={admin}
        nav={
          <>
            <NavLink href={`/app/${academy.slug}`}>Início</NavLink>
            <NavLink href={`/app/${academy.slug}/team`}>Equipe</NavLink>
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
