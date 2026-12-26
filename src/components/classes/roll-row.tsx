"use client";

import { Archive, CircleAlert, CircleCheck, LoaderCircle, UserMinus } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import {
  ATTENDANCE_STATUS_STYLE,
  AttendanceStatusBadge,
  DropInBadge,
} from "@/components/classes/attendance-status-badge";
import { PlannedAbsenceBadge } from "@/components/days/planned-absence-badge";
import { MinorBadge, NoMarkBadge, RollPill } from "@/components/classes/roll-badges";
import {
  failureMayBeSaved,
  failureTitle,
  isUnsure,
  noticeIsOver,
  noticeOf,
  noticeWaits,
  type RollGroupName,
  type RollRow,
} from "@/components/classes/roll-state";
import {
  RetryButton,
  type RetryStatus,
  STILL_UNREACHABLE,
} from "@/components/classes/roll-summary";
import { StudentStatusBadge } from "@/components/students/status-badge";
import {
  ATTENDANCE_STATUS_SHORT_LABELS,
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
} from "@/lib/classes/domain";
import { formatRegistration } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

/**
 * Botão marcado (design v2): fundo suave e borda na cor do status, texto na cor do status e em
 * negrito (nunca só a cor). Presente em verde, Falta em laranja, Justificada em azul.
 */
const PRESSED: Record<AttendanceStatus, string> = {
  present: "border-success bg-success-soft text-success font-bold",
  absent: "border-action-ink bg-action-soft text-action-ink font-bold",
  excused: "border-info bg-info-soft text-info font-bold",
};

/**
 * Id do botão de uma marcação (Presente, Falta, Justificada) ou de "Remover avulso" na linha do
 * aluno: a chamada leva o foco até ele quando o botão usado sai da tela ("Tentar de novo").
 */
export function rollControlId(studentId: string, control: AttendanceStatus | "remove"): string {
  return `roll-${control}-${studentId}`;
}

/**
 * Base dos botões grandes da chamada: 56 px de altura com o ícone em cima do texto; na linha larga
 * (@2xl, 672 px), ícone e texto lado a lado (48 px), como na referência da chamada. Vale a largura da
 * linha, e não a da tela: no computador, a lista divide a tela com o menu e os dados da aula. Na linha
 * mais estreita (celular abaixo de 360 px, tablet deitado), a letra diminui para "Justificada" caber
 * inteira.
 */
const TAP =
  "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 px-1 py-1.5 text-sm leading-tight font-semibold transition-[background-color,border-color,color,transform] duration-120 ease-brand active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100 @2xl:min-h-12 @2xl:flex-row @2xl:gap-1.5 @2xl:px-2 @max-[20.5rem]:px-0 @max-[20.5rem]:text-xs";

/** Iniciais do primeiro e do último nome, ignorando o que não começa com letra ("(fictício)"). */
function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("pt-BR");
}

function RollAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="bg-brand-soft text-brand flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:size-11"
    >
      {initials(name)}
    </span>
  );
}

function MarkButton({
  id,
  status,
  pressed,
  unsaved,
  unconfirmed,
  disabled,
  describedBy,
  onClick,
}: {
  id: string;
  status: AttendanceStatus;
  pressed: boolean;
  /** A marcação que a pessoa escolheu e não foi salva: borda tracejada (a tela mostra o banco). */
  unsaved: boolean;
  /**
   * Marcada, mas sem confirmação do banco (a linha está em dúvida, ou é a própria escolha que não
   * foi salva): borda tracejada na cor da marcação. Nunca parece salva quando não se sabe.
   */
  unconfirmed: boolean;
  disabled: boolean;
  describedBy: string;
  onClick: () => void;
}) {
  const { icon: Icon, tone } = ATTENDANCE_STATUS_STYLE[status];
  return (
    <button
      id={id}
      type="button"
      aria-pressed={pressed}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        TAP,
        pressed
          ? PRESSED[status]
          : "bg-muted text-muted-foreground hover:text-foreground border-transparent hover:bg-[color-mix(in_oklab,var(--muted),var(--foreground)_6%)]",
        unsaved && !pressed && "border-destructive border-dashed",
        pressed && unconfirmed && "border-dashed",
      )}
    >
      <Icon className={cn("size-5 shrink-0", pressed ? tone : "opacity-80")} aria-hidden />
      <span className="max-w-full break-words">{ATTENDANCE_STATUS_SHORT_LABELS[status]}</span>
    </button>
  );
}

