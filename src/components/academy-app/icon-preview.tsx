import type { AppLook } from "@/lib/app-look/domain";
import { cn } from "@/lib/utils";

/** O arquivo que cada celular usa, com o corte que ele faz. */
const SHAPES = [
  { key: "round", label: "Android, redondo", file: "maskable-512", shape: "rounded-full" },
  { key: "square", label: "iPhone", file: "apple-180", shape: "rounded-[22.5%]" },
] as const;

const BACKGROUNDS = [
  { key: "light", label: "tela clara", box: "bg-[#e8edf5]", name: "text-[#16181d]" },
  { key: "dark", label: "tela escura", box: "bg-[#14161b]", name: "text-white" },
] as const;

/** Como o aplicativo aparece na tela do celular: os arquivos de verdade, no redondo e no quadrado, no claro e no escuro. */
export function AppIconPreview({ look }: { look: AppLook }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {BACKGROUNDS.map((background) => (
        <li key={background.key} className={cn("rounded-2xl p-4", background.box)}>
          <ul className="flex justify-around gap-3">
            {SHAPES.map(({ key, label, file, shape }) => (
              <li key={key} className="grid min-w-0 justify-items-center gap-1.5">
                {/* Vem do Storage público, já no tamanho certo. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={look.icons[file]}
                  alt={`Ícone no ${label}, em ${background.label}`}
                  width={64}
                  height={64}
                  className={cn("size-16 object-cover", shape)}
                />
                <span className={cn("max-w-24 truncate text-xs font-medium", background.name)}>
                  {look.shortName}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
