"use client";

import { BellRing, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { StatIcon } from "@/components/app/stat-card";
import { FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/forms";
import type { DeviceState } from "@/lib/notices/device";

import { readDevice, turnOnDevice, VAPID_PUBLIC_KEY } from "./device-client";
import { allowInvite, inviteRefused, refuseInvite } from "./device-memory";

/**
 * O convite para ligar os avisos, no Início do portal e na Visão geral da equipe. Só no aplicativo instalado, e só com os
 * avisos desligados. A permissão do celular é pedida depois do toque. "Agora não" vale para sempre neste aparelho: quem
 * mudar de ideia acha os avisos no rodapé do portal e em Minha conta.
 */
export function NoticeInvite({
  slug,
  text,
  settingsHref,
}: {
  slug: string;
  /** O que a pessoa passa a receber. */
  text: string;
  /** Onde ela escolhe quais quer. */
  settingsHref: string;
}) {
  const userId = useOpenedBy();
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [reply, setReply] = useState<ActionState>({ status: "idle" });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY || inviteRefused(slug)) return;
    let here = true;
    void readDevice(slug, userId).then((state) => {
      if (here) setDevice(state);
    });
    return () => {
      here = false;
    };
  }, [slug, userId]);

  if (device !== "off" && !touched) return null;
  if (device === null) return null;
  return (
    <section
      aria-labelledby="notice-invite"
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-4 rounded-(--radius-card) p-5 ring-1 sm:px-6"
    >
      <div className="flex min-w-0 items-start gap-3">
        <StatIcon tone="navy">{device === "on" ? <CircleCheck /> : <BellRing />}</StatIcon>
        <div className="grid min-w-0 gap-1">
          <h2 id="notice-invite" className="text-lg leading-tight font-bold">
            {device === "on" ? "Avisos ligados" : "Receba avisos no celular"}
          </h2>
          <p className="text-muted-foreground text-[0.9375rem] text-pretty">
            {device === "denied"
              ? "O aparelho está bloqueando os avisos deste aplicativo. Só você libera, nos ajustes dele."
              : device === "on"
                ? "Eles chegam neste aparelho. Escolha quais quer, ou desligue quando quiser."
                : text}
          </p>
        </div>
      </div>
      <FormMessage state={reply.status === "error" ? reply : { status: "idle" }} />
      <div className="flex flex-wrap gap-2">
        {device === "on" || device === "denied" ? (
          <Button asChild variant="outline" className="h-12 rounded-full px-5">
            <Link href={settingsHref}>
              {device === "on" ? "Escolher os avisos" : "Ver como liberar"}
            </Link>
          </Button>
        ) : (
          <>
            <Button
              type="button"
              className="h-12 rounded-full px-5"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setTouched(true);
                const result = await turnOnDevice(slug, userId);
                if (result.device === "on") allowInvite(slug);
                // Bloqueado: na próxima visita, não insiste.
                if (result.device === "denied") refuseInvite(slug);
                setDevice(result.device);
                setReply(result.reply);
                setBusy(false);
              }}
            >
              <BellRing aria-hidden />
              {busy ? "Ligando…" : "Ligar os avisos"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-12 rounded-full px-4"
              disabled={busy}
              onClick={() => {
                refuseInvite(slug);
                setTouched(false);
                setDevice(null);
              }}
            >
              Agora não
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
