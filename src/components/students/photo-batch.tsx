"use client";

import { ImagePlus, Images, ImageUp, LoaderCircle, RotateCcw, Trash2, UserPen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import { leavingTo } from "@/components/classes/leave-guard";
import { FormMessage } from "@/components/forms/form-parts";
import { ImportNote } from "@/components/import/import-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { translateDbError } from "@/lib/errors";
import { type ActionState, settleFormAction } from "@/lib/forms";
import {
  formatRegistration,
  PHOTO_UNREADABLE_MESSAGE,
  photoTooLargeMessage,
} from "@/lib/students/domain";
import {
  PHOTO_ALREADY_THERE_MESSAGE,
  PHOTO_BATCH_MAX,
  PHOTO_BATCH_SUGGESTIONS,
  PHOTO_SESSION_ENDED_MESSAGE,
  photoMatcher,
  photoRowIssues,
  type PhotoRowIssue,
  type PhotoTarget,
  searchPhotoTargets,
} from "@/lib/students/photo-batch";
import { shrinkPhoto } from "@/lib/students/shrink-photo";
import { cn } from "@/lib/utils";

// Sprint 11a — várias fotos de uma vez. As fotos são reduzidas no navegador assim que chegam (a original
// não fica na memória) e vão uma de cada vez, pela mesma conferência da ficha. Uma falha não derruba o
// lote: a linha diz o motivo, e o botão passa a enviar só as que faltam.

type Row = {
  key: number;
  fileName: string;
  photo: File;
  url: string;
  studentId: string | null;
  /** Como o arquivo achou o aluno; null quando foi a pessoa que escolheu. */
  by: "name" | "registration" | null;
  suggestedIds: string[];
  replace: boolean;
  /** A pessoa abriu "Trocar aluno" e ainda não decidiu: a linha não vai. */
  picking: boolean;
  /** Dá nome ao arquivo gravado: o reenvio reconhece a foto que já chegou. */
  photoId: string;
  status: "waiting" | "sending" | "sent" | "failed";
  message?: string;
  /** Um envio desta foto ficou sem resposta: ela pode ter chegado. */
  unanswered?: boolean;
};

type Props = {
  targets: PhotoTarget[];
  /** uploadBatchPhotoAction com o slug no bind. */
  upload: (
    studentId: string,
    photoId: string,
    replace: boolean,
    formData: FormData,
  ) => Promise<ActionState>;
  studentsHref: string;
  loginHref: string;
  maxBytes: number;
  accept: string;
};

/** Envios seguidos sem resposta que param o lote: sem rede, os outros também não chegariam. */
const STOP_AFTER_UNANSWERED = 2;

/** Respostas que valem para o lote inteiro: insistir foto por foto só repetiria o mesmo erro. */
const STOPS_THE_BATCH = new Set([
  PHOTO_SESSION_ENDED_MESSAGE,
  translateDbError({ message: "academy_suspended" }),
  translateDbError({ message: "forbidden" }),
]);

const LEAVE_QUESTION = "Há fotos que ainda não foram enviadas. Sair desta tela?";

const tens = (n: number) => Math.floor(n / 10) * 10;
const photos = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);

