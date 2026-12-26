"use client";

import { CircleCheck, Download, Link2 } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";

import { CopyButton } from "@/components/copy-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { type InstallDevice, installDevice } from "@/lib/app-look/domain";
import { cn } from "@/lib/utils";

import { isInstalledApp } from "./installed-app";

/** O pedido de instalar do Chrome e parentes; não está nos tipos do navegador. */
type InstallPrompt = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" } | undefined>;
};

// O Chrome avisa que dá para instalar quando quer, às vezes antes de a página acordar: quem escuta é o arquivo, uma vez só.
let waiting: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    waiting = event as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    waiting = null;
    installed = true;
    changed();
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const never = () => () => {};

type Tab = "iphone" | "android" | "computer";
const TABS: { key: Tab; label: string }[] = [
  { key: "iphone", label: "iPhone" },
  { key: "android", label: "Android" },
  { key: "computer", label: "Computador" },
];
const TAB_OF: Record<InstallDevice["device"], Tab> = {
  iphone: "iphone",
  ipad: "iphone",
  android: "android",
  computer: "computer",
};

/** Desenhos próprios dos botões que a pessoa vai procurar: a ideia de cada um, e não a cópia do original. */
const glyph =
  "size-6 shrink-0 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]";
const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden className={glyph}>
    <path d="M12 14V4M8.5 7 12 3.5 15.5 7M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12" />
  </svg>
);
const AddGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden className={glyph}>
    <path d="M5 5h14v14H5zM12 9v6M9 12h6" />
  </svg>
);
const LinesGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden className={glyph}>
    <path d="M5 7h14M5 12h14M5 17h14" />
  </svg>
);
const DotsGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden className={glyph}>
    <path d="M12 5.5v.01M12 12v.01M12 18.5v.01" className="stroke-[3]" />
  </svg>
);

function Steps({ children }: { children: ReactNode[] }) {
  return (
    <ol className="grid gap-3">
      {children.map((child, index) => (
        <li key={index} className="flex items-start gap-3">
          <span
            aria-hidden
            className="bg-brand text-primary-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums"
          >
            {index + 1}
          </span>
          <div className="grid min-w-0 flex-1 gap-2 pt-1">{child}</div>
        </li>
      ))}
    </ol>
  );
}

