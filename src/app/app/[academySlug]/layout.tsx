import {
  Award,
  BellRing,
  CalendarDays,
  FileSignature,
  FolderDown,
  GraduationCap,
  HandCoins,
  LayoutGrid,
  ListChecks,
  Megaphone,
  Receipt,
  ScrollText,
  Settings2,
  TrendingUp,
  Trophy,
  UserCog,
  UserSearch,
  Users,
  Wallet,
} from "lucide-react";

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { navBadge } from "@/components/actions/view";
import { InstallTitle } from "@/components/academy-app/install-title";
import { InstalledApp } from "@/components/academy-app/installed-app";
import { AcademyReadOnlyProvider } from "@/components/app/academy-read-only";
import { AppShell, type NavSection } from "@/components/app/app-shell";
import { OpenedByProvider } from "@/components/app/opened-by";
import { DeviceOwner } from "@/components/notices/device-owner";
import { BillingBannerStrip } from "@/components/billing/billing-banner";
import { UnsavedRollsNotice } from "@/components/classes/unsaved-rolls-notice";
import { ContractBanner } from "@/components/contract/contract-banner";
import { ContractGate } from "@/components/contract/contract-gate";
import { ContractScreen } from "@/components/contract/contract-screen";
import { SupportSheetProvider, SupportSheetTrigger } from "@/components/support/support-sheet";
import { sendSupportMessageAction } from "@/features/support/actions";
import { actionsPath, resultsPath } from "@/lib/actions/domain";
import { teamAppPath } from "@/lib/app-look/domain";
import { appMetadata } from "@/lib/app-look/metadata";
import { noticeSettingsPath } from "@/lib/notices/domain";
import { announcementsPath } from "@/lib/announcements/domain";
import { isPlatformAdmin } from "@/lib/auth/session";
import { academySubscriptionPath } from "@/lib/billing/domain";
import { championshipsPath } from "@/lib/championships/domain";
import { attendancePath, classesPath } from "@/lib/classes/paths";
import { contractPath } from "@/lib/contract/domain";
import { getMyAcademies, requireAcademy } from "@/lib/data/academies";
import { alertCounts, refreshAlerts } from "@/lib/data/actions";
import { academyContract, contractStatus } from "@/lib/data/contract";
import { billingBanner } from "@/lib/data/subscription";
import { mySupportMessages } from "@/lib/data/support";
import {
  batchPaymentsPath,
  cashPath,
  financePath,
  overduePath,
  receivePath,
} from "@/lib/finance/paths";
import { graduationPath } from "@/lib/graduation/paths";
import { exportPagePath } from "@/lib/export/academy";
import {
  type AcademyRole,
  can,
  canRecordPayments,
  ROLE_LABELS,
  seesReceive,
} from "@/lib/permissions/roles";
import { PATHNAME_HEADER } from "@/lib/request-path";
import { loadSection } from "@/lib/sections";
import { portalInvitesPath } from "@/lib/students/portal-people";

/**
 * Menu da academia por papel (design v2). As permissões são as do menu de antes, decididas aqui no
 * servidor: Graduações e Certificados para dono, admin e professor; Financeiro para dono, admin e
 * financeiro; Interessados e Configurações para dono e admin. Só entram telas que existem (nada inerte).
 * Ações (Sprint 08a) para todos, com o contador dos avisos abertos que o papel vê (D-S8-12, só no
 * app); Resultados para dono e admin. Campeonatos (Sprint 08b) para todos menos o financeiro. O Mural
 * (Sprint 14) para todos: dono e admin escrevem, os outros leem.
 * Assinatura (Sprint 09a, a conta da academia com a BeltFlow) só para o dono. Receber (19c), só para o professor que o
 * dono liberou.
 */
