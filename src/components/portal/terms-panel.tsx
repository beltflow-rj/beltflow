import { FileText } from "lucide-react";

import {
  PORTAL_TERMS,
  PORTAL_TERMS_VERSION,
  type PortalTermsVersion,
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
 * Os termos de uso e a política de privacidade da BeltFlow: à vista antes do aceite (plano, 3.1) e na
 * página "Termos e privacidade" do portal, que também mostra as versões antigas. Provisórios
 * (D-S7-16): o aviso de que podem mudar e a versão em palavras, em letra pequena (a versão técnica
 * vai no aceite, pelo formulário).
 */
export function PortalTermsPanel({
  version = PORTAL_TERMS_VERSION,
}: {
  version?: PortalTermsVersion;
}) {
  const terms = PORTAL_TERMS[version];
  return (
    <div className="border-border/80 bg-muted/40 grid gap-4 rounded-2xl border p-4 text-sm sm:p-5">
      <p className="text-foreground flex items-start gap-2 font-semibold">
        <FileText className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{terms.notice}</span>
      </p>
      <div className="text-muted-foreground grid gap-5">
        <Section section={terms.termsOfUse} id={`${version}-uso`} />
        <Section section={terms.privacyPolicy} id={`${version}-privacidade`} />
      </div>
      <p className="text-muted-foreground text-xs">{terms.label}</p>
    </div>
  );
}
