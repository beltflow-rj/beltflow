"use client";

import { ImagePlus, ImageUp, LoaderCircle, Trash2 } from "lucide-react";
import {
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { FormMessage } from "@/components/forms/form-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { removePhotoAction, uploadPhotoAction } from "@/features/students/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import {
  PHOTO_MAX_SIDE,
  PHOTO_UNREADABLE_MESSAGE,
  photoTooLargeMessage,
} from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { ConfirmStep } from "./confirm-step";

const JPEG_QUALITY = 0.85;

/**
 * Reduz a foto no navegador antes do envio: fotos de celular têm de 3 a 8 MB, e o envio aceita
 * menos de 1 MB. Redesenhar no canvas e reencodar como JPEG também descarta os metadados EXIF do
 * arquivo original (localização GPS, modelo do aparelho, data e hora), que não precisam sair do
 * celular. O servidor não confia nisso: decodifica e regrava a foto de novo, sem metadados.
 */
async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas indisponível.");
    // Sem fundo, a transparência de um PNG viraria preto no JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("Falha ao gerar o JPEG.");
    return new File([blob], "foto.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

type Props = {
  slug: string;
  studentId: string;
  hasPhoto: boolean;
  /**
   * Menor sem responsável legal: o banco recusa a foto (minor_photo_requires_guardian). A tela
   * não oferece um envio fadado ao erro; explica o que falta e mantém só a remoção.
   */
  uploadBlocked: boolean;
  /** Limites vindos do servidor (PHOTO_MAX_BYTES e PHOTO_TYPES), que revalida tudo no envio. */
  maxBytes: number;
  accept: string;
};

export function StudentPhotoForm({
  slug,
  studentId,
  hasPhoto,
  uploadBlocked,
  maxBytes,
  accept,
}: Props) {
  const [uploadState, uploadAction, uploading] = useActionState<ActionState, FormData>(
    settledAction(uploadPhotoAction.bind(null, slug, studentId)),
    initialActionState,
  );
  const [removeState, removeAction] = useActionState<ActionState, FormData>(
    settledAction(removePhotoAction.bind(null, slug, studentId)),
    initialActionState,
  );
  const [last, setLast] = useState<"upload" | "remove" | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Na academia suspensa o banco recusa a foto nova: o aviso entra no lugar do botão. Tirar a foto vale.
  const readOnly = useAcademyReadOnly();
  const busy = preparing || uploading;
  // Nome do arquivo escolhido, guardado com o resultado de envio da hora da escolha:
  // quando um envio termina com sucesso, o resultado muda e o nome some sozinho.
  const [chosen, setChosen] = useState<{ name: string; after: ActionState } | null>(null);
  const chosenName =
    chosen && !(uploadState !== chosen.after && uploadState.status === "success")
      ? chosen.name
      : null;

  // O envio é manual (a foto é reduzida antes), então o React não reseta o formulário:
  // depois de um envio bem-sucedido, o arquivo escolhido é limpo aqui.
  useEffect(() => {
    if (uploadState.status === "success" && fileRef.current) fileRef.current.value = "";
  }, [uploadState]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setLast("upload");
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setClientError("Escolha uma foto.");
      return;
    }
    setClientError(null);
    setPreparing(true);
    let photo: File;
    try {
      photo = await shrinkPhoto(file);
    } catch {
      setPreparing(false);
      setClientError(PHOTO_UNREADABLE_MESSAGE);
      return;
    }
    if (photo.size > maxBytes) {
      setPreparing(false);
      setClientError(photoTooLargeMessage(maxBytes));
      return;
    }
    const formData = new FormData();
    formData.set("photo", photo);
    // "preparing" só volta a false quando o envio termina (mesma transição): o botão não pisca.
    startTransition(() => {
      setPreparing(false);
      uploadAction(formData);
    });
  }

  const state = last === "remove" ? removeState : uploadState;
  const errorId = clientError ? "student-photo-error" : undefined;
  const message = last && !clientError && !busy ? <FormMessage state={state} /> : null;

  const removeControl = hasPhoto ? (
    <ConfirmStep
      confirmLabel="Confirmar remoção"
      pendingLabel="Removendo…"
      description="A foto atual será apagada."
      action={removeAction}
      onSubmit={() => {
        // Um erro antigo de envio esconderia o resultado da remoção (ver a FormMessage acima).
        setClientError(null);
        setLast("remove");
      }}
      triggerClassName="h-11 px-4"
      allowWhenReadOnly
    >
      <Trash2 aria-hidden />
      Remover foto
    </ConfirmStep>
  ) : null;

  if (uploadBlocked) {
    return (
      <div className="grid gap-3">
        {message}
        <div className="grid gap-1.5">
          <h3 className="text-sm leading-none font-medium">Foto do aluno</h3>
          <p className="text-muted-foreground text-sm">
            Para guardar a foto de um menor, vincule antes um responsável legal.
          </p>
        </div>
        {removeControl ? (
          <div className="flex flex-wrap items-start gap-2">{removeControl}</div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {message}
      <form id="student-photo-form" onSubmit={handleSubmit} noValidate className="grid gap-1.5">
        <Label htmlFor="student-photo">Foto do aluno</Label>
        {/* O botão nativo de arquivo mostra o idioma do navegador ("Choose File"); aqui o input
            fica acessível mas invisível, e o rótulo estilizado abre o seletor em português. */}
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            id="student-photo"
            name="photo"
            type="file"
            accept={accept}
            disabled={busy}
            aria-invalid={clientError ? true : undefined}
            aria-describedby={["student-photo-hint", errorId].filter(Boolean).join(" ")}
            onChange={(event) => {
              setClientError(null);
              const file = event.currentTarget.files?.[0];
              setChosen(file ? { name: file.name, after: uploadState } : null);
            }}
            className="peer sr-only"
          />
          <label
            htmlFor="student-photo"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 cursor-pointer px-4",
              "peer-focus-visible:border-ring peer-focus-visible:ring-ring/50 peer-focus-visible:ring-3",
              "peer-disabled:pointer-events-none peer-disabled:opacity-50",
            )}
          >
            <ImagePlus aria-hidden />
            Escolher foto
          </label>
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
            {chosenName ?? "Nenhuma foto escolhida"}
          </span>
        </div>
        <p id="student-photo-hint" className="text-muted-foreground text-xs">
          JPG, PNG ou WebP. A foto é reduzida e regravada sem dados de localização.
        </p>
        {/* role="alert": este erro nasce no navegador, sem a FormMessage que o leitor de tela anuncia. */}
        {clientError ? (
          <p id="student-photo-error" role="alert" className="text-destructive text-xs">
            {clientError}
          </p>
        ) : null}
      </form>
      <div className="flex flex-wrap items-start gap-2">
        {readOnly ? (
          <ReadOnlyNotice />
        ) : (
          <Button
            type="submit"
            form="student-photo-form"
            className="h-11 px-4"
            disabled={busy}
            aria-disabled={busy}
          >
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden />
                {uploading ? "Enviando…" : "Preparando foto…"}
              </>
            ) : (
              <>
                <ImageUp aria-hidden />
                Enviar foto
              </>
            )}
          </Button>
        )}
        {removeControl}
      </div>
    </div>
  );
}
