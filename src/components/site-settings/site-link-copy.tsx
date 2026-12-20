"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * O endereço completo do site (NEXT_PUBLIC_SITE_URL + /a/<slug>) com "Copiar link", para o dono
 * colar no Instagram e no WhatsApp. O endereço fica à vista mesmo sem copiar.
 */
export function SiteLinkCopy({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium" id="site-link-label">
        Endereço do site
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code
          aria-labelledby="site-link-label"
          className="bg-muted min-w-0 flex-1 basis-56 rounded-xl px-3 py-2.5 font-mono text-sm break-all"
        >
          {url}
        </code>
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 rounded-full px-4"
          onClick={copy}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copiado" : "Copiar link"}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {copied ? "Link copiado. Cole no Instagram, no WhatsApp ou onde quiser." : ""}
      </p>
    </div>
  );
}
