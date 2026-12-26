"use client";

import { useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { removeListedDeviceAction } from "@/features/notices/actions";
import { type ActionState, settleFormAction } from "@/lib/forms";
import { DEVICE_NAMES, type MyDevice } from "@/lib/notices/device";

/** Os aparelhos ligados da pessoa nesta academia: o nome simples, desde quando, e Desligar o que não está na mão. */
export function DeviceList({
  slug,
  devices,
  onRemoved,
}: {
  slug: string;
  devices: readonly MyDevice[];
  onRemoved: () => Promise<void>;
}) {
  const userId = useOpenedBy();
  const [busy, setBusy] = useState<string | null>(null);
  const [reply, setReply] = useState<ActionState>({ status: "idle" });
  if (devices.length === 0 && reply.status === "idle") return null;
  return (
    <div className="grid min-w-0 gap-2">
      <h3 id="my-devices" className="text-base font-bold">
        Seus aparelhos ligados
      </h3>
      <FormMessage state={reply} />
      <ul aria-labelledby="my-devices" className="divide-border/70 grid divide-y">
        {devices.map(({ id, kind, since, current }) => (
          <li key={id} className="flex min-w-0 items-center justify-between gap-4 py-2">
            <div className="grid min-w-0">
              <p className="font-semibold">{DEVICE_NAMES[kind]}</p>
              <p className="text-muted-foreground text-sm">
                {current ? "Este aparelho. " : null}Ligado em {since}
              </p>
            </div>
            {current ? null : (
              <Button
                type="button"
                variant="outline"
                className="bg-card h-11 shrink-0 rounded-full px-4"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(id);
                  setReply(
                    await settleFormAction(() => removeListedDeviceAction(slug, userId, id)),
                  );
                  await onRemoved();
                  setBusy(null);
                }}
              >
                {busy === id ? "Desligando…" : "Desligar"}
                <span className="sr-only">
                  {" "}
                  o {DEVICE_NAMES[kind]} ligado em {since}
                </span>
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
