import { FileText } from "lucide-react";

import {
  PORTAL_PRIVACY_POLICY,
  PORTAL_TERMS_DRAFT_NOTICE,
  PORTAL_TERMS_OF_USE,
  PORTAL_TERMS_VERSION_LABEL,
  type TermsSection,
} from "./terms";

function Section({ section, id }: { section: TermsSection; id: string }) {
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <h3 id={id} className="text-foreground text-base font-extrabold tracking-[-0.01em]">
        {section.title}
      </h3>
      {section.paragraphs.map((p) => (
        <p key={p} className="text-pretty">
          {p}
        </p>
      ))}
    </section>
  );
}

/**
 * Os termos de uso e a política de privacidade da BeltFlow, à vista antes do aceite (plano, 3.1).
 * Provisórios (D-S7-16): o aviso de que podem mudar e a versão em palavras, em letra pequena (a
 * versão técnica vai no aceite, pelo formulário).
 */
export function PortalTermsPanel() {
  return (
    <div className="border-border/80 bg-muted/40 grid gap-4 rounded-2xl border p-4 text-sm sm:p-5">
      <p className="text-foreground flex items-start gap-2 font-semibold">
        <FileText className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{PORTAL_TERMS_DRAFT_NOTICE}</span>
      </p>
      <div className="text-muted-foreground grid gap-5">
        <Section section={PORTAL_TERMS_OF_USE} id="portal-termos-uso" />
        <Section section={PORTAL_PRIVACY_POLICY} id="portal-privacidade" />
      </div>
      <p className="text-muted-foreground text-xs">{PORTAL_TERMS_VERSION_LABEL}</p>
    </div>
  );
}
