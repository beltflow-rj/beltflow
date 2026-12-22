"use client";

import { Award } from "lucide-react";
import { useId, useRef, useState } from "react";

import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import { Button } from "@/components/ui/button";
import { type IssuedCertificate, issueCertificateAction } from "@/features/certificates/actions";

import { useCertificatesFlash } from "./certificates-flash";
import { InlineResult, useInlineForm } from "./inline-form";
import { singleIssuedFlash } from "./view";

/**
 * A assinatura é a cópia do dia da graduação (S4-SEC-01): reemitir não troca o nome de quem aprovou.
 * O professor com a marca Aprova graduações também emite, e só dono e administrador editam a ficha
 * (can.manageInstructors): o texto diz quem faz cada passo.
 */
export const ISSUE_NOTICE =
  "O certificado guarda o nome, a faixa, a data e o modelo de hoje. Para corrigir depois, cancele e emita de novo. O nome de quem aprovou vem da graduação. Se estiver errado, o dono ou um administrador corrige a ficha em Professores; depois, quem aprovou anula a graduação e aprova de novo.";

/**
 * "Emitir certificado" de uma graduação certificável (dono, ou professor com a marca Aprova
 * graduações). Dois passos no próprio lugar: o botão abre a confirmação, e cada abertura gera um
 * requestId novo (crypto.randomUUID), em campo escondido: um reenvio não emite outro certificado.
 * Fica montado depois da emissão (`issuable` vira false), para a confirmação continuar na tela.
 */
export function IssueCertificate({
  slug,
  graduationId,
  label,
  issuable,
  studentName,
}: {
  slug: string;
  graduationId: string;
  /** Nome do aluno, para a confirmação da lista ("Certificado nº … de Ana Souza emitido."). */
  studentName?: string;
  /** Sem certificado ativo agora (pode emitir). */
  issuable: boolean;
  /** "Ana Souza, faixa azul em 10/12/2026": nome acessível do botão e da confirmação. */
  label: string;
}) {
  // Na lista de certificados, a linha muda de seção e este componente desmonta: a confirmação vai
  // para a região da página (CertificatesFlash). Na ficha, fica aqui mesmo.
  const flash = useCertificatesFlash();
  const [state, formAction] = useAttemptAction<IssuedCertificate>(async (prev, formData) => {
    const result = await issueCertificateAction(slug, graduationId, prev, formData);
    if (result.status === "success" && flash)
      flash(singleIssuedFlash(result.data?.number ?? null, studentName ?? label));
    return result;
  }, []);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, () => confirmRef.current, triggerRef, resultRef);
  const { message, dismiss } = useFormError(state);
  const descriptionId = useId();
  const [requestId, setRequestId] = useState("");

  if (!issuable && (flash || !form.result)) return null;

  return (
    <div className="grid gap-3">
      {flash ? null : <InlineResult result={form.result} resultRef={resultRef} />}
      {!issuable ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          className="grid gap-3 rounded-2xl border p-4"
          aria-label={`Emitir certificado: ${label}`}
        >
          <input type="hidden" name="requestId" value={requestId} />
          {message}
          <p id={descriptionId} className="text-sm">
            {ISSUE_NOTICE}
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              ref={confirmRef}
              pendingLabel="Emitindo…"
              aria-describedby={descriptionId}
            >
              <Award aria-hidden />
              Confirmar emissão
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                dismiss();
                form.close();
              }}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          className="h-11 w-fit px-4"
          aria-label={`Emitir certificado: ${label}`}
          onClick={() => {
            setRequestId(crypto.randomUUID());
            form.open();
          }}
        >
          <Award aria-hidden />
          Emitir certificado
        </Button>
      )}
    </div>
  );
}
