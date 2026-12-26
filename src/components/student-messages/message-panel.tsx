"use client";

import { Eye, Undo2 } from "lucide-react";
import { useActionState, useState } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { useOpenedBy } from "@/components/app/opened-by";
import { CancelButton, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import {
  sendStudentMessageAction,
  withdrawStudentMessageAction,
} from "@/features/student-messages/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { STUDENT_MESSAGE_MAX, STUDENT_MESSAGE_WARNING } from "@/lib/notices/domain";
import {
  type MessageReader,
  readerText,
  SENT_MESSAGES_SHOWN,
  type SentMessage,
} from "@/lib/student-messages/domain";
import { formatDateTimeBR } from "@/lib/students/domain";

function MessageForm({ slug, studentId }: { slug: string; studentId: string }) {
  const userId = useOpenedBy();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(sendStudentMessageAction.bind(null, slug, studentId, userId), ["body"]),
    initialActionState,
  );
  return (
    <form action={formAction} noValidate className="grid min-w-0 gap-4">
      <FormMessage state={state} />
      <FormFields locked={pending} legend="Recado">
        <TextareaField
          id="student-message"
          name="body"
          label="Recado"
          // Sem maxLength: o navegador cortaria o texto colado sem avisar.
          hint={`Até ${STUDENT_MESSAGE_MAX} letras. ${STUDENT_MESSAGE_WARNING}`}
          required
          rows={3}
          defaultValue={state.status === "error" ? (state.values?.body ?? "") : ""}
          errors={state.fieldErrors?.body}
        />
      </FormFields>
      <SubmitButton pendingLabel="Enviando…" sending={pending} className="justify-self-start">
        Enviar recado
      </SubmitButton>
    </form>
  );
}

function SentItem({
  message,
  timeZone,
  onWithdraw,
}: {
  message: SentMessage;
  timeZone: string;
  onWithdraw: (data: FormData) => void;
}) {
  const [asking, setAsking] = useState(false);
  const readOnly = useAcademyReadOnly() !== null;
  const { id, body, author, createdAt, withdrawnAt, canWithdraw } = message;
  return (
    <li className="bg-muted/60 grid gap-2 rounded-2xl px-4 py-3">
      <p className="text-sm wrap-anywhere whitespace-pre-line">{body}</p>
      <p className="text-muted-foreground text-xs wrap-anywhere">
        {author ? `${author}, ` : null}
        <time dateTime={createdAt}>{formatDateTimeBR(createdAt, timeZone)}</time>
      </p>
      {withdrawnAt ? (
        <p className="text-xs font-semibold">
          Retirado em <time dateTime={withdrawnAt}>{formatDateTimeBR(withdrawnAt, timeZone)}</time>.
          Não aparece no portal.
        </p>
      ) : canWithdraw && !readOnly ? (
        asking ? (
          <form
            action={(data) => {
              setAsking(false);
              data.set("id", id);
              onWithdraw(data);
            }}
            className="grid gap-2"
          >
            <p className="text-sm text-pretty">
              Ele some do portal. Quem já leu, já leu, e isto fica no Histórico.
            </p>
            <div className="flex flex-wrap gap-2">
              <SubmitButton variant="outline" className="bg-card" autoFocus>
                Retirar o recado
              </SubmitButton>
              <CancelButton className="h-11 rounded-full" onClick={() => setAsking(false)}>
                Voltar
              </CancelButton>
            </div>
          </form>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="-ml-3 h-11 w-fit rounded-full px-3"
            onClick={() => setAsking(true)}
          >
            <Undo2 aria-hidden />
            Retirar
            <span className="sr-only"> o recado: {body.slice(0, 40)}</span>
          </Button>
        )
      ) : null}
    </li>
  );
}

/** O recado para o aluno, na ficha: quem vai ler, escrever, e os que já foram. Nada daqui é das observações. */
export function StudentMessagePanel({
  slug,
  studentId,
  studentName,
  readers,
  sent,
  timeZone,
}: {
  slug: string;
  studentId: string;
  studentName: string;
  readers: readonly MessageReader[];
  sent: readonly SentMessage[];
  timeZone: string;
}) {
  const userId = useOpenedBy();
  // Aqui, e não no item: retirado, o botão dele some, e a resposta tem de ficar.
  const [withdrawn, withdraw] = useActionState<ActionState, FormData>(
    settledAction((prev: ActionState, data: FormData) =>
      withdrawStudentMessageAction(slug, studentId, String(data.get("id")), userId, prev),
    ),
    initialActionState,
  );
  return (
    <div className="grid min-w-0 gap-5">
      {readers.length > 0 ? (
        <>
          <div className="bg-info-soft grid gap-1.5 rounded-2xl px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-bold">
              <Eye className="text-info size-4 shrink-0" aria-hidden />
              Quem vai ler
            </p>
            <ul className="grid gap-1">
              {readers.map((reader, index) => (
                <li key={index} className="wrap-anywhere">
                  {readerText(reader)}.{" "}
                  <span className="text-muted-foreground">
                    {reader.hasApp
                      ? "Recebe um aviso no celular."
                      : "Sem avisos no celular: lê quando abrir o portal."}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-pretty">
              Só {readers.length === 1 ? "esta pessoa lê" : "estas pessoas leem"} este recado. Quem
              ganhar acesso ao portal depois não vê os antigos.
            </p>
          </div>
          <MessageForm slug={slug} studentId={studentId} />
        </>
      ) : (
        <p className="text-sm text-pretty">
          Ninguém leria agora: {studentName} ainda não tem quem abra o portal por ele.{" "}
          <a
            href="#portal"
            className="text-action-ink -my-3 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
          >
            Ver o acesso ao portal
          </a>
        </p>
      )}
      <FormMessage state={withdrawn} />
      {sent.length > 0 ? (
        <section aria-labelledby="sent-messages" className="grid min-w-0 gap-3">
          <h3 id="sent-messages" className="text-base font-bold">
            Já enviados
          </h3>
          <ul className="grid min-w-0 gap-3">
            {sent.map((message) => (
              <SentItem
                key={message.id}
                message={message}
                timeZone={timeZone}
                onWithdraw={withdraw}
              />
            ))}
          </ul>
          {sent.length >= SENT_MESSAGES_SHOWN ? (
            <p className="text-muted-foreground text-xs">
              Mostrando os {SENT_MESSAGES_SHOWN} recados mais recentes.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