export function PhotoBatch({ targets, upload, studentsHref, loginHref, maxBytes, accept }: Props) {
  const router = useRouter();
  const readOnly = useAcademyReadOnly();
  const inputId = useId();
  const [rows, setRows] = useState<Row[]>([]);
  const [rejected, setRejected] = useState<{ key: number; text: string }[]>([]);
  const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<ActionState | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  // Fotos sem resposta que saíram da linha: podem ter ficado na ficha de quem estava escolhido.
  const [doubts, setDoubts] = useState<{ key: string; fileName: string; student: PhotoTarget }[]>(
    [],
  );
  // Quem ganhou foto depois de a página abrir: pelo lote ou por outra pessoa.
  const [withPhoto, setWithPhoto] = useState<ReadonlySet<string>>(new Set());
  const [crash, setCrash] = useState<{ error: unknown } | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const nextKey = useRef(0);
  const stop = useRef(false);
  const urls = useRef(new Set<string>());
  const listTitle = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const byId = useMemo(
    () => new Map(targets.map((t) => [t.id, withPhoto.has(t.id) ? { ...t, hasPhoto: true } : t])),
    [targets, withPhoto],
  );
  const matchFile = useMemo(() => photoMatcher(targets), [targets]);

  // Sair da página para o envio na foto atual e devolve a memória das miniaturas.
  useEffect(() => {
    const kept = urls.current;
    stop.current = false;
    return () => {
      stop.current = true;
      for (const url of kept) URL.revokeObjectURL(url);
      kept.clear();
    };
  }, []);

  const busy = preparing !== null || sending !== null;
  const open = rows.filter((row) => row.status !== "sent");
  const sentCount = rows.length - open.length;
  useEffect(() => {
    if (open.length === 0 && !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // Os links do app não passam pelo beforeunload. Captura na janela: roda antes do <Link> do Next.
    const guardLinks = (event: MouseEvent) => {
      if (!leavingTo(event) || window.confirm(LEAVE_QUESTION)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", guardLinks, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", guardLinks, true);
    };
  }, [open.length, busy]);

  // O redirect do Next (sessão expirada) só é tratado durante a renderização.
  if (crash) throw crash.error;

  if (readOnly) return <ReadOnlyNotice />;

  const sentIds = new Set(rows.flatMap((r) => (r.status === "sent" ? [r.studentId!] : [])));
  const issues = photoRowIssues(open, byId, sentIds).map((issue, i) =>
    open[i]!.picking ? "choose" : issue,
  );
  const issueOf = new Map(open.map((row, i) => [row.key, issues[i]!]));
  const ready = open.filter((_, i) => issues[i] === null);
  const held = open.length - ready.length;

  const patch = (key: number, change: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  async function addFiles(files: File[]) {
    if (busy || files.length === 0) return;
    setResult(null);
    const room = Math.max(0, PHOTO_BATCH_MAX - open.length);
    const accepted = files.slice(0, room);
    const problems: { key: number; text: string }[] = [];
    const refuse = (text: string) => problems.push({ key: nextKey.current++, text });
    if (files.length > room)
      refuse(
        `São até ${PHOTO_BATCH_MAX} fotos por vez. ${photos(files.length - room)} de fora: envie estas e escolha as outras depois.`,
      );
    const added: Row[] = [];
    for (const [i, file] of accepted.entries()) {
      if (stop.current) return;
      setPreparing({ done: i, total: accepted.length });
      let photo: File;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        refuse(`${file.name}: ${PHOTO_UNREADABLE_MESSAGE}`);
        continue;
      }
      if (photo.size > maxBytes) {
        refuse(`${file.name}: ${photoTooLargeMessage(maxBytes)}`);
        continue;
      }
      // A pessoa saiu da tela enquanto esta foto era reduzida: não deixa uma miniatura sem dono.
      if (stop.current) return;
      const match = matchFile(file.name);
      const url = URL.createObjectURL(photo);
      urls.current.add(url);
      added.push({
        key: nextKey.current++,
        fileName: file.name,
        photo,
        url,
        studentId: match.kind === "matched" ? match.studentId : null,
        by: match.kind === "matched" ? match.by : null,
        suggestedIds:
          match.kind === "suggested" ? match.studentIds.slice(0, PHOTO_BATCH_SUGGESTIONS) : [],
        replace: false,
        picking: false,
        photoId: crypto.randomUUID(),
        status: "waiting",
      });
    }
    setPreparing(null);
    setRejected(problems);
    // O que falta resolver vem primeiro; a ordem não muda mais, para a linha não fugir do dedo.
    const all = [...added, ...open];
    const waits = new Set(
      photoRowIssues(all, byId, sentIds).flatMap((issue, i) => (issue ? [all[i]!.key] : [])),
    );
    added.sort((a, b) => Number(waits.has(b.key)) - Number(waits.has(a.key)));
    setRows((current) => [...added, ...current]);
  }

  /** A foto pode já estar na ficha de quem estava escolhido: o aviso fica até a pessoa conferir. */
  function keepDoubt(row: Row) {
    const student = row.studentId ? byId.get(row.studentId) : undefined;
    if (!row.unanswered || !student) return;
    setDoubts((current) => [...current, { key: row.photoId, fileName: row.fileName, student }]);
  }

  function chooseStudent(row: Row, studentId: string) {
    if (studentId === row.studentId) return patch(row.key, { picking: false });
    keepDoubt(row);
    patch(row.key, {
      studentId,
      by: null,
      replace: false,
      picking: false,
      photoId: crypto.randomUUID(),
      status: "waiting",
      message: undefined,
      unanswered: undefined,
    });
  }

  function removeRow(row: Row) {
    keepDoubt(row);
    // O foco vai para a linha vizinha; sem nenhuma, para o botão de escolher fotos.
    const items = [...(list.current?.children ?? [])] as HTMLElement[];
    const at = rows.findIndex((r) => r.key === row.key);
    const next = items[at + 1] ?? items[at - 1] ?? document.getElementById(inputId);
    next?.focus();
    URL.revokeObjectURL(row.url);
    urls.current.delete(row.url);
    setRows((current) => current.filter((r) => r.key !== row.key));
  }

  async function sendAll() {
    if (busy || ready.length === 0) return;
    const queue = ready;
    let sent = 0;
    let unanswered = 0;
    let stopped = false;
    setResult(null);
    setSessionEnded(false);
    for (const [i, row] of queue.entries()) {
      if (stop.current) return;
      setSending({ done: i, total: queue.length });
      patch(row.key, { status: "sending", message: undefined });
      const formData = new FormData();
      formData.set("photo", row.photo);
      const studentId = row.studentId!;
      let answer: ActionState;
      try {
        answer = await settleFormAction(() =>
          upload(studentId, row.photoId, row.replace, formData),
        );
      } catch (error) {
        setCrash({ error });
        return;
      }
      unanswered = answer.unanswered ? unanswered + 1 : 0;
      if (answer.status === "success") {
        sent += 1;
        patch(row.key, { status: "sent", unanswered: undefined });
        setWithPhoto((current) => new Set(current).add(studentId));
        continue;
      }
      // Outra foto está na ficha: esta, com certeza, não ficou lá.
      const alreadyThere = answer.message === PHOTO_ALREADY_THERE_MESSAGE;
      if (alreadyThere) setWithPhoto((current) => new Set(current).add(studentId));
      patch(row.key, {
        status: "failed",
        message: answer.message,
        unanswered: alreadyThere ? undefined : row.unanswered || answer.unanswered,
      });
      if (answer.message === PHOTO_SESSION_ENDED_MESSAGE) setSessionEnded(true);
      stopped = unanswered === STOP_AFTER_UNANSWERED || STOPS_THE_BATCH.has(answer.message ?? "");
      if (stopped) break;
    }
    setSending(null);
    const missing = queue.length - sent;
    setResult(
      missing === 0
        ? {
            status: "success",
            message: sent === 1 ? "1 foto enviada." : `${sent} fotos enviadas.`,
          }
        : {
            status: "error",
            message: `${sent === 1 ? "1 foto enviada" : `${sent} fotos enviadas`}. ${
              missing === 1 ? "Falta 1" : `Faltam ${missing}`
            }: ${
              stopped
                ? "o envio parou. Veja o motivo na lista e tente de novo."
                : "veja o motivo em cada foto e tente de novo."
            }`,
          },
    );
  }

  return (
    <div className="grid min-w-0 gap-6">
      <SectionCard
        title="Escolher as fotos"
        icon={<ImagePlus />}
        roomy
        contentClassName="grid gap-4"
      >
        <ul className="text-muted-foreground grid max-w-[65ch] list-disc gap-1.5 pl-5 text-sm">
          <li>
            Salve cada foto com o nome completo do aluno ou o número da matrícula:{" "}
            <strong className="text-foreground">Ana Maria Souza.jpg</strong> ou{" "}
            <strong className="text-foreground">0042.jpg</strong>.
          </li>
          <li>Envie só a foto de quem autorizou. A de menor, com a autorização do responsável.</li>
          <li>JPG, PNG ou WebP, até {PHOTO_BATCH_MAX} por vez. A localização da foto é apagada.</li>
        </ul>
        <div>
          <input
            id={inputId}
            type="file"
            multiple
            accept={accept}
            disabled={busy}
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])];
              // Limpa o campo: escolher o mesmo arquivo de novo também conta.
              event.currentTarget.value = "";
              void addFiles(files);
            }}
            className="peer sr-only"
          />
          <label
            htmlFor={inputId}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "bg-card h-12 cursor-pointer rounded-full px-5",
              "peer-focus-visible:border-ring peer-focus-visible:ring-ring/50 peer-focus-visible:ring-3",
              "peer-disabled:pointer-events-none peer-disabled:opacity-50",
            )}
          >
            <ImagePlus aria-hidden />
            {rows.length > 0 ? "Escolher mais fotos" : "Escolher fotos"}
          </label>
        </div>
        {preparing ? (
          <p className="text-sm font-semibold" aria-hidden>
            Preparando {preparing.done + 1} de {preparing.total}…
          </p>
        ) : null}
        {/* Sempre na página, para o leitor de tela já estar ouvindo; de dez em dez, para não falar sem parar. */}
        <p role="status" className="sr-only">
          {preparing
            ? `Preparando as fotos: ${tens(preparing.done)} de ${preparing.total}.`
            : sending
              ? `Enviando as fotos: ${tens(sending.done)} de ${sending.total}.`
              : rows.length > 0
                ? `${photos(ready.length)} para enviar, ${held} esperando você.`
                : ""}
        </p>
        {rejected.length > 0 ? (
          <ul role="alert" className="text-destructive grid gap-1 text-sm">
            {rejected.map((item) => (
              <li key={item.key} className="wrap-anywhere">
                {item.text}
              </li>
            ))}
          </ul>
        ) : null}
      </SectionCard>

      {rows.length > 0 ? (
        <SectionCard
          title={
            <span ref={listTitle} tabIndex={-1} className="outline-none">
              Conferir e enviar
            </span>
          }
          icon={<Images />}
          tone="orange"
          roomy
          description="Olhe a foto e o nome. Se não for a mesma pessoa, troque o aluno."
          contentClassName="grid min-w-0 gap-5"
        >
          <p className="text-sm">
            <strong>{photos(ready.length)}</strong> {ready.length === 1 ? "pronta" : "prontas"}
            {held > 0 ? `, ${held} esperando você` : ""}
            {sentCount > 0 ? `, ${sentCount} ${sentCount === 1 ? "enviada" : "enviadas"}` : ""}.
          </p>
          {result ? <FormMessage state={result} /> : null}
          {sessionEnded ? (
            <a
              href={loginHref}
              target="_blank"
              rel="noreferrer"
              className="text-action-ink inline-flex min-h-11 w-fit items-center font-bold underline underline-offset-4"
            >
              Entrar de novo (abre outra aba)
            </a>
          ) : null}
          {doubts.map((doubt) => (
            <ImportNote key={doubt.key} tone="warning">
              A foto {doubt.fileName} pode ter ficado em {doubt.student.fullName}, porque um envio
              ficou sem resposta.{" "}
              <a
                href={`${studentsHref}/${doubt.student.id}`}
                target="_blank"
                rel="noreferrer"
                className="font-bold underline underline-offset-4"
              >
                Confira a ficha (abre outra aba)
              </a>
              .
            </ImportNote>
          ))}
          <ul ref={list} className="divide-border/70 grid min-w-0 divide-y">
            {rows.map((row) => (
              <PhotoRow
                key={row.key}
                row={row}
                issue={issueOf.get(row.key) ?? null}
                target={row.studentId ? byId.get(row.studentId) : undefined}
                targets={targets}
                byId={byId}
                busy={busy}
                refreshing={refreshing}
                studentsHref={studentsHref}
                onChange={(change) => patch(row.key, change)}
                onChoose={(studentId) => chooseStudent(row, studentId)}
                onRemove={() => removeRow(row)}
                onRefresh={() => startRefresh(() => router.refresh())}
              />
            ))}
          </ul>
          <div className="bg-card/95 sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 px-1 py-3">
            {ready.length > 0 || sending ? (
              <Button
                type="button"
                variant="action"
                disabled={busy}
                aria-disabled={busy}
                onClick={() => void sendAll()}
              >
                {sending ? (
                  <LoaderCircle className="animate-spin" aria-hidden />
                ) : (
                  <ImageUp aria-hidden />
                )}
                {sending
                  ? `Enviando ${sending.done + 1} de ${sending.total}…`
                  : `Enviar ${photos(ready.length)}`}
              </Button>
            ) : null}
            {!busy && open.length === 0 ? (
              <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                <Link href={studentsHref}>Voltar para Alunos</Link>
              </Button>
            ) : null}
            {sending ? (
              <p className="text-muted-foreground text-sm">Não feche esta página até terminar.</p>
            ) : null}
          </div>
        </SectionCard>
      ) : targets.length === 0 ? (
        <ImportNote>Cadastre os alunos antes de enviar as fotos.</ImportNote>
      ) : null}
    </div>
  );
}

