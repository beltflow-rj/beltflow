import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { PrintSheetButton } from "@/components/academy-app/print-button";
import { QrCode } from "@/components/academy-app/qr-code";
import { Logo } from "@/components/brand/logo";
import { appPagePath } from "@/lib/app-look/domain";
import { siteUrl } from "@/lib/env";
import { getPublicApp } from "@/lib/public/app";

export async function generateMetadata({
  params,
}: PageProps<"/a/[slug]/aplicativo/folha">): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  const app = await getPublicApp(slug);
  return {
    title: {
      absolute: app ? `Folha do aplicativo da ${app.academyName}` : "Página não encontrada",
    },
    robots: { index: false, follow: false },
  };
}

/** A folha A4 do mural do tatame: o ícone, o QR Code e os três passos. Cabe numa página, em qualquer impressora. */
export default async function AcademyAppSheetPage({
  params,
}: PageProps<"/a/[slug]/aplicativo/folha">) {
  const { slug } = await params;
  await connection();
  const app = await getPublicApp(slug);
  if (!app) notFound();
  const url = siteUrl(appPagePath(app.slug));

  return (
    <main
      id="conteudo"
      className="grid flex-1 content-start justify-items-center gap-6 px-4 py-6 print:p-0"
    >
      <style>{"@page { size: A4 portrait; margin: 14mm; }"}</style>
      <div className="grid justify-items-center gap-2 text-center print:hidden">
        <PrintSheetButton />
        <p className="text-muted-foreground text-sm">
          Folha A4, uma página só. Cole perto do tatame.
        </p>
      </div>
      <article className="border-border grid w-full max-w-[42rem] justify-items-center gap-6 rounded-3xl border bg-white px-6 py-10 text-center text-black sm:px-12 print:max-w-none print:border-0 print:p-0">
        {/* Ícone do próprio aplicativo, já no tamanho certo. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={app.look.icons["512"]}
          alt=""
          width={112}
          height={112}
          className="size-28 rounded-[22.5%] [print-color-adjust:exact]"
        />
        <div className="grid gap-2">
          <h1 className="text-4xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance wrap-anywhere sm:text-5xl">
            {app.academyName} no seu celular
          </h1>
          <p className="text-lg text-pretty">Treinos, horários, mensalidades e recados.</p>
        </div>
        <QrCode
          value={url}
          label="QR Code para instalar o aplicativo"
          className="w-full max-w-72 print:max-w-[90mm]"
        />
        <ol className="grid gap-2 text-left text-lg">
          <li>
            <strong>1.</strong> Aponte a câmera do celular para o código.
          </li>
          <li>
            <strong>2.</strong> Toque no link que aparece e siga os passos.
          </li>
          <li>
            <strong>3.</strong> Entre com o e-mail e a senha do convite da academia.
          </li>
        </ol>
        <p className="text-sm break-all">{url}</p>
        <p className="inline-flex items-center gap-2 text-sm">
          Feito com
          <Logo height={18} reload />
        </p>
      </article>
    </main>
  );
}
