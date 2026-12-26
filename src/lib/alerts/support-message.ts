import { sendTeamEmail } from "@/lib/alerts/email";
import { siteUrl } from "@/lib/env";

// Sprint 21a — "alguém escreveu no Fale com a BeltFlow". Sem o texto, o tipo nem quem escreveu: isso se lê na Plataforma.
// Um por academia e por hora: o texto e a chave são os mesmos, e o Resend não manda de novo.
export async function alertSupportMessage(
  academySlug: string,
  { now = new Date(), send = sendTeamEmail }: { now?: Date; send?: typeof sendTeamEmail } = {},
): Promise<void> {
  await send(`support-message/${academySlug}/${now.toISOString().slice(0, 13)}`, {
    subject: `Mensagem nova no BeltFlow: ${academySlug}`,
    lines: [
      `A academia ${academySlug} escreveu no "Fale com a BeltFlow".`,
      "Leia e responda na Plataforma, em Mensagens:",
    ],
    url: siteUrl("/platform/messages"),
  });
}
