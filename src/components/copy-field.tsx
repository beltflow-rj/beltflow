"use client";

import { Check, Copy } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TEAM_INVITATION_DAYS } from "@/lib/invitations";

/** O link do convite da equipe ou do dono, com o botão de copiar. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          readOnly
          className="h-11 font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="outline" className="h-11" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span>{copied ? "Copiado" : "Copiar"}</span>
        </Button>
      </div>
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {copied
          ? "Link copiado para a área de transferência."
          : `O link vale por ${TEAM_INVITATION_DAYS} dias e só pode ser usado uma vez.`}
      </p>
    </div>
  );
}