function academySections(
  slug: string,
  role: AcademyRole,
  permissions: readonly string[],
  openAlerts: number | null,
): NavSection[] {
  const base = `/app/${slug}`;
  const certificates = `${graduationPath(slug)}/certificates`;
  const subscription = academySubscriptionPath(slug);
  return [
    {
      key: "academia",
      label: "Academia",
      items: [
        { href: base, label: "Visão geral", icon: <LayoutGrid aria-hidden />, exact: true },
        ...(can.seeActions(role)
          ? [
              {
                href: actionsPath(slug),
                label: "Ações",
                icon: <BellRing aria-hidden />,
                badge: openAlerts === null ? null : navBadge(openAlerts),
              },
            ]
          : []),
        { href: `${base}/students`, label: "Alunos", icon: <Users aria-hidden /> },
        // CRM de interessados (Sprint 07b): dono e admin (D-S7-11).
        ...(can.seeLeads(role)
          ? [{ href: `${base}/leads`, label: "Interessados", icon: <UserSearch aria-hidden /> }]
          : []),
        { href: classesPath(slug), label: "Turmas", icon: <CalendarDays aria-hidden /> },
        { href: attendancePath(slug), label: "Frequência", icon: <ListChecks aria-hidden /> },
        ...(can.seeAnnouncements(role)
          ? [{ href: announcementsPath(slug), label: "Mural", icon: <Megaphone aria-hidden /> }]
          : []),
        ...(can.seeGraduation(role)
          ? [
              {
                href: graduationPath(slug),
                label: "Graduações",
                icon: <Award aria-hidden />,
                // Certificados tem item próprio: só um item aceso por vez.
                except: can.seeCertificates(role) ? [certificates] : [],
              },
            ]
          : []),
        ...(can.seeFinance(role)
          ? [{ href: financePath(slug), label: "Financeiro", icon: <Wallet aria-hidden /> }]
          : []),
        ...(seesReceive(role, permissions)
          ? [{ href: receivePath(slug), label: "Receber", icon: <HandCoins aria-hidden /> }]
          : []),
      ],
    },
    {
      key: "ferramentas",
      label: "Ferramentas",
      items: [
        ...(can.seeCertificates(role)
          ? [{ href: certificates, label: "Certificados", icon: <ScrollText aria-hidden /> }]
          : []),
        ...(can.seeResults(role)
          ? [{ href: resultsPath(slug), label: "Resultados", icon: <TrendingUp aria-hidden /> }]
          : []),
        ...(can.seeChampionships(role)
          ? [{ href: championshipsPath(slug), label: "Campeonatos", icon: <Trophy aria-hidden /> }]
          : []),
      ],
    },
    {
      key: "configuracoes",
      label: "Configurações",
      items: [
        { href: `${base}/instructors`, label: "Professores", icon: <GraduationCap aria-hidden /> },
        { href: `${base}/team`, label: "Equipe", icon: <UserCog aria-hidden /> },
        ...(can.editSettings(role)
          ? [
              {
                href: `${base}/settings`,
                label: "Configurações",
                icon: <Settings2 aria-hidden />,
                // Assinatura tem item próprio: só um item aceso por vez.
                except: can.seeAcademySubscription(role) ? [subscription] : [],
              },
            ]
          : []),
        ...(can.seeAcademySubscription(role)
          ? [{ href: subscription, label: "Assinatura", icon: <Receipt aria-hidden /> }]
          : []),
      ],
    },
  ];
}

/** O aplicativo da equipe é o da academia, com a área do painel (Sprint 20a). O título é o de cada página. */
export async function generateMetadata({
  params,
}: LayoutProps<"/app/[academySlug]">): Promise<Metadata> {
  return appMetadata((await params).academySlug, { team: true });
}