/** O botão que a pessoa procura na tela dela, com o desenho e o nome. */
function LooksLike({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="bg-muted text-foreground flex w-fit max-w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold">
      {icon}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

function IphoneSteps({ shortName, ipad }: { shortName: string; ipad: boolean }) {
  return (
    <Steps>
      <>
        <p>
          Toque em <strong>Compartilhar</strong>. Não achou? Toque nos três pontinhos ao lado do
          endereço, e ele aparece.
        </p>
        <LooksLike icon={<ShareGlyph />}>Compartilhar</LooksLike>
      </>
      <>
        <p>
          Desça a lista e toque em <strong>Adicionar à Tela de Início</strong>.
        </p>
        <LooksLike icon={<AddGlyph />}>Adicionar à Tela de Início</LooksLike>
      </>
      <p>
        Se aparecer <strong>Abrir como App da Web</strong>, deixe ligado.
      </p>
      <p>
        Toque em <strong>Adicionar</strong>. O ícone <strong>{shortName}</strong> fica na tela do{" "}
        {ipad ? "iPad" : "celular"}.
      </p>
    </Steps>
  );
}

function AndroidSteps({ shortName }: { shortName: string }) {
  return (
    <Steps>
      <>
        <p>No Chrome, toque nos três pontinhos, no canto de cima.</p>
        <LooksLike icon={<DotsGlyph />}>Menu do Chrome</LooksLike>
      </>
      <>
        <p>
          Toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>
          .
        </p>
        <LooksLike icon={<Download aria-hidden className="size-6" />}>
          Instalar aplicativo
        </LooksLike>
      </>
      <p>
        Confirme em <strong>Instalar</strong>. O ícone <strong>{shortName}</strong> fica junto dos
        outros aplicativos.
      </p>
    </Steps>
  );
}

/** O navegador da Samsung tem o menu embaixo e outros nomes. */
function SamsungSteps({ shortName }: { shortName: string }) {
  return (
    <Steps>
      <>
        <p>No navegador da Samsung, toque nos três risquinhos, no canto de baixo.</p>
        <LooksLike icon={<LinesGlyph />}>Menu</LooksLike>
      </>
      <>
        <p>
          Toque em <strong>Adicionar página a</strong> e depois em <strong>Tela inicial</strong>.
        </p>
        <LooksLike icon={<AddGlyph />}>Adicionar página a</LooksLike>
      </>
      <p>
        Confirme em <strong>Adicionar</strong>. O ícone <strong>{shortName}</strong> fica junto dos
        outros aplicativos.
      </p>
    </Steps>
  );
}

/** Antes dos passos, quem abriu num lugar de onde não dá para instalar. */
function WrongPlace({ title, text, url }: { title: string; text: string; url: string }) {
  return (
    <div className="bg-warning-soft/60 grid gap-3 rounded-2xl p-4">
      <p className="font-bold">{title}</p>
      <p className="text-sm text-pretty">{text}</p>
      {/* Escrito também: sem JavaScript o botão não copia, e um toque longo aqui pega o endereço inteiro. */}
      <p className="bg-card rounded-xl px-3 py-2 text-sm break-all select-all">{url}</p>
      <CopyButton
        value={url}
        label="Copiar o link"
        done="Link copiado."
        icon={<Link2 aria-hidden />}
      />
    </div>
  );
}

/**
 * Como instalar, começando pelo aparelho de quem abriu (o servidor já reconhece, então funciona sem JavaScript no
 * primeiro desenho). O botão Instalar aparece quando o navegador deixa. No iPhone não existe botão: são os passos.
 */
export function InstallGuide({
  device: fromServer,
  shortName,
  url,
  openPath,
}: {
  device: InstallDevice;
  shortName: string;
  /** O endereço desta página, para levar a outro navegador. */
  url: string;
  /** Por onde o aplicativo abre. */
  openPath: string;
}) {
  const prompt = useSyncExternalStore(
    subscribe,
    () => waiting,
    () => null,
  );
  const justInstalled = useSyncExternalStore(
    subscribe,
    () => installed,
    () => false,
  );
  const opened = useSyncExternalStore(never, isInstalledApp, () => false);
  // O iPad se apresenta como um Mac: o toque na tela é o que diz que não é.
  const tablet = useSyncExternalStore(
    never,
    () => /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1,
    () => false,
  );
  const { device, inside, otherBrowser, samsung } = tablet
    ? installDevice(navigator.userAgent, { touchMac: true })
    : fromServer;
  const [chosen, setChosen] = useState<Tab | null>(null);
  const tab = chosen ?? TAB_OF[device];
  const browser = device === "android" ? "Chrome" : "Safari";

  if (opened || justInstalled)
    return (
      <div className="grid gap-4">
        <p role="status" className="flex items-start gap-2 text-base font-semibold">
          <CircleCheck className="text-success mt-0.5 size-5 shrink-0" aria-hidden />
          {opened
            ? "Você já está no aplicativo."
            : `Pronto. O ícone ${shortName} já está no seu aparelho.`}
        </p>
        {opened ? (
          // Recarrega de propósito: a página pública é sempre Clara, e o portal segue a versão da pessoa.
          <a
            href={openPath}
            className={cn(buttonVariants({ variant: "action" }), "w-full sm:w-fit")}
          >
            Abrir
          </a>
        ) : null}
      </div>
    );

  return (
    <div className="grid gap-5">
      <div
        role="group"
        aria-label="O seu aparelho"
        className="bg-muted flex gap-1 rounded-full p-1"
      >
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setChosen(key)}
            className={cn(
              "focus-visible:ring-ring/50 min-h-11 flex-auto rounded-full px-1.5 text-sm font-semibold outline-none focus-visible:ring-3",
              tab === key
                ? "bg-card shadow-card ring-foreground/[0.06] ring-1"
                : "text-muted-foreground",
            )}
          >
            {/* No iPad, a aba dele diz iPad. */}
            {key === "iphone" && device === "ipad" ? "iPad" : label}
          </button>
        ))}
      </div>

      {/* Em qualquer aba: dali não dá para instalar, seja qual for o passo que a pessoa esteja lendo. */}
      {inside ? (
        <WrongPlace
          title={`Abra no ${browser} primeiro`}
          text={`Você abriu o link dentro de outro aplicativo, e daqui não dá para instalar. Copie o link e cole no ${browser}.`}
          url={url}
        />
      ) : null}

      {tab === "iphone" ? (
        <>
          {otherBrowser && !inside ? (
            <WrongPlace
              title="No Safari é mais fácil"
              text={`Os passos abaixo são do Safari, o navegador que vem no ${device === "ipad" ? "iPad" : "iPhone"}. Copie o link e cole nele.`}
              url={url}
            />
          ) : null}
          <IphoneSteps shortName={shortName} ipad={device === "ipad"} />
        </>
      ) : prompt && tab === TAB_OF[device] ? (
        <div className="grid gap-2">
          <Button
            type="button"
            variant="action"
            className="w-full"
            onClick={async () => {
              // O pedido vale uma vez só: recusado, os passos voltam, e o Chrome manda outro quando quiser.
              waiting = null;
              await prompt.prompt().catch(() => undefined);
              changed();
            }}
          >
            <Download aria-hidden />
            Instalar
          </Button>
          <p className="text-muted-foreground text-sm">Leva poucos segundos, e ocupa quase nada.</p>
        </div>
      ) : tab === "android" ? (
        samsung ? (
          <SamsungSteps shortName={shortName} />
        ) : (
          <AndroidSteps shortName={shortName} />
        )
      ) : (
        <div className="grid gap-2 text-pretty">
          {/* O QR Code só cabe ao lado na tela larga (a página o esconde abaixo de lg). */}
          <p>
            O aplicativo é melhor no celular
            <span className="max-lg:hidden">: aponte a câmera para o QR Code desta página</span>
            <span className="lg:hidden">: abra este endereço nele</span>.
          </p>
          <p className="bg-muted rounded-xl px-3 py-2 text-sm break-all select-all lg:hidden">
            {url}
          </p>
          <p className="text-muted-foreground text-sm">
            No computador também dá: no Chrome ou no Edge, use o ícone de instalar que aparece no
            fim da barra de endereço. No Safari do Mac, Arquivo e depois Adicionar ao Dock.
          </p>
          <p className="text-muted-foreground text-sm">
            É um iPad? Toque em Compartilhar e em Adicionar à Tela de Início.
          </p>
        </div>
      )}
    </div>
  );
}
