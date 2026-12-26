import { ArrowLeft, BellRing, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AlertSettingsForm } from "@/components/actions/settings-form";
import { TemplateForm, TemplateView } from "@/components/actions/template-form";
import { THRESHOLDS, thresholdValueText } from "@/components/actions/view";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { saveAlertSettingsAction, saveMessageTemplateAction } from "@/features/actions/actions";
import { ALERT_KIND_LABELS, ALERT_KINDS, TEMPLATE_KINDS } from "@/lib/actions/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAlertSettings, getMessageTemplates } from "@/lib/data/actions";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { formatDateBR, todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Ações: prazos e mensagens" };

/**
 * Configurações → Ações (Sprint 08a, D-S8-2 e D-S8-14): os sinais ligados e os prazos de cada um,
 * desde quando a academia usa o BeltFlow e os modelos de mensagem com prévia. Só o dono muda (save_alert_settings e
 * save_message_template); o admin vê tudo só para ler, sem campo nem botão que não funcionaria.
 */
export default async function ActionSettingsPage({
  params,
}: PageProps<"/app/[academySlug]/settings/actions">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  // Dono e admin chegam aqui (como as outras configurações); só o dono edita.
  if (!can.editSettings(role)) notFound();
  const edit = can.configureActions(role);

  const [{ timezone }, settings, templates] = await Promise.all([
    getAcademySettings(academy.id),
    getAlertSettings(academy.id),
    getMessageTemplates(academy.id),
  ]);
  const today = todayIn(timezone);
  const enabled = new Set(settings.enabledKinds);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={`/app/${academy.slug}/settings`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Configurações
      </Link>

      <PageHeader
        title="Ações: prazos e mensagens"
        description={
          edit
            ? "Quando cada aviso aparece para a equipe e o texto pronto das mensagens. No WhatsApp, nada sai sozinho."
            : "Quando cada aviso aparece e o texto pronto das mensagens. Só o dono muda."
        }
      />

      <div className="grid min-w-0 items-start gap-6 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <SectionCard
          id="sinais"
          title="Sinais e prazos"
          icon={<BellRing />}
          description={
            edit
              ? "Desligue o que não ajuda a sua academia: some das Ações na hora, e volta se você religar. O app olha os dados ao abrir as Ações."
              : "Os sinais ligados e o prazo de cada um, como o dono deixou."
          }
          roomy
        >
          {edit ? (
            <AlertSettingsForm
              action={saveAlertSettingsAction.bind(null, academy.slug)}
              settings={settings}
              today={today}
            />
          ) : (
            <div className="grid gap-5">
              <ul className="divide-border/70 grid divide-y">
                {ALERT_KINDS.map((kind) => (
                  <li key={kind} className="grid gap-1 py-3 first:pt-0">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[0.9375rem] font-bold">
                      {ALERT_KIND_LABELS[kind]}
                      <span className="text-muted-foreground text-sm font-semibold">
                        {enabled.has(kind) ? "Ligado" : "Desligado"}
                      </span>
                    </p>
                    {THRESHOLDS[kind].length > 0 ? (
                      <p className="text-muted-foreground text-sm">
                        {THRESHOLDS[kind]
                          .map((t) => thresholdValueText(t, settings[t.name] as number))
                          .join(". ")}
                        .
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="text-sm">
                <span className="font-semibold">Desde quando a academia usa o BeltFlow:</span>{" "}
                {settings.pilotStartedOn ? formatDateBR(settings.pilotStartedOn) : "não marcado"}.
              </p>
            </div>
          )}
        </SectionCard>

        <SectionCard
          id="mensagens"
          title="Mensagens prontas"
          icon={<MessageCircle />}
          tone="green"
          description={
            edit
              ? "O texto abre pronto no WhatsApp do seu aparelho, para você revisar e enviar. Para aluno menor, vai ao responsável legal."
              : "O texto abre pronto no WhatsApp do aparelho, para revisar e enviar. Para aluno menor, vai ao responsável legal. Os textos são do dono."
          }
          roomy
          contentClassName="grid gap-8"
        >
          {TEMPLATE_KINDS.map((kind) => {
            const template = templates[kind];
            return (
              <section key={kind} aria-labelledby={`modelo-${kind}`} className="grid gap-3">
                <h3 id={`modelo-${kind}`} className="text-base font-bold">
                  {ALERT_KIND_LABELS[kind]}
                </h3>
                {edit ? (
                  <TemplateForm
                    // Nova versão (ou de volta ao padrão): o editor renasce com o texto salvo.
                    key={`${kind}:${template.version}:${template.isDefault}`}
                    kind={kind}
                    body={template.body}
                    version={template.version}
                    isDefault={template.isDefault}
                    academyName={academy.name}
                    action={saveMessageTemplateAction.bind(null, academy.slug)}
                  />
                ) : (
                  <TemplateView
                    kind={kind}
                    body={template.body}
                    isDefault={template.isDefault}
                    academyName={academy.name}
                  />
                )}
              </section>
            );
          })}
        </SectionCard>
      </div>
    </div>
  );
}
