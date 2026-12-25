import { TriangleAlert } from "lucide-react";

import { SIGN_OUT_PATH } from "@/components/app/app-shell";
import { SignOutForm } from "@/components/app/sign-out-form";

/**
 * O convite foi feito para outro e-mail, e o banco só aceita com o e-mail dele: avisa antes do
 * aceite e oferece sair e entrar com a conta certa. O login volta para o convite.
 */
export function OtherAccountNotice({ emailHint, next }: { emailHint: string; next: string }) {
  return (
    <div className="bg-warning-soft grid gap-3 rounded-2xl px-4 py-3 text-sm">
      <p className="flex items-start gap-2 text-pretty">
        <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0 wrap-anywhere">
          Este convite é para outro e-mail. Para aceitar, saia e entre (ou crie a conta) com o
          e-mail {emailHint}.
        </span>
      </p>
      <SignOutForm
        action={SIGN_OUT_PATH}
        next={next}
        label="Sair e entrar com outra conta"
        // Em 320 px o texto quebra a linha: numa linha só, o botão alargava a tela, e o cartão cortava os termos.
        className="w-full sm:w-fit [&_button]:h-auto [&_button]:min-h-11 [&_button]:justify-center [&_button]:rounded-full [&_button]:px-5 [&_button]:py-2 [&_button]:whitespace-normal"
      />
    </div>
  );
}
