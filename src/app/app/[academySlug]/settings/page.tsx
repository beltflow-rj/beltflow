import {
  ArrowUpRight,
  Award,
  BellRing,
  FileArchive,
  Globe,
  GraduationCap,
  History,
  Receipt,
  Smartphone,
  UserCog,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { auditHistoryPath } from "@/components/audit/view";
import { actionsSettingsPath } from "@/lib/actions/domain";
import { academySubscriptionPath } from "@/lib/billing/domain";
import { certificateSettingsPath } from "@/components/certificates/view";
import { siteSettingsPath } from "@/components/site-settings/view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateSettingsAction } from "@/features/academy/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { noticeSettingsPath } from "@/lib/notices/domain";
import { can, canManageTeam } from "@/lib/permissions/roles";
import { formatPhoneBR } from "@/lib/students/domain";

import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Configurações" };

/** Atalho para outra tela de configuração: ícone, título, uma frase e a seta. Todo o cartão é o link. */
function ShortcutCard({
  href,
  icon,
  tone,
  title,
  text,
}: {
  href: string;
  icon: React.ReactNode;
  tone: "navy" | "purple" | "orange";
  title: string;
  text: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group/shortcut focus-visible:ring-ring/50 block rounded-(--radius-card) outline-none focus-visible:ring-3"
      >
        <Card className="group-hover/shortcut:shadow-raised flex-row items-center gap-4 px-5 transition-shadow duration-150 ease-(--ease-brand) sm:px-6">
          <StatIcon tone={tone}>{icon}</StatIcon>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h3 className="text-base font-bold">{title}</h3>
            <p className="text-muted-foreground text-sm text-pretty">{text}</p>
          </div>
          <ArrowUpRight
            aria-hidden
            className="text-muted-foreground group-hover:text-foreground size-5 shrink-0 transition-transform duration-150 ease-(--ease-brand) group-hover/shortcut:translate-x-0.5 group-hover/shortcut:-translate-y-0.5"
          />
        </Card>
      </Link>
    </li>
  );
}

/**
 * Configurações da academia (design v2): o formulário dos dados e do fuso num cartão e, ao lado,
 * os atalhos para o certificado, os professores e a equipe. Só dono e admin chegam aqui.
 */
export default async function SettingsPage({ params }: PageProps<"/app/[academySlug]/settings">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só dono e admin configuram a academia; para os outros papéis a página não existe (404).
  if (!can.editSettings(membership.role)) notFound();

  const settings = await getAcademySettings(academy.id);
  const role = membership.role;
  const base = `/app/${academy.slug}`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader title="Configurações" description="Dados da academia e fuso horário." />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
            <InitialsAvatar
              name={academy.name}
              tone="brand"
              className="row-span-2 size-14 text-lg"
            />
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Dados da academia</h2>
            </CardTitle>
            <CardDescription>O nome aparece para toda a equipe no painel.</CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm
              action={updateSettingsAction.bind(null, academy.slug)}
              defaults={{
                name: academy.name,
                timezone: settings.timezone,
                phone: formatPhoneBR(settings.phone),
                city: settings.city ?? "",
                state: settings.state ?? "",
              }}
            />
          </CardContent>
        </Card>

        <section aria-labelledby="mais-ajustes" className="grid gap-4">
          <h2 id="mais-ajustes" className="text-lg font-extrabold tracking-[-0.02em]">
            Mais ajustes
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            {can.seeCertificateSettings(role) ? (
              <ShortcutCard
                href={certificateSettingsPath(academy.slug)}
                icon={<Award />}
                tone="orange"
                title={
                  can.editCertificateSettings(role)
                    ? "Editar certificado"
                    : "Ver modelo do certificado"
                }
                text={
                  can.editCertificateSettings(role)
                    ? "Modelo, cor, texto, assinaturas e logo dos certificados."
                    : "Veja a prévia do modelo dos certificados. Só o dono muda."
                }
              />
            ) : null}
            {can.showOnSite(role) ? (
              <ShortcutCard
                href={siteSettingsPath(academy.slug)}
                icon={<Globe />}
                tone="navy"
                title="Site da academia"
                text={
                  can.publishSite(role)
                    ? "Prévia, publicar e tirar do ar, e quais turmas aparecem no site."
                    : "Prévia do site e quais turmas aparecem nele."
                }
              />
            ) : null}
            <ShortcutCard
              href={actionsSettingsPath(academy.slug)}
              icon={<BellRing />}
              tone="orange"
              title="Ações: prazos e mensagens"
              text={
                can.configureActions(role)
                  ? "Quando cada aviso aparece, desde quando a academia usa o BeltFlow e o texto das mensagens."
                  : "Veja os prazos dos avisos e as mensagens. Só o dono muda."
              }
            />
            {can.manageNotices(role) ? (
              <ShortcutCard
                href={noticeSettingsPath(academy.slug)}
                icon={<Smartphone />}
                tone="navy"
                title="Avisos no celular"
                text="O que a academia avisa sozinha, e quem ainda não recebe."
              />
            ) : null}
            <ShortcutCard
              href={`${base}/instructors`}
              icon={<GraduationCap />}
              tone="navy"
              title="Professores"
              text="Quem dá aula, com faixa e grau."
            />
            {canManageTeam(role) ? (
              <ShortcutCard
                href={`${base}/team`}
                icon={<UserCog />}
                tone="purple"
                title="Equipe"
                text="Convites, papéis e quem aprova graduações."
              />
            ) : null}
            {can.seeAcademySubscription(role) ? (
              <ShortcutCard
                href={academySubscriptionPath(academy.slug)}
                icon={<Receipt />}
                tone="orange"
                title="Assinatura"
                text="Plano da BeltFlow, situação, faturas e como pagar. Só você, o dono, vê."
              />
            ) : null}
            {can.exportAcademyData(role) ? (
              <ShortcutCard
                href={`${base}/settings/export`}
                icon={<FileArchive />}
                tone="navy"
                title="Exportar dados"
                text="Baixe uma cópia dos dados da academia: alunos, presenças, graduações e mensalidades. Só você, o dono, pode."
              />
            ) : null}
            {can.seeAudit(role) ? (
              <ShortcutCard
                href={auditHistoryPath(academy.slug)}
                icon={<History />}
                tone="navy"
                title="Histórico de alterações"
                text="Ver histórico: quem mudou o quê na academia, e quando. Só você, o dono, vê."
              />
            ) : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
