import {
  ArrowLeft,
  CircleAlert,
  Download,
  FileArchive,
  History,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { Button } from "@/components/ui/button";
import { requireAcademy } from "@/lib/data/academies";
import { lastDataExport } from "@/lib/data/data-export-history";
import {
  EXPORT_FILES,
  EXPORT_README_FILE,
  EXPORT_SUBJECTS,
  exportDownloadPath,
  exportErrorMessage,
} from "@/lib/export/academy";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

export const metadata: Metadata = { title: "Exportar dados" };

const EXCLUDED = [
  "Fotos dos alunos e os PDFs dos certificados",
  "Senhas e dados de acesso",
  "Dados de outras academias",
  "O histórico técnico de alterações",
];

function formatExportDate(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return `${date} às ${time}`;
}

/**
 * Configurações → Exportar dados (Sprint 10a, plano seção 4): só o dono (D-S10-3). O que vem e o que
 * não vem no arquivo, a última exportação e o botão "Baixar os dados", um formulário POST nativo para
 * a rota `download` (que confere a origem, o papel e o limite de 3 por hora, e devolve o .zip sem
 * guardar nada). Aparece também na academia suspensa: o dado é dela. Os erros da rota voltam como
 * `?erro=<chave>` e viram o texto em português do mapa de erros (nunca o texto da URL).
 */
export default async function ExportSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ academySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só o dono. Para os outros papéis a página não existe (404); a rota e o banco recusam de novo.
  if (!can.exportAcademyData(membership.role)) notFound();

  const last = await loadSection(lastDataExport(academy.id));
  const rawError = Array.isArray(sp.erro) ? sp.erro[0] : sp.erro;
  // Só a lista fechada de chaves da rota; qualquer outra coisa vira a mensagem genérica.
  const errorText = rawError ? exportErrorMessage(rawError) : null;
  const base = `/app/${academy.slug}/settings`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={base}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Configurações
      </Link>
      <PageHeader
        title="Exportar dados"
        description="Uma cópia dos dados da academia num arquivo .zip, com uma planilha (CSV) por assunto. Só você, o dono, pode baixar."
      />

      {errorText ? (
        <p
          role="alert"
          data-export-error
          className="border-destructive/40 text-destructive bg-card flex items-start gap-2 rounded-2xl border p-3 pl-4 text-sm font-semibold"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 text-pretty">{errorText}</span>
        </p>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard
          icon={<FileArchive />}
          title="O que vem no arquivo"
          description="Datas no formato AAAA-MM-DD e valores em centavos, para abrir no Excel ou no Google Planilhas."
        >
          <div className="grid gap-6 sm:grid-cols-2">
            <ul className="grid content-start gap-2.5 text-sm" data-export-included>
              {EXPORT_SUBJECTS.map((subject) => (
                <li key={subject} className="flex items-start gap-2">
                  <ShieldCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-pretty">{EXPORT_FILES[subject].description}</span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {EXPORT_FILES[subject].file}
                    </span>
                  </span>
                </li>
              ))}
              <li className="flex items-start gap-2">
                <ShieldCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-pretty">O que é cada arquivo e a data da exportação.</span>
                  <span className="text-muted-foreground font-mono text-xs">
                    {EXPORT_README_FILE}
                  </span>
                </span>
              </li>
            </ul>
            <div className="grid content-start gap-2">
              <h3 className="text-sm font-bold">O que não vem</h3>
              <ul className="grid gap-2 text-sm" data-export-excluded>
                {EXCLUDED.map((item) => (
                  <li key={item} className="text-muted-foreground flex items-start gap-2">
                    <X className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="text-pretty">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          icon={<Download />}
          tone="orange"
          title="Baixar"
          description="O arquivo é gerado na hora e não fica guardado na BeltFlow. Até 3 exportações por hora."
        >
          <div className="grid gap-5">
            <div className="flex items-start gap-2.5 text-sm" data-last-export>
              <History className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
              {last.ok ? (
                last.value ? (
                  <p className="text-pretty">
                    Última exportação em{" "}
                    <span className="font-semibold">{formatExportDate(last.value.exportedAt)}</span>
                    , por <span className="font-semibold">{last.value.exportedByName}</span>.
                  </p>
                ) : (
                  <p className="text-muted-foreground">Os dados ainda não foram exportados.</p>
                )
              ) : (
                <p className="text-muted-foreground">
                  Não foi possível carregar a última exportação agora.
                </p>
              )}
            </div>
            <p className="text-muted-foreground text-xs text-pretty">
              O arquivo tem dados pessoais de alunos e responsáveis. Guarde em lugar seguro e não
              mande por grupos de mensagem.
            </p>
            {/* POST nativo: o navegador baixa o .zip e fica nesta página. Funciona na academia
                suspensa (nada é gravado na academia, só o registro da exportação). */}
            <form method="post" action={exportDownloadPath(academy.slug)}>
              <Button type="submit" variant="action" className="w-full sm:w-fit">
                Baixar os dados
                <Download aria-hidden />
              </Button>
            </form>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