/**
 * Andamento da gravação da linha: "Salvando…" e depois "Salvo" (some sozinho). O espaço é fixo e
 * fica sempre reservado, vazio quando não há nada a mostrar: as linhas não mudam de altura nem de
 * quebra no meio dos toques rápidos. "Conferir": a marcação falhou, e o aviso com o motivo ainda espera a
 * lista parar. A que só esperou demais na fila (`going`) continua em "Salvando…". Nunca "Salvo" com a linha em
 * dúvida: a tela ainda está lendo o que o banco tem.
 */
function SyncIndicator({ row, going }: { row: RollRow; going: boolean }) {
  const waits = row.sync === "failed" && noticeWaits(row);
  const pending =
    row.sync === "pending" || (waits && going) || (row.sync === "saved" && isUnsure(row));
  const failed = waits && !going;
  return (
    <span
      className={cn(
        "ml-auto inline-flex h-6 w-20 shrink-0 items-center justify-end gap-1 text-xs font-semibold",
        pending ? "text-muted-foreground" : failed ? "text-destructive" : "text-success",
      )}
    >
      {pending ? (
        <>
          <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden />
          Salvando…
        </>
      ) : failed ? (
        <>
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          Conferir
        </>
      ) : row.sync === "saved" ? (
        <>
          <CircleCheck className="size-3.5 shrink-0" aria-hidden />
          <span className="text-foreground">Salvo</span>
        </>
      ) : null}
    </span>
  );
}

/** Selos da linha: menor, experimental, avulso e, em "Saíram da lista", a situação atual. */
function RowBadges({ row, awayUntil }: { row: RollRow; awayUntil: string | null }) {
  const leftover = row.group === "others";
  return (
    <>
      {row.minor ? <MinorBadge /> : null}
      {row.experimental && !leftover ? <StudentStatusBadge status="experimental" /> : null}
      {row.group === "dropIns" ? <DropInBadge /> : null}
      {leftover && row.archived ? <RollPill icon={Archive}>Arquivado</RollPill> : null}
      {leftover && !row.archived && row.studentStatus ? (
        <StudentStatusBadge status={row.studentStatus} />
      ) : null}
      {/* Marcado presente, ele voltou. */}
      {awayUntil && row.shown !== "present" ? <PlannedAbsenceBadge awayUntil={awayUntil} /> : null}
    </>
  );
}

/**
 * Uma linha da chamada: o nome em cima dos botões e, na linha larga (@2xl), ao lado deles. Editável: três botões grandes (Presente, Falta, Justificada) com
 * aria-pressed. O avulso só pode estar presente: mostra o selo "Presente" e o botão "Remover
 * avulso". Só leitura: o selo da marcação. A matrícula aparece em toda linha (nomes repetidos são
 * comuns) e entra na descrição dos botões para o leitor de tela. Falha: diz qual marcação não foi
 * salva ("Não salvo: Falta.", o banco recusou) ou não teve confirmação ("Sem confirmação: Falta.",
 * pode ter sido gravada), e "Tentar de novo" manda essa marcação de novo. Enquanto a falha está na
 * linha, ela entra na descrição dos botões, e a marcação que aparece sem confirmação do banco tem
 * a borda tracejada. Se outra pessoa mudou o aluno, a linha mostra o que está no sistema e pergunta
 * (`reason`: failureReason). Quando a marcação sai de novo sem um toque na linha, o aviso continua até a
 * resposta, com o botão ocupado; salva, ele some da vista e só guarda o lugar, até a lista parar. A falha
 * que chega depois do toque também espera: até lá, só a borda tracejada e "Conferir", que não mudam a altura.
 */
