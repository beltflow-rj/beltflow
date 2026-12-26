import { PortalHome } from "@/components/portal/home";
import { readStudentParam } from "@/components/portal/view";
import { requirePortal } from "@/lib/auth/portal";
import { noticeInviteText } from "@/lib/data/notices";
import {
  getFamilyOpen,
  getPortalOverview,
  listPortalAnnouncements,
  recentPortalMessages,
} from "@/lib/data/portal";
import { loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";

/**
 * Início do portal. O aluno vem do `?aluno=` (o responsável com mais de um filho) e é conferido no
 * banco junto com o slug; qualquer recusa é 404.
 */
export default async function PortalHomePage({
  params,
  searchParams,
}: PageProps<"/portal/[academySlug]">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const portal = await requirePortal(academySlug, readStudentParam(sp.aluno));
  const [overview, announcements, family, messages, invite] = await Promise.all([
    getPortalOverview(portal),
    // Os recados falham sozinhos: sem eles, o resto do Início continua.
    loadSection(listPortalAnnouncements(portal)),
    loadSection(getFamilyOpen(portal)),
    loadSection(recentPortalMessages(portal)),
    noticeInviteText(portal.academy.slug),
  ]);
  return (
    <PortalHome
      slug={portal.academy.slug}
      linkStudentId={portal.students.length > 1 ? portal.student.studentId : null}
      relation={portal.student.relation}
      academyName={portal.academy.name}
      // Conta sem nome: o nome do aluno só serve quando a conta é dele. Para o responsável, só "Oss!".
      accountName={
        portal.user.fullName ||
        (portal.student.relation === "self" ? portal.student.studentName : "")
      }
      overview={overview}
      announcements={announcements}
      family={family}
      messages={messages}
      noticeInvite={invite}
      // O portal não lê o fuso da academia; o tempo na faixa é em meses, e o fuso padrão do app
      // (America/Sao_Paulo) erra no máximo um dia perto da meia-noite.
      today={todayIn("America/Sao_Paulo")}
    />
  );
}
