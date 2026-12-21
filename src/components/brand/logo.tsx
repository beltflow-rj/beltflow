import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

// Proporção do logotipo oficial (brand/logo/beltflow-logo-*.svg, viewBox 3184,3 × 754).
const RATIO = 3184.3 / 754;

type Tone = "auto" | "white";

/**
 * Logotipo oficial "beltflow" (identidade v3, ver brand/BRAND.md).
 * tone "auto": azul tatame no tema claro e azul claro no escuro. tone "white": sobre fundo azul.
 * Nunca redigitar o logotipo em fonte: as letras são desenhadas (brand/scripts/lettering.py).
 */
export function Logo({
  href = "/",
  className,
  height = 26,
  tone = "auto",
}: {
  href?: string;
  className?: string;
  height?: number;
  tone?: Tone;
}) {
  const width = Math.round(height * RATIO);
  const common = { width, height, unoptimized: true, priority: true } as const;
  return (
    <Link
      href={href}
      // min-h-11: a área de toque do link tem 44 px de altura em qualquer tamanho do desenho
      // (Sprint 10c, A7); o logotipo continua com a altura pedida, centralizado.
      className={cn("inline-flex min-h-11 shrink-0 items-center", className)}
      aria-label="BeltFlow, página inicial"
    >
      {tone === "white" ? (
        <Image src="/brand/beltflow-logo-branco.svg" alt="" {...common} />
      ) : (
        <>
          <Image src="/brand/beltflow-logo-azul.svg" alt="" {...common} className="dark:hidden" />
          <Image
            src="/brand/beltflow-logo-azul-claro.svg"
            alt=""
            {...common}
            className="hidden dark:block"
          />
        </>
      )}
    </Link>
  );
}
