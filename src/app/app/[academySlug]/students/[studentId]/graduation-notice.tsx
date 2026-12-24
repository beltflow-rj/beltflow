import { DoneNotice } from "@/components/app/done-notice";

/** O aviso no alto da seção Graduação, logo depois de aprovar ou de confirmar a faixa (?graduacao=). */
export function GraduationNotice({ text }: { text: string }) {
  return <DoneNotice param="graduacao" text={text} className="mb-5" />;
}
