"use client";

import { CircleMinus, CirclePause, CircleSlash, CircleX, FilePlus2, Hourglass } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { useOpenedBy } from "@/components/app/opened-by";
import { FormMessage, focusReply, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { generateInvoicesAction } from "@/features/finance/actions";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";
import { studentPath } from "@/lib/classes/paths";
import {
  type GenerationPreview,
  type GenerationStudent,
  generationTotal,
  type TrialStudent,
} from "@/lib/finance/domain";
import {
  CANCELLED_INVOICE_FIELD,
  GENERATE_FIELDS,
  SHOWN_TOTAL_FIELD,
  shownTotal,
} from "@/lib/finance/form-data";
import { formatBRL } from "@/lib/finance/money";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import { useRefresh } from "../use-request-id";
import { MoreNames, Names, ReviewGroup } from "./review-group";
import {
  cancelledStudentsLine,
  dueDatesText,
  generateConfirmText,
  generationPreviewLines,
  generationStudentsLine,
  NAMES_LISTED,
  regenerateConfirmLines,
  reviewTexts,
  studentSituation,
  trialDaysText,
} from "./view";

type Props = {
  slug: string;
  /** Mês a gerar ("AAAA-MM"). */
  month: string;
  /** "dezembro de 2026". */
  monthLabel: string;
  /** Contagem antes de confirmar; null = não deu para conferir agora (gera mesmo assim). */
  preview: GenerationPreview | null;
  /** Ativos sem plano, por nome; null = não deu para conferir agora (nem os experimentais). */
  withoutPlan: readonly GenerationStudent[] | null;
  /** Experimentais sem plano, de quem entrou há mais tempo ao mais novo. */
  trial?: readonly TrialStudent[];
  /** Quem vê muda o status do aluno (dono) ou só avisa quem muda (financeiro). */
  canChangeStatus?: boolean;
  /** O mês já passou: as mensalidades nascem com a data dele, vencidas. */
  past: boolean;
};

/** Depois do nome de quem parou: "(aluno afastado)". */
const situationNote = ({ status }: GenerationStudent) => {
  const situation = studentSituation(status, false);
  return situation ? `(${situation})` : "";
};

/** Os nomes, separados por vírgula, com o link da ficha e a situação de quem não está treinando. */
function StudentLinks({
  slug,
  students,
}: {
  slug: string;
  students: readonly GenerationStudent[];
}) {
  return students.map((s, i) => {
    const label = studentSituation(s.status, false);
    return (
      <span key={s.id}>
        <Link
          href={`${studentPath(slug, s.id)}#mensalidades`}
          className="text-foreground font-semibold wrap-anywhere underline underline-offset-4"
        >
          {s.name}
        </Link>
        {label ? ` (${label})` : ""}
        {i < students.length - 1 ? ", " : "."}
      </span>
    );
  });
}

/**
 * "Gerar mensalidades de {mês}" (dono e financeiro): mostra quantas serão geradas, quanto somam e quando
 * vencem (previewInvoiceGeneration), pede confirmação e, depois, diz quantas a RPC criou de fato (o
 * número final é o dela: entre a prévia e o clique alguém pode ter gerado). Rodar de novo não
 * duplica (generate_invoices é idempotente). Sem nada a gerar, não há botão: o texto explica.
 *
 * Quem passa em branco aparece com nome e link (Sprint 15): quem saiu ou se afastou e será cobrado, e os
 * ativos e os experimentais sem plano. Estes não entram na conta do mês, então ficam à vista também depois de gerar. Quem o texto
 * mandou cancelar depois de gerar continua com o nome na tela até a mensalidade ser cancelada ou paga.
 *
 * Quem teve a do mês cancelada fica à parte, com os nomes e "Gerar de novo para eles", que confirma
 * sozinho: cancelar de propósito não volta a cobrar na geração de sempre. A confirmação leva as
 * canceladas que estão na tela e a conta que a pergunta mostrou: se algo mudou, a ação recusa, e a lista
 * e a pergunta se atualizam aqui mesmo.
 * Monte com key = mês.
 */
export function GenerateInvoices({
  slug,
  month,
  monthLabel,
  preview,
  withoutPlan,
  trial = [],
  canChangeStatus = false,
  past,
}: Props) {
  const userId = useOpenedBy();
  const [state, formAction, pending] = useActionState<
    ActionState<{ created: number; competence: string }>,
    FormData
  >(
    settledAction(
      (prev, formData) => generateInvoicesAction(slug, userId, prev, formData),
      GENERATE_FIELDS,
      { limitMs: BATCH_LIMIT_MS },
    ),
    initialActionState,
  );
  const [confirming, setConfirming] = useState<"month" | "cancelled" | null>(null);
  // Academia suspensa ou encerrada (09a): o aviso no lugar da ação laranja.
  const readOnly = useAcademyReadOnly();
  const [seen, setSeen] = useState(state);
  const { message: errorMessage, dismiss } = useFormError(state);
  const refresh = useRefresh();
  const questionId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const regenerateRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const succeeded = state.status === "success" && state !== seen;
  // Sucesso novo: a confirmação sai da tela e o resultado (com quantas foram criadas) recebe o foco.
  const lastState = useRef(state);
  useEffect(() => {
    if (lastState.current === state) return;
    lastState.current = state;
    if (state.status === "success") focusReply(resultRef.current);
  }, [state]);
  const nothingToGenerate = preview !== null && preview.toCreate === 0;
  const { left, onLeave, toCancel, cancelled } = preview ?? {
    left: [],
    onLeave: [],
    toCancel: [],
    cancelled: [],
  };
  // O que a pessoa ia confirmar já não existe (alguém gerou em outra tela): a pergunta sai.
  const gone = confirming === "cancelled" ? cancelled.length === 0 : nothingToGenerate;
  const step = succeeded || gone ? null : confirming;
  const label = `Gerar mensalidades de ${monthLabel}`;

  function open(kind: "month" | "cancelled") {
    dismiss();
    flushSync(() => {
      setSeen(state);
      setConfirming(kind);
    });
    confirmRef.current?.focus();
  }

  function back() {
    const trigger = confirming === "cancelled" ? regenerateRef : triggerRef;
    flushSync(() => setConfirming(null));
    trigger.current?.focus();
    // Depois de um erro, a geração pode ter sido gravada: a prévia se atualiza.
    if (errorMessage) refresh();
  }

  // Nada a gerar (mês já gerado): a forma curta, para não empurrar a lista para baixo no celular. A
  // contagem "0 mensalidades serão geradas" não aparece; o resto da prévia e os sem plano, sim.
  const nothing = nothingToGenerate && !succeeded;
  const compact = nothing && cancelled.length === 0;
  const names = preview?.students ?? [];
  const [countLine, ...noteLines] = preview ? generationPreviewLines(preview) : [];
  const texts = reviewTexts(`${month}-01`, { left, onLeave, past, canChangeStatus });

  return (
    <section
      aria-labelledby="generate-title"
      className={cn(
        "bg-card shadow-card ring-foreground/[0.06] grid rounded-(--radius-card) ring-1",
        compact ? "gap-3 px-5 py-4 sm:px-6" : "gap-4 p-5 sm:p-6",
      )}
    >
      <div>
        <h2
          id="generate-title"
          className={cn("font-extrabold tracking-[-0.01em]", compact ? "text-base" : "text-lg")}
        >
          {label}
        </h2>
        {nothing ? <p className="text-sm">Nada a gerar em {monthLabel} agora.</p> : null}
        {preview ? null : (
          <p className="text-muted-foreground mt-1 text-sm">
            Não foi possível conferir agora quantas serão geradas. Ao gerar, o BeltFlow informa o
            número.
          </p>
        )}
        {preview && !nothingToGenerate ? (
          <>
            <p className="text-muted-foreground mt-1 text-sm">{countLine}</p>
            <dl className="my-3 flex flex-wrap gap-x-10 gap-y-2">
              <div>
                <dt className="text-muted-foreground text-sm">Total</dt>
                <dd className="text-lg leading-7 font-extrabold tracking-[-0.01em] tabular-nums">
                  {formatBRL(preview.totalCents)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">
                  {preview.dueDates.length === 1 ? "Vencimento" : "Vencimentos"}
                </dt>
                <dd className="leading-7 font-semibold tabular-nums first-letter:uppercase">
                  {dueDatesText(preview.dueDates)}
                </dd>
              </div>
            </dl>
            <div className="mb-1 text-sm">
              {names.length <= NAMES_LISTED || preview.alreadyGenerated > 0 ? (
                <p className="text-muted-foreground">{generationStudentsLine(preview)}</p>
              ) : null}
              {names.length <= NAMES_LISTED ? (
                <Names slug={slug} students={names} note={situationNote} />
              ) : (
                <MoreNames label="Ver nomes">
                  <Names slug={slug} students={names} note={situationNote} />
                </MoreNames>
              )}
            </div>
          </>
        ) : null}
        {noteLines.length > 0 ? (
          <ul className="text-muted-foreground mt-1 grid gap-0.5 text-sm">
            {noteLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        {past && !succeeded && !compact ? (
          <p className="mt-1 text-sm font-semibold">
            Este mês já passou: as mensalidades geradas agora já nascem vencidas.
          </p>
        ) : null}
        {compact ? null : (
          <p className="text-muted-foreground mt-1 text-sm">
            Uma por aluno com plano no mês. Rodar de novo não duplica.
          </p>
        )}
      </div>

      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {succeeded ? <FormMessage state={state} /> : null}
      </div>

      <ReviewGroup
        slug={slug}
        title="Inativos e cancelados que serão cobrados"
        icon={CircleMinus}
        tone="warning"
        text={texts.left}
        students={left}
      />
      <ReviewGroup
        slug={slug}
        title="Afastados que serão cobrados"
        icon={CirclePause}
        tone="warning"
        text={texts.onLeave}
        students={onLeave}
      />
      <ReviewGroup
        slug={slug}
        title="Falta cancelar a mensalidade"
        icon={CircleX}
        tone="warning"
        text={texts.toCancel}
        students={toCancel}
      />
      {withoutPlan ? (
        <>
          <ReviewGroup
            slug={slug}
            title="Ativos sem plano"
            icon={CircleSlash}
            tone="info"
            text={texts.withoutPlan}
            students={withoutPlan}
          />
          <ReviewGroup
            slug={slug}
            title="Experimentais sem plano"
            icon={Hourglass}
            tone="info"
            text={texts.trial}
            students={trial}
            note={(s) => trialDaysText(s.days)}
            section="top"
          />
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          Não foi possível conferir agora quem está sem plano. Recarregue a página em instantes.
        </p>
      )}

      {cancelled.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          {cancelledStudentsLine(cancelled.length)}{" "}
          <StudentLinks slug={slug} students={cancelled} /> A cancelada não volta sozinha ao gerar o
          mês.
        </p>
      ) : null}

      {step ? null : errorMessage}
      {step ? (
        <form action={formAction} className="grid gap-2">
          <input type="hidden" name="competence" value={month} />
          {preview ? (
            <input
              type="hidden"
              readOnly
              name={SHOWN_TOTAL_FIELD}
              value={shownTotal(generationTotal(preview, step === "cancelled"))}
            />
          ) : null}
          {step === "cancelled"
            ? cancelled
                .flatMap((s) => s.invoiceIds)
                .map((id) => (
                  <input
                    key={id}
                    type="hidden"
                    readOnly
                    name={CANCELLED_INVOICE_FIELD}
                    value={id}
                  />
                ))
            : null}
          {errorMessage}
          <div id={questionId} className="grid gap-2">
            {(step === "cancelled" && preview
              ? regenerateConfirmLines(preview)
              : [generateConfirmText(preview, monthLabel)]
            ).map((line) => (
              <p key={line} className="text-sm">
                {line}
              </p>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              ref={confirmRef}
              pendingLabel="Gerando…"
              className="flex-1 sm:flex-none"
              aria-describedby={questionId}
            >
              <FilePlus2 aria-hidden />
              Confirmar geração
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-4"
              disabled={pending}
              onClick={back}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : nothingToGenerate && cancelled.length === 0 ? null : readOnly ? (
        <ReadOnlyNotice />
      ) : (
        <div className="flex flex-wrap gap-2">
          {nothingToGenerate ? null : (
            // A ação principal da tela (laranja): gerar as mensalidades do mês.
            <Button
              ref={triggerRef}
              type="button"
              variant="action"
              className="h-auto min-h-12 w-full py-2.5 whitespace-normal sm:w-fit"
              onClick={() => open("month")}
            >
              {label}
              <FilePlus2 aria-hidden />
            </Button>
          )}
          {cancelled.length > 0 ? (
            <Button
              ref={regenerateRef}
              type="button"
              variant="outline"
              className="h-auto min-h-12 w-full rounded-full px-5 py-2.5 whitespace-normal sm:w-fit"
              onClick={() => open("cancelled")}
            >
              {cancelled.length === 1 ? "Gerar de novo para ele" : "Gerar de novo para eles"}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
