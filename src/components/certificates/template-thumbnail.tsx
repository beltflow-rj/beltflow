import type { TemplateKey } from "@/lib/certificates/types";

/**
 * Miniatura esquemática de cada modelo (A4 deitado), na cor escolhida. Só desenho: o nome do
 * modelo vem no rótulo do cartão. As proporções seguem docs/design/certificado/layouts.js.
 */
export function TemplateThumbnail({ template, color }: { template: TemplateKey; color: string }) {
  const line = "fill-muted-foreground/40";
  return (
    <svg
      data-theme="light"
      viewBox="0 0 297 210"
      className="bg-background w-full rounded border"
      aria-hidden
    >
      {template === "classic" ? (
        <>
          <rect x="10" y="10" width="277" height="190" fill="none" stroke={color} strokeWidth="3" />
          <rect x="16" y="16" width="265" height="178" fill="none" stroke={color} strokeWidth="1" />
          <rect x="78" y="48" width="141" height="12" rx="2" fill={color} />
          <rect x="58" y="78" width="181" height="16" rx="2" className="fill-foreground/80" />
          <rect x="68" y="108" width="161" height="6" rx="2" className={line} />
          <rect x="88" y="120" width="121" height="6" rx="2" className={line} />
          <rect x="118" y="168" width="61" height="2" className="fill-foreground/60" />
        </>
      ) : template === "modern" ? (
        <>
          <rect x="10" y="10" width="14" height="190" fill={color} />
          <rect x="40" y="32" width="120" height="12" rx="2" fill={color} />
          <rect x="40" y="52" width="24" height="3" fill={color} />
          <rect x="40" y="68" width="190" height="18" rx="2" className="fill-foreground/80" />
          <rect x="40" y="100" width="170" height="6" rx="2" className={line} />
          <rect x="40" y="112" width="140" height="6" rx="2" className={line} />
          <rect x="40" y="168" width="61" height="2" className="fill-foreground/60" />
          <rect x="130" y="168" width="61" height="2" className="fill-foreground/60" />
        </>
      ) : (
        <>
          <rect x="98.5" y="40" width="100" height="9" rx="2" fill={color} />
          <rect x="48.5" y="70" width="200" height="16" rx="2" className="fill-foreground/80" />
          <rect x="73.5" y="104" width="150" height="5" rx="2" className={line} />
          <rect x="88.5" y="114" width="120" height="5" rx="2" className={line} />
          <rect x="118" y="170" width="61" height="1.5" className="fill-foreground/60" />
        </>
      )}
    </svg>
  );
}
