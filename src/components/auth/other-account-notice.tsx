import { TriangleAlert } from "lucide-react";

import { SIGN_OUT_PATH } from "@/components/app/app-shell";
import { SignOutForm } from "@/components/app/sign-out-form";

export const OTHER_ACCOUNT = "Sair e entrar com outra conta";
/** Quando o banco diz que a conta é outra (wrong_account), o botão diz com qual entrar. */
export const INVITED_ACCOUNT = "Sair e entrar com o e-mail do convite";

/**
 * O convite foi feito para outro e-mail, e o banco só aceita com o e-mail dele: avisa antes do
 * aceite e oferece sair e entrar com a conta certa. O login volta para o convite.
 */
export function OtherAccountNotice({
  emailHint,
  next,
  label = OTHER_ACCOUNT,
}: {
  emailHint: string;
  next: string;
  label?: string;
}) {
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
        label={label}
        // Em 320 px o texto quebra a linha: numa linha só, o botão alargava a tela, e o cartão cortava os termos.
        className="w-full sm:w-fit [&_button]:h-auto [&_button]:min-h-11 [&_button]:justify-center [&_button]:rounded-full [&_button]:px-5 [&_button]:py-2 [&_button]:whitespace-normal"
      />
    </div>
  );
}

/**
 * A saída de quem abriu o link na conta de outra pessoa (o celular é dividido, ou o e-mail é outro e parecido, e a
 * máscara não mostra a diferença). Só texto: quase sempre a conta está certa. O login volta para o convite.
 */
export function OtherAccountExit({ email, next }: { email?: string; next: string }) {
  return (
    <div className="text-muted-foreground -my-2 grid min-w-0 text-sm">
      {email ? <p className="wrap-anywhere">Você está conectado como {email}.</p> : null}
      <SignOutForm
        action={SIGN_OUT_PATH}
        next={next}
        label={OTHER_ACCOUNT}
        className="[&_button]:text-action-ink [&_button]:h-auto [&_button]:min-h-11 [&_button]:w-fit [&_button]:gap-2 [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-0 [&_button]:text-left [&_button]:font-bold [&_button]:whitespace-normal [&_button]:hover:underline [&_svg]:size-4"
      />
    </div>
  );
}
