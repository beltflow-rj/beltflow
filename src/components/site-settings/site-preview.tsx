import { AtSign, Mail, MapPin, MessageCircle } from "lucide-react";

import { formatScheduleSummary } from "@/lib/classes/format";

import { formatWhatsapp } from "./view";

export type SitePreviewData = {
  academyName: string;
  cityLine: string | null;
  headline: string | null;
  about: string | null;
  addressLine: string | null;
  whatsapp: string | null;
  instagram: string | null;
  contactEmail: string | null;
  logoUrl: string | null;
};

export type SitePreviewClass = {
  id: string;
  name: string;
  audience: string;
  schedules: { weekday: number; startTime: string; endTime: string }[];
};

/**
 * Prévia do site dentro do app (plano 4.2): o que o visitante vai ver, montado com os mesmos dados
 * (conteúdo do site, cidade, turmas marcadas e os horários delas). Não é a página pública: é um
 * resumo para conferir antes de publicar. Sem links ativos (a prévia não liga nem abre nada).
 */
export function SitePreview({
  data,
  classes,
}: {
  data: SitePreviewData;
  classes: SitePreviewClass[];
}) {
  const whatsapp = formatWhatsapp(data.whatsapp);
  return (
    <div className="ring-border bg-background grid gap-5 rounded-2xl p-5 ring-1 sm:p-6">
      <div className="flex items-center gap-3">
        {data.logoUrl ? (
          // Logo público (bucket site-assets): a mesma imagem do site.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.logoUrl}
            alt={`Logo de ${data.academyName}`}
            className="size-12 rounded-xl object-contain"
          />
        ) : null}
        <div className="grid min-w-0">
          <p className="text-lg font-extrabold break-words">{data.academyName}</p>
          {data.cityLine ? <p className="text-muted-foreground text-sm">{data.cityLine}</p> : null}
        </div>
      </div>

      {data.headline ? (
        <p className="text-2xl leading-tight font-extrabold tracking-[-0.02em] text-balance">
          {data.headline}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm italic">Sem chamada ainda.</p>
      )}

      {data.about ? (
        <p className="text-muted-foreground text-sm whitespace-pre-line">{data.about}</p>
      ) : null}

      <div>
        <span className="bg-action inline-flex min-h-11 items-center rounded-full px-5 text-base font-bold text-white">
          Agendar aula experimental
        </span>
        <span className="sr-only"> (só na prévia: o botão funciona no site publicado)</span>
      </div>

      <div className="grid gap-2">
        <p className="text-sm font-bold">Horários</p>
        {classes.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma turma marcada para aparecer.</p>
        ) : (
          <ul className="grid gap-2">
            {classes.map((c) => (
              <li key={c.id} className="bg-card rounded-xl px-3 py-2 text-sm">
                <span className="font-bold">{c.name}</span>
                <span className="text-muted-foreground block">
                  {c.audience}. {formatScheduleSummary(c.schedules)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ul className="text-muted-foreground grid gap-1.5 text-sm">
        {data.addressLine ? (
          <li className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            {data.addressLine}
          </li>
        ) : null}
        {whatsapp ? (
          <li className="flex items-start gap-2">
            <MessageCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            WhatsApp {whatsapp}
          </li>
        ) : null}
        {data.instagram ? (
          <li className="flex items-start gap-2">
            <AtSign className="mt-0.5 size-4 shrink-0" aria-hidden />
            Instagram {data.instagram}
          </li>
        ) : null}
        {data.contactEmail ? (
          <li className="flex items-start gap-2">
            <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="break-all">{data.contactEmail}</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