function PhotoRow({
  row,
  issue,
  target,
  targets,
  byId,
  busy,
  refreshing,
  studentsHref,
  onChange,
  onChoose,
  onRemove,
  onRefresh,
}: {
  row: Row;
  issue: PhotoRowIssue;
  target: PhotoTarget | undefined;
  targets: PhotoTarget[];
  byId: ReadonlyMap<string, PhotoTarget>;
  busy: boolean;
  refreshing: boolean;
  studentsHref: string;
  onChange: (change: Partial<Row>) => void;
  onChoose: (studentId: string) => void;
  onRemove: () => void;
  onRefresh: () => void;
}) {
  const { picking } = row;
  // Os botões têm o mesmo texto em todas as linhas: o leitor de tela diz de qual foto se trata.
  const aboutId = useId();
  const changeRef = useRef<HTMLButtonElement>(null);
  const chose = useRef(false);
  const sent = row.status === "sent";
  const showPicker = !sent && (picking || !target);

  // Escolhido o aluno, a busca some: o foco vai para "Trocar aluno", na mesma linha.
  useEffect(() => {
    if (!chose.current || showPicker) return;
    chose.current = false;
    changeRef.current?.focus();
  }, [showPicker]);

  function choose(studentId: string) {
    chose.current = true;
    onChoose(studentId);
  }

  return (
    <li
      data-file={row.fileName}
      tabIndex={-1}
      className="focus-visible:ring-ring/50 grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] gap-x-4 rounded-lg py-4 outline-none focus-visible:ring-3 sm:grid-cols-[6rem_minmax(0,1fr)]"
    >
      {/* Miniatura do próprio navegador (blob:): o next/image não se aplica. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={row.url}
        alt={target ? `Foto escolhida para ${target.fullName}` : `Foto do arquivo ${row.fileName}`}
        loading="lazy"
        decoding="async"
        className="bg-muted aspect-square w-full rounded-2xl object-cover"
      />
      <div className="grid min-w-0 content-start gap-2">
        <div id={aboutId} className="min-w-0">
          {target ? (
            <p className="font-bold wrap-anywhere">
              {target.fullName}{" "}
              <span className="text-muted-foreground text-sm font-normal tabular-nums">
                Matrícula {formatRegistration(target.registrationNumber)}
              </span>
            </p>
          ) : (
            <p className="font-bold">De quem é esta foto?</p>
          )}
          <p className="text-muted-foreground text-xs wrap-anywhere">
            {row.fileName}
            {target && row.by === "name" ? ", achado pelo nome" : ""}
            {target && row.by === "registration" ? ", achado pela matrícula" : ""}
          </p>
        </div>

        {sent ? <StatusPill tone="active">Enviada</StatusPill> : null}
        {row.status === "sending" ? <StatusPill tone="info">Enviando</StatusPill> : null}
        {row.status === "failed" && row.message && issue !== "has_photo" ? (
          <p className="text-destructive text-sm wrap-anywhere">{row.message}</p>
        ) : null}

        {issue === "repeated" ? (
          <p className="text-sm font-semibold">
            Há mais de uma foto para este aluno. Tire a que não vale.
          </p>
        ) : null}
        {issue === "guardian" && target ? (
          <div className="grid justify-items-start gap-1 text-sm">
            <p>
              Menor sem responsável legal.{" "}
              <a
                href={`${studentsHref}/${target.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-action-ink font-bold underline underline-offset-4"
              >
                Vincule na ficha (abre outra aba)
              </a>{" "}
              e confira de novo aqui.
            </p>
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              disabled={busy || refreshing}
              aria-describedby={aboutId}
              onClick={onRefresh}
            >
              <RotateCcw className={refreshing ? "animate-spin" : undefined} aria-hidden />
              Conferir de novo
            </Button>
          </div>
        ) : null}
        {!sent && target?.hasPhoto && !target.needsGuardian ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-5 shrink-0"
              aria-describedby={aboutId}
              checked={row.replace}
              disabled={busy}
              onChange={(event) => onChange({ replace: event.currentTarget.checked })}
            />
            Já tem foto. Trocar por esta.
          </label>
        ) : null}

        {showPicker ? (
          <StudentPicker
            fileName={row.fileName}
            targets={targets}
            suggested={row.suggestedIds.flatMap((id) => byId.get(id) ?? [])}
            disabled={busy}
            autoFocus={picking}
            onChoose={choose}
          />
        ) : null}

        {!sent ? (
          <div className="flex flex-wrap gap-2">
            {target ? (
              <Button
                ref={changeRef}
                type="button"
                variant="outline"
                className="bg-card h-11 rounded-full px-4"
                disabled={busy}
                aria-expanded={picking}
                aria-describedby={aboutId}
                onClick={() => onChange({ picking: !picking })}
              >
                <UserPen aria-hidden />
                {picking ? "Manter este aluno" : "Trocar aluno"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              disabled={busy}
              aria-describedby={aboutId}
              onClick={onRemove}
            >
              <Trash2 aria-hidden />
              Tirar da lista
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** A busca do aluno de uma foto. Os alunos já vieram com a página: filtra aqui mesmo, sem servidor. */
function StudentPicker({
  fileName,
  targets,
  suggested,
  disabled,
  autoFocus,
  onChoose,
}: {
  fileName: string;
  targets: PhotoTarget[];
  suggested: PhotoTarget[];
  disabled: boolean;
  autoFocus: boolean;
  onChoose: (studentId: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const typed = query.trim() !== "";
  const options = typed ? searchPhotoTargets(targets, query) : suggested;
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id} className="sr-only">
        Buscar o aluno da foto {fileName}
      </Label>
      <Input
        id={id}
        value={query}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="off"
        placeholder="Nome ou matrícula"
        className="bg-card h-11 sm:max-w-sm"
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {options.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label="Alunos encontrados">
          {options.map((option) => (
            <li key={option.id} className="min-w-0">
              <Button
                type="button"
                variant="outline"
                className="bg-card h-auto min-h-11 max-w-full rounded-2xl px-4 py-2 text-left whitespace-normal"
                disabled={disabled}
                onClick={() => onChoose(option.id)}
              >
                <span className="min-w-0 wrap-anywhere">
                  {option.fullName}, matrícula {formatRegistration(option.registrationNumber)}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : typed ? (
        <p role="status" className="text-muted-foreground text-sm">
          Nenhum aluno encontrado.
        </p>
      ) : null}
    </div>
  );
}
