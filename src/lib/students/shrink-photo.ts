import { PHOTO_MAX_SIDE } from "@/lib/students/domain";

const JPEG_QUALITY = 0.85;

/**
 * Reduz a foto no navegador antes do envio: fotos de celular têm de 3 a 8 MB, e o envio aceita
 * menos de 1 MB. Redesenhar no canvas e reencodar como JPEG também descarta os metadados EXIF do
 * arquivo original (localização GPS, modelo do aparelho, data e hora), que não precisam sair do
 * celular. O servidor não confia nisso: decodifica e regrava a foto de novo, sem metadados.
 * Rejeita quando o arquivo não é uma imagem que o navegador lê.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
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
    // Devolve a memória do canvas já: no lote são até 200 seguidos.
    canvas.width = 0;
    canvas.height = 0;
  }
}
