import { BellRing, ListChecks, Smartphone } from "lucide-react";

import { SectionCard } from "@/components/app/section-card";
import type { MyNotice } from "@/lib/data/notices";
import { MY_NOTICE_LABELS } from "@/lib/notices/domain";

import { DeviceCard } from "./device-card";
import { NoticeSwitch } from "./notice-switch";

/** Os avisos da pessoa: este aparelho e quais ela quer. A mesma tela na equipe e no portal. */
export function MyNotices({
  slug,
  notices,
  appHref,
  appName,
}: {
  slug: string;
  notices: readonly MyNotice[];
  appHref: string;
  appName: string;
}) {
  const used = notices.filter((n) => n.academyOn);
  const off = notices.filter((n) => !n.academyOn);
  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2 lg:gap-8">
      <SectionCard id="aparelho" title="Este aparelho" icon={<Smartphone />}>
        <DeviceCard slug={slug} appHref={appHref} appName={appName} />
      </SectionCard>
      <SectionCard
        id="quais"
        title="Quais você quer"
        icon={<ListChecks />}
        description="Vale para todos os seus aparelhos. Muda na hora."
      >
        <ul className="divide-border/70 -my-4 grid divide-y">
          {used.map(({ kind, wanted }) => (
            <li key={kind} className="min-w-0">
              <NoticeSwitch
                slug={slug}
                owner="person"
                kind={kind}
                label={MY_NOTICE_LABELS[kind].label}
                hint={MY_NOTICE_LABELS[kind].hint}
                on={wanted}
              />
            </li>
          ))}
          {off.length > 0 ? (
            <li className="text-muted-foreground py-4 text-sm text-pretty">
              A academia não usa hoje:{" "}
              {off.map(({ kind }) => MY_NOTICE_LABELS[kind].label).join(", ")}.
            </li>
          ) : null}
        </ul>
      </SectionCard>
      <p className="text-muted-foreground flex items-start gap-2 text-sm text-pretty lg:col-span-2">
        <BellRing className="mt-0.5 size-4 shrink-0" aria-hidden />
        Na tela bloqueada nunca aparece nome de aluno, valor nem o texto do recado.
      </p>
    </div>
  );
}