export default async function AcademyLayout({
  children,
  params,
}: LayoutProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const role = membership.role;
  // Resultados é só de dono e admin. O layout decide antes do streaming (o loading.tsx da
  // academia faria o notFound() da página sair com status 200): quem não vê recebe 404. A página
  // confere de novo.
  const pathname = (await headers()).get(PATHNAME_HEADER) ?? "";
  const results = resultsPath(academy.slug);
  if ((pathname === results || pathname.startsWith(`${results}/`)) && !can.seeResults(role)) {
    notFound();
  }
  // Campeonatos (08b): o financeiro não vê; mesma razão (404 de verdade, antes do streaming).
  const championships = championshipsPath(academy.slug);
  if (
    (pathname === championships || pathname.startsWith(`${championships}/`)) &&
    !can.seeChampionships(role)
  ) {
    notFound();
  }
  // Criar e editar evento da academia: só dono e admin (a página confere de novo).
  if (
    (pathname === `${championships}/new` ||
      (pathname.startsWith(`${championships}/`) && pathname.endsWith("/edit"))) &&
    !can.manageAcademyChampionships(role)
  ) {
    notFound();
  }
  // Mural (Sprint 14): a equipe inteira lê a lista; escrever e editar, só dono e admin.
  if (
    pathname.startsWith(`${announcementsPath(academy.slug)}/`) &&
    !can.manageAnnouncements(role)
  ) {
    notFound();
  }
  // Assinatura (09a): só o dono (a página confere de novo; o banco também).
  const subscription = academySubscriptionPath(academy.slug);
  if (
    (pathname === subscription || pathname.startsWith(`${subscription}/`)) &&
    !can.seeAcademySubscription(role)
  ) {
    notFound();
  }
  // Pronto para o piloto (10a): importar alunos é de dono e admin; exportar os dados, só do dono.
  // Mesma razão (404 de verdade, antes do streaming); as páginas, a rota e o banco conferem de novo.
  const studentImport = `/app/${academy.slug}/students/import`;
  if (
    (pathname === studentImport || pathname.startsWith(`${studentImport}/`)) &&
    !can.importStudents(role)
  ) {
    notFound();
  }
  // Convidar para o portal (16): dono e administrador.
  if (pathname === portalInvitesPath(academy.slug) && !can.managePortalAccess(role)) notFound();
  // O aplicativo da academia (20a): os mesmos, que levam os alunos ao portal.
  if (pathname === teamAppPath(academy.slug) && !can.managePortalAccess(role)) notFound();
  // Vários pagamentos de uma vez (17b): só quem registra (dono e financeiro).
  if (pathname === batchPaymentsPath(academy.slug) && !can.manageFinance(role)) notFound();
  // Caixa (19a): dono, administrador e financeiro.
  const cash = cashPath(academy.slug);
  if ((pathname === cash || pathname.startsWith(`${cash}/`)) && !can.seeFinance(role)) notFound();
  // Receber (19c): só o professor com a marca "Registra pagamentos".
  const receive = receivePath(academy.slug);
  if (
    (pathname === receive || pathname.startsWith(`${receive}/`)) &&
    !seesReceive(role, membership.permissions)
  ) {
    notFound();
  }
  // Quem atrasou (20b): quem registra pagamentos, inclusive o professor com a marca. O administrador vê no Financeiro.
  if (pathname === overduePath(academy.slug) && !canRecordPayments(role, membership.permissions)) {
    notFound();
  }
  // Avisos no celular (20b): dono e administrador escolhem os da academia.
  if (pathname === noticeSettingsPath(academy.slug) && !can.manageNotices(role)) notFound();
  const dataExport = exportPagePath(academy.slug);
  if (
    (pathname === dataExport || pathname.startsWith(`${dataExport}/`)) &&
    !can.exportAcademyData(role)
  ) {
    notFound();
  }
  // O contador das Ações falha sozinho: sem ele, o item aparece sem número. A faixa da assinatura
  // (09a) também: billingBanner nunca lança, e sem aviso não ocupa espaço.
  // "Suas mensagens" do Fale com a BeltFlow (10a), para todos os papéis; falha sozinha (a folha diz
  // que a lista não carregou e o envio continua funcionando).
  const [admin, academies, counts, banners, supportMessages, contract] = await Promise.all([
    isPlatformAdmin(),
    getMyAcademies(),
    can.seeActions(role)
      ? loadSection(refreshAlerts(academy.id).then(() => alertCounts(academy.id)))
      : null,
    can.seeBillingBanner(role) ? billingBanner(academy.id) : [],
    can.sendSupportMessage(role) ? loadSection(mySupportMessages(academy.id)) : null,
    can.seeAcademySubscription(role) ? contractStatus(academy.id) : null,
  ]);
  // Somente leitura (09a, UX-A2): a academia suspensa ou encerrada esconde as ações de criar e troca
  // o envio dos formulários por um aviso. Vem da mesma faixa do banco; o banco recusa de qualquer
  // jeito (private.require_writable_academy).
  const readOnly = banners.some((b) => b.kind === "cancelled")
    ? "cancelled"
    : banners.some((b) => b.kind === "suspended")
      ? "suspended"
      : null;
  // "Trocar de academia" só quando há para onde trocar (com um vínculo, /app volta para cá).
  const switchHref = academies.length > 1 || admin ? "/app" : undefined;

  // O contrato da assinatura (21b): o dono que nunca aceitou nenhuma versão lê e aceita antes de usar (VP4). Falhou ao
  // carregar o texto, o app abre: ninguém fica trancado do lado de fora por um erro nosso.
  const pending =
    contract?.state === "required" ? await loadSection(academyContract(academy.id)) : null;
  const contractText = pending?.ok ? pending.value : null;

  // Faixa da assinatura (09a): suspensa e encerrada para todos; o resto só para o dono.
  const billingStrip = (
    <BillingBannerStrip
      banners={banners}
      slug={academy.slug}
      canSeeSubscription={can.seeAcademySubscription(role)}
      onSubscriptionPage={pathname === subscription || pathname.startsWith(`${subscription}/`)}
    />
  );
  const shell = contractText ? (
    <AppShell
      navLabel="Seções da academia"
      sections={[
        {
          key: "academia",
          label: "Academia",
          items: [
            {
              href: `/app/${academy.slug}`,
              label: "Contrato",
              icon: <FileSignature aria-hidden />,
              exact: true,
            },
            { href: subscription, label: "Assinatura", icon: <Receipt aria-hidden /> },
            { href: dataExport, label: "Exportar dados", icon: <FolderDown aria-hidden /> },
          ],
        },
      ]}
      academy={{ name: academy.name, switchHref }}
      user={user}
      roleLabel={ROLE_LABELS[role]}
      isPlatformAdmin={admin}
      footerExtra={supportMessages ? <SupportSheetTrigger /> : null}
      notice={<div className="contents print:hidden">{billingStrip}</div>}
    >
      <ContractGate
        openPaths={[subscription, dataExport]}
        contract={<ContractScreen academy={academy} user={user} contract={contractText} first />}
      >
        {children}
      </ContractGate>
    </AppShell>
  ) : (
    <AppShell
      navLabel="Seções da academia"
      sections={academySections(
        academy.slug,
        role,
        membership.permissions,
        counts?.ok ? counts.value.pressing : null,
      )}
      academy={{ name: academy.name, switchHref }}
      user={user}
      roleLabel={ROLE_LABELS[membership.role]}
      isPlatformAdmin={admin}
      footerExtra={
        // Fale com a BeltFlow (10a): todos os papéis, também na academia suspensa. O item abre a
        // folha única do provider abaixo (a barra lateral e o menu do celular têm cada um o seu item).
        supportMessages ? <SupportSheetTrigger /> : null
      }
      notice={
        <div className="contents print:hidden">
          {billingStrip}
          {contract?.state === "outdated" ? (
            <ContractBanner path={contractPath(academy.slug)} changes={contract.changes} />
          ) : null}
          {/* Marcação de chamada que não foi salva depois de a pessoa sair dela (UX-01), em toda
              página da academia. Só para quem vê o detalhe das presenças (D-S3-10). */}
          {can.seeAttendanceDetails(membership.role) ? (
            <AcademyReadOnlyProvider kind={readOnly}>
              <UnsavedRollsNotice slug={academy.slug} />
            </AcademyReadOnlyProvider>
          ) : null}
        </div>
      }
    >
      <AcademyReadOnlyProvider kind={readOnly}>{children}</AcademyReadOnlyProvider>
    </AppShell>
  );
  // A folha do Fale com a BeltFlow fica fora do menu, uma vez só: o item do menu, o aviso da
  // academia suspensa e a tela de erro abrem a mesma folha (UX-B5).
  return (
    <OpenedByProvider userId={user.id}>
      <InstalledApp />
      <DeviceOwner />
      <InstallTitle slug={academy.slug} />
      {supportMessages ? (
        <SupportSheetProvider
          action={sendSupportMessageAction.bind(null, academy.slug)}
          messages={supportMessages.ok ? supportMessages.value : null}
          messagesFailed={!supportMessages.ok}
        >
          {shell}
        </SupportSheetProvider>
      ) : (
        shell
      )}
    </OpenedByProvider>
  );
}
