"use client";

import { BellOff, BellRing, LoaderCircle, Smartphone } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/forms";
import { type DeviceState, undoDenied } from "@/lib/notices/device";

import { readDevice, turnOffDevice, turnOnDevice, VAPID_PUBLIC_KEY } from "./device-client";
import { allowInvite, refuseInvite } from "./device-memory";

function Status({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="text-brand mt-0.5 [&_svg]:size-5">{icon}</span>
      <div className="grid min-w-0 gap-1">
        <p className="font-bold">{title}</p>
        <div className="text-muted-foreground grid gap-2 text-sm text-pretty">{children}</div>
      </div>
    </div>
  );
}

/** Este aparelho: ligado, desligado, ou por que não dá, com o que fazer em cada caso. */
export function DeviceCard({
  slug,
  appHref,
  appName,
}: {
  slug: string;
  /** "Baixe o aplicativo" desta academia. */
  appHref: string;
  /** O nome debaixo do ícone. */
  appName: string;
}) {
  const userId = useOpenedBy();
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [reply, setReply] = useState<ActionState>({ status: "idle" });
  const [busy, setBusy] = useState(false);

  const read = useCallback(
    () => readDevice(slug, userId).then((state) => setDevice(state)),
    [slug, userId],
  );
  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return;
    void read();
    // Quem foi aos ajustes do celular liberar e voltou.
    const back = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [read]);

  const act = async (work: typeof turnOnDevice) => {
    setBusy(true);
    const result = await work(slug, userId);
    if (result.device === "on") allowInvite(slug);
    else if (result.reply.status !== "error") refuseInvite(slug);
    setDevice(result.device);
    setReply(result.reply);
    setBusy(false);
  };

  if (!VAPID_PUBLIC_KEY)
    return (
      <Status icon={<BellOff aria-hidden />} title="Ainda não disponível">
        <p>Os avisos no celular ainda não estão funcionando no BeltFlow.</p>
      </Status>
    );
  return (
    <div className="grid min-w-0 gap-4">
      <FormMessage state={reply} />
      {device === null ? (
        <Status
          icon={<LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />}
          title="Conferindo este aparelho…"
        >
          {null}
        </Status>
      ) : device === "on" ? (
        <>
          <Status icon={<BellRing aria-hidden />} title="Ligado neste aparelho">
            <p>Os avisos chegam das 9h às 20h. Sair da conta desliga.</p>
          </Status>
          <Button
            type="button"
            variant="outline"
            className="bg-card h-11 w-fit rounded-full px-5"
            disabled={busy}
            onClick={() => act(turnOffDevice)}
          >
            <BellOff aria-hidden />
            {busy ? "Desligando…" : "Desligar neste aparelho"}
          </Button>
        </>
      ) : device === "off" ? (
        <>
          <Status icon={<BellOff aria-hidden />} title="Desligado neste aparelho">
            <p>Ao tocar em Ligar, o aparelho pergunta. Escolha Permitir.</p>
          </Status>
          <Button
            type="button"
            className="h-12 w-fit rounded-full px-5"
            disabled={busy}
            onClick={() => act(turnOnDevice)}
          >
            <BellRing aria-hidden />
            {busy ? "Ligando…" : "Ligar os avisos"}
          </Button>
        </>
      ) : device === "denied" ? (
        <Status icon={<BellOff aria-hidden />} title="O aparelho está bloqueando os avisos">
          <p>Eles foram recusados antes. Para liberar:</p>
          <ol className="text-foreground grid list-decimal gap-1.5 pl-5">
            {undoDenied(navigator.userAgent, appName).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Status>
      ) : device === "not_installed" ? (
        <>
          <Status icon={<Smartphone aria-hidden />} title="Primeiro, o aplicativo">
            <p>
              Os avisos chegam pelo aplicativo da academia. Instale, abra pelo ícone e volte aqui
              para ligar.
            </p>
          </Status>
          <Button asChild className="h-12 w-fit rounded-full px-5">
            <Link href={appHref} prefetch={false}>
              Baixe o aplicativo
            </Link>
          </Button>
        </>
      ) : device === "old_iphone" ? (
        <Status icon={<Smartphone aria-hidden />} title="O iPhone precisa de atualização">
          <p>
            Os avisos funcionam do iOS 16.4 em diante. Em Ajustes, toque em Geral e em Atualização
            de Software. Se o aparelho não atualizar mais, os lembretes podem ir por e-mail.
          </p>
        </Status>
      ) : device === "unsupported" ? (
        <Status icon={<BellOff aria-hidden />} title="Este navegador não recebe avisos">
          <p>No Android, instale o aplicativo pelo Chrome. No iPhone, pelo Safari.</p>
        </Status>
      ) : (
        <>
          <Status icon={<BellOff aria-hidden />} title="Não deu para conferir agora">
            <p>Confira a internet e tente de novo.</p>
          </Status>
          <Button
            type="button"
            variant="outline"
            className="bg-card h-11 w-fit rounded-full px-5"
            onClick={() => {
              setDevice(null);
              void read();
            }}
          >
            Tentar de novo
          </Button>
        </>
      )}
      <p className="text-muted-foreground border-border/70 border-t pt-4 text-sm text-pretty">
        Usa outro aparelho? Ligue e desligue nele. Perdeu um celular? Troque a senha em Minha conta:
        ele sai da conta, e os avisos param.
      </p>
    </div>
  );
}
