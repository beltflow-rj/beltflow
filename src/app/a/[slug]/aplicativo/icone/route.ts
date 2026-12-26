import { BELTFLOW_LOOK } from "@/lib/app-look/domain";
import { getPublicApp } from "@/lib/public/app";

/**
 * O ícone que o iPhone usa na tela de início (apple-touch-icon), num endereço que não muda: as páginas da academia o
 * citam sem perguntar nada ao banco, e só o celular que instala chega aqui. Leva ao arquivo da vez. Sem aparência
 * publicada, ou com o banco fora, é o da BeltFlow.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const app = await getPublicApp((await params).slug).catch(() => null);
  return new Response(null, {
    status: 302,
    headers: {
      Location: (app?.look ?? BELTFLOW_LOOK).icons["apple-180"],
      "Cache-Control": "no-store",
    },
  });
}