export function RollRowItem({
  row,
  awayUntil = null,
  editable,
  disabled,
  showNoMark = true,
  reason = null,
  going = false,
  retry = "idle",
  onMark,
  onRemoveDropIn,
  onRetry,
  onFocusLost,
}: {
  row: RollRow;
  /** Até quando o aluno está fora por ausência combinada (Sprint 19b). Só informa: nada se marca sozinho. */
  awayUntil?: string | null;
  /** O papel pode mexer nesta chamada agora. */
  editable: boolean;
  /** Fechando ou cancelando a aula: os botões ficam parados até terminar. */
  disabled: boolean;
  /** Só leitura: mostrar "Sem marcação" em quem não tem marcação (não na aula cancelada). */
  showNoMark?: boolean;
  /** O motivo da falha (null quando o aviso acima da lista já o diz). */
  reason?: string | null;
  /** A marcação voltou da fila sem sair, e a tela ainda vai mandá-la sozinha (stillGoing). */
  going?: boolean;
  /** Como está o "Tentar de novo" desta linha. */
  retry?: RetryStatus;
  /** Toque num dos botões Presente, Falta e Justificada. */
  onMark: (studentId: string, status: AttendanceStatus) => void;
  /** "Remover avulso". */
  onRemoveDropIn: (studentId: string) => void;
  /** "Tentar de novo" depois de uma falha. */
  onRetry: (studentId: string) => void;
  /**
   * A linha saiu da tela com o foco num botão dela (avulso removido, aluno que mudou de grupo):
   * quem chama leva o foco para o título do grupo, e não para o começo da página.
   */
  onFocusLost?: (group: RollGroupName) => void;
}) {
  const nameId = `roll-name-${row.studentId}`;
  const registrationId = `roll-registration-${row.studentId}`;
  const failureId = `roll-failure-${row.studentId}`;
  const isDropIn = row.group === "dropIns";
  const failure = row.sync === "failed" ? row.failure : null;
  const notice = noticeWaits(row) ? null : noticeOf(row);
  const over = noticeIsOver(row);
  const describedBy = `${nameId} ${registrationId}`;
  const markDescribedBy = notice && !over ? `${describedBy} ${failureId}` : describedBy;
  // O banco pode não ter o que a tela mostra: uma requisição da linha ficou sem resposta.
  const unsure = failureMayBeSaved(row);

  // Ao sair da tela (a limpeza roda antes de o React tirar a linha do DOM), a linha ainda sabe se
  // o foco estava nela. Os valores mais novos ficam numa ref: a limpeza só roda ao desmontar.
  const itemRef = useRef<HTMLLIElement>(null);
  const leaving = useRef({ group: row.group, onFocusLost });
  useLayoutEffect(() => {
    leaving.current = { group: row.group, onFocusLost };
  });
  useLayoutEffect(() => {
    const item = itemRef.current;
    const latest = leaving;
    return () => {
      if (!item?.contains(document.activeElement)) return;
      latest.current.onFocusLost?.(latest.current.group);
    };
  }, []);

  return (
    <li ref={itemRef} className="@container">
      <div className="grid gap-3 px-3 py-3 sm:px-5 sm:py-3.5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] @2xl:items-center @2xl:gap-x-4">
        <div className="flex min-w-0 items-center gap-3">
          <RollAvatar name={row.fullName} />
          <div className="min-w-0 flex-1">
            <p id={nameId} className="text-[0.9375rem] font-bold wrap-anywhere">
              {row.fullName}
            </p>
            <div className="mt-1 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
              <span id={registrationId} className="text-muted-foreground text-xs tabular-nums">
                Matrícula {formatRegistration(row.registrationNumber)}
              </span>
              <RowBadges row={row} awayUntil={awayUntil} />
              {editable ? <SyncIndicator row={row} going={going} /> : null}
            </div>
          </div>
        </div>

        {editable ? (
          isDropIn ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex min-h-14 items-center justify-center">
                {row.shown ? <AttendanceStatusBadge status={row.shown} /> : null}
              </div>
              <button
                id={rollControlId(row.studentId, "remove")}
                type="button"
                aria-describedby={markDescribedBy}
                disabled={disabled}
                onClick={() => onRemoveDropIn(row.studentId)}
                className={cn(
                  TAP,
                  "bg-muted text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                <UserMinus className="text-muted-foreground size-5 shrink-0" aria-hidden />
                <span className="max-w-full break-words">Remover avulso</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {ATTENDANCE_STATUSES.map((status) => (
                <MarkButton
                  key={status}
                  id={rollControlId(row.studentId, status)}
                  status={status}
                  pressed={row.shown === status}
                  unsaved={failure?.status === status}
                  unconfirmed={unsure || failure?.status === status}
                  disabled={disabled}
                  describedBy={markDescribedBy}
                  onClick={() => onMark(row.studentId, status)}
                />
              ))}
            </div>
          )
        ) : row.shown || showNoMark ? (
          <div className="@2xl:justify-self-end">
            {row.shown ? <AttendanceStatusBadge status={row.shown} /> : <NoMarkBadge />}
          </div>
        ) : null}

        {notice ? (
          <div
            data-over={over || undefined}
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-2 @2xl:col-span-2",
              over && "invisible",
            )}
          >
            <p
              id={failureId}
              className="text-destructive flex min-w-0 flex-1 basis-48 items-start gap-1.5 text-sm"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="wrap-anywhere">
                <span className="font-semibold">{failureTitle(notice, row.group)}</span>
                {reason ? ` ${reason}` : null}
                <span role="status">
                  {retry === "unreachable" ? ` ${STILL_UNREACHABLE}` : null}
                </span>
              </span>
            </p>
            {editable ? (
              <RetryButton
                target={row.studentId}
                busy={retry === "reading" || row.sync === "pending"}
                describedBy={`${describedBy} ${failureId}`}
                asks={notice.system === "changed"}
                disabled={disabled}
                onRetry={onRetry}
              >
                Tentar de novo
              </RetryButton>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
