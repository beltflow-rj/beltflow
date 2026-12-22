"use client";

import {
  CircleAlert,
  Columns3,
  Download,
  FileSpreadsheet,
  FileUp,
  Info,
  ListChecks,
  LoaderCircle,
  Repeat,
  RotateCcw,
} from "lucide-react";
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  startTransition,
  useActionState,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { FormMessage, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { BeltChip } from "@/components/students/belt-chip";
import { SupportOpenButton } from "@/components/support/support-sheet";
import { Button } from "@/components/ui/button";
import type {
  ImportCommitState,
  ImportPreviewData,
  ImportPreviewState,
} from "@/features/students/import-actions";
import {
  chosenFileProblem,
  IMPORT_FILE_ACCEPT,
  IMPORT_FILE_FIELD,
  IMPORT_FILE_NAME_FIELD,
  IMPORT_NOTICE_FIELD,
  IMPORT_NOTICE_REQUIRED,
  IMPORT_ROWS_FIELD,
  IMPORT_TABLE_FIELD,
  mappingFieldName,
} from "@/features/students/import-schemas";
import { initialActionState, settledAction } from "@/lib/forms";
import {
  degreeWarning,
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  IMPORT_RESULT_FILENAME,
  IMPORT_TEMPLATE_MIME,
  type BeltMaxDegrees,
  type ImportCounts,
  type ImportPreviewRow,
  type ImportRow,
  type ImportRowKind,
  importResultCsv,
  importRowDetails,
  importRowKind,
  importRowLabel,
  importRowMessages,
  missingEnrollmentNotice,
} from "@/lib/import/students";
import { DATA_NOTICE_TEXT, formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Sprint 10a — Importar alunos por planilha (plano, seção 3; contrato, seção 3). Três etapas na
// mesma página: (1) baixar o modelo, escolher o arquivo e confirmar a ciência dos dados; (2) ligar as
// colunas quando o nome ou a data de nascimento não forem reconhecidos (ou quando a pessoa quiser
// revisar); (3) a prévia, com a contagem, o resultado de cada linha (faixa, situação e responsável)
// e o botão laranja "Importar N alunos". Nada é gravado antes da confirmação. O arquivo fica só na
// memória da página (o envio não esvazia o campo, UX-A1) e não é guardado no servidor; o banco
// confere tudo de novo. A academia vem do slug da URL, pelo bind das ações no servidor.
//
// Rodada de correções (revisão de UX da 10a): depois de conferir, a etapa 1 vira um resumo de uma
// linha e a tela leva a rolagem e o foco à etapa nova (UX-A1); o resultado aparece sozinho no topo
// (UX-M3, UX-B9); "Linha N" é a linha do Excel (UX-M2); repetido na planilha e já cadastrado são
// coisas diferentes (UX-M1); a linha de exemplo do modelo é ignorada (UX-A2).

type PreviewAction = (prev: ImportPreviewState, formData: FormData) => Promise<ImportPreviewState>;
type CommitAction = (prev: ImportCommitState, formData: FormData) => Promise<ImportCommitState>;

const KIND_TONES: Record<ImportRowKind, StatusTone> = {
  create: "active",
  create_inactive_minor: "paused",
  duplicate_existing: "inactive",
  duplicate_in_file: "inactive",
  error: "danger",
};

/** Quantas linhas a lista mostra de cada vez (a prévia pode ter 1.000). */
const PAGE = 200;

const n = (value: number) => value.toLocaleString("pt-BR");

/**
 * "118 serão criados, 2 menores entram como inativos, 1 já cadastrado, 1 repetido na planilha e 4
 * com erro."
 */
function countsSentence(counts: ImportCounts, done: boolean): string {
  const parts: string[] = [];
  if (counts.create > 0)
    parts.push(
      done
        ? `${n(counts.create)} ${counts.create === 1 ? "criado" : "criados"}`
        : `${n(counts.create)} ${counts.create === 1 ? "será criado" : "serão criados"}`,
    );
  if (counts.createInactiveMinor > 0)
    parts.push(
      counts.createInactiveMinor === 1
        ? `1 menor ${done ? "entrou" : "entra"} como inativo`
        : `${n(counts.createInactiveMinor)} menores ${done ? "entraram" : "entram"} como inativos`,
    );
  if (counts.duplicateExisting > 0)
    parts.push(
      `${n(counts.duplicateExisting)} já ${counts.duplicateExisting === 1 ? "cadastrado" : "cadastrados"}`,
    );
  if (counts.duplicateInFile > 0)
    parts.push(
      `${n(counts.duplicateInFile)} ${counts.duplicateInFile === 1 ? "repetido" : "repetidos"} na planilha`,
    );
  if (counts.error > 0) parts.push(`${n(counts.error)} com erro`);
  if (parts.length === 0) return "Nenhuma linha na planilha.";
  const last = parts.pop()!;
  return `${parts.length > 0 ? `${parts.join(", ")} e ${last}` : last}.`;
}

function importLabel(count: number): string {
  return count === 1 ? "Importar 1 aluno" : `Importar ${n(count)} alunos`;
}

/** "12,4 KB" (o tamanho do arquivo escolhido). */
function fileSize(bytes: number): string {
  if (bytes < 1024) return `${n(bytes)} bytes`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Baixa um CSV gerado na página (o resultado ou a prévia). */
function downloadCsv(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: IMPORT_TEMPLATE_MIME }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Menor de idade hoje (a data vem em AAAA-MM-DD). Só para a prévia mostrar o responsável. */
function isMinor(birth: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!m) return false;
  const today = new Date();
  const adult = new Date(Number(m[1]) + 18, Number(m[2]) - 1, Number(m[3]));
  return today < adult;
}

/** Leva a rolagem ao começo do elemento e põe o foco nele (sem outra rolagem). */
function bringIntoView(element: HTMLElement | null) {
  if (!element) return;
  element.scrollIntoView({ block: "start" });
  element.focus({ preventScroll: true });
}

/** Botão de envio que mostra a espera (os envios desta página vão por transição, sem `action`). */
function PendingButton({
  pending,
  pendingLabel,
  children,
  className,
  variant,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingLabel: string }) {
  return (
    <Button
      {...props}
      type="submit"
      variant={variant}
      disabled={pending}
      aria-disabled={pending}
      className={cn(variant === "action" ? null : "h-11 rounded-full px-5", className)}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/**
 * O passo atual no topo: 1 enviar, 2 ligar colunas, 3 conferir e importar. Texto com número, sem
 * contorno nem cara de botão (UX-B1): só mostra onde a pessoa está.
 */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Enviar a planilha", "Ligar as colunas", "Conferir e importar"];
  return (
    <ol aria-label="Etapas da importação" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {steps.map((label, i) => {
        const step = i + 1;
        const active = step === current;
        return (
          <li
            key={label}
            aria-current={active ? "step" : undefined}
            className={cn(
              "inline-flex items-center gap-2 text-sm",
              active ? "text-foreground font-bold" : "text-muted-foreground font-medium",
            )}
          >
            {i > 0 ? <span aria-hidden className="bg-border h-px w-5" /> : null}
            <span
              aria-hidden
              className={cn(
                "grid size-6 place-items-center rounded-full text-xs font-bold tabular-nums",
                active ? "bg-brand text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {step}
            </span>
            <span>
              <span className="sr-only">{`Etapa ${step} de 3: `}</span>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A importação inteira. "Importar outra planilha" começa de novo do zero (troca a `key`), sem
 * nada da planilha anterior.
 */
export function StudentImport(props: {
  previewAction: PreviewAction;
  commitAction: CommitAction;
  studentsHref: string;
  templateHref: string;
  templateFilename: string;
}) {
  const [round, setRound] = useState(0);
  const readOnly = useAcademyReadOnly();
  if (readOnly) {
    // Academia suspensa (09a): importar grava alunos, e o banco recusa. Nada de formulário.
    return (
      <SectionCard icon={<FileUp />} title="Importar planilha">
        <div className="grid gap-3">
          <ReadOnlyNotice />
          <p className="text-muted-foreground text-sm text-pretty">
            A importação volta a funcionar quando a academia for reativada.
          </p>
          <SupportOpenButton className="w-fit">Falar com a BeltFlow</SupportOpenButton>
        </div>
      </SectionCard>
    );
  }
  return <ImportFlow key={round} {...props} onRestart={() => setRound((r) => r + 1)} />;
}

function ImportFlow({
  previewAction,
  commitAction,
  studentsHref,
  templateHref,
  templateFilename,
  onRestart,
}: {
  previewAction: PreviewAction;
  commitAction: CommitAction;
  studentsHref: string;
  templateHref: string;
  templateFilename: string;
  onRestart: () => void;
}) {
  const id = useId();
  // O arquivo e a ciência ficam no estado da página: um envio com erro não esvazia nada (UX-A1).
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState(false);
  const [localErrors, setLocalErrors] = useState<string[]>([]);
  const [preview, previewDispatch, previewPending] = useActionState<ImportPreviewState, FormData>(
    // Só confere a planilha: sem conexão, a frase não pode falar em "já foi salvo".
    settledAction(previewAction, [], { saves: false }),
    initialActionState,
  );
  // De onde veio o último envio: o arquivo (passo 1) ou a ligação das colunas (passo 2). O erro
  // aparece perto de onde a pessoa tocou.
  const [source, setSource] = useState<"file" | "mapping">("file");
  // A última planilha lida com sucesso fica na tela enquanto a pessoa religa as colunas, mesmo
  // que um envio falhe (ex.: limite de tentativas). Um arquivo novo com erro volta à etapa 1.
  const [seen, setSeen] = useState(preview);
  const [data, setData] = useState<ImportPreviewData | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [remap, setRemap] = useState(false);
  if (seen !== preview) {
    setSeen(preview);
    if (preview.data) {
      setData(preview.data);
      setVersion((v) => v + 1);
    } else if (preview.status === "error" && source === "file") {
      setData(undefined);
    }
    if (preview.status === "success") setRemap(false);
  }

  // A gravação: as linhas da prévia que está na tela (montadas em submitCommit).
  const [commit, commitDispatch, committing] = useActionState<ImportCommitState, FormData>(
    settledAction(commitAction),
    initialActionState,
  );
  // O erro da gravação só vale para a prévia em que a pessoa tocou "Importar".
  const [commitVersion, setCommitVersion] = useState<number | null>(null);
  const commitError = commit.status === "error" && commitVersion === version ? commit : null;

  const mapping = data !== undefined && (data.step === "mapping" || remap);
  const current: 1 | 2 | 3 = !data ? 1 : mapping ? 2 : 3;
  const fileError = useFormError(source === "file" ? preview : initialActionState);
  const mappingError = source === "mapping" && preview.status === "error" ? preview : null;

  // Etapa nova à vista: a rolagem e o foco vão para o começo dela (UX-A1).
  const stepRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef<string>("1-0");
  useEffect(() => {
    const key = `${current}-${version}`;
    if (shownStep.current === key) return;
    shownStep.current = key;
    if (current > 1) bringIntoView(stepRef.current);
  }, [current, version]);

  const localErrorRef = useRef<HTMLDivElement>(null);
  const submitFile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Os dois avisos juntos, antes de ir ao servidor (UX-B3).
    const errors: string[] = [];
    const problem = chosenFileProblem(file);
    if (problem) errors.push(problem);
    if (!notice) errors.push(IMPORT_NOTICE_REQUIRED);
    setLocalErrors(errors);
    if (errors.length > 0) {
      requestAnimationFrame(() => localErrorRef.current?.focus());
      return;
    }
    const formData = new FormData();
    formData.set(IMPORT_FILE_FIELD, file!);
    formData.set(IMPORT_NOTICE_FIELD, "on");
    setSource("file");
    startTransition(() => previewDispatch(formData));
  };
  const submitMapping = (formData: FormData) => {
    setSource("mapping");
    startTransition(() => previewDispatch(formData));
  };
  const submitCommit = () => {
    if (!data) return;
    const formData = new FormData();
    formData.set(IMPORT_ROWS_FIELD, JSON.stringify(data.rows));
    formData.set(IMPORT_NOTICE_FIELD, "on");
    setCommitVersion(version);
    startTransition(() => commitDispatch(formData));
  };
  const changeFile = () => {
    setData(undefined);
    setRemap(false);
    setLocalErrors([]);
  };

  // Gravado: só o resultado, no topo, sem as etapas (UX-M3, UX-B9).
  if (commit.status === "success" && commit.data && commitVersion === version && data) {
    return (
      <Result
        rows={commit.data.rows}
        results={commit.data.preview}
        counts={commit.data.counts}
        lines={data.lines}
        exampleLine={data.exampleLine}
        maxDegrees={data.maxDegrees}
        today={data.today}
        studentsHref={studentsHref}
        onRestart={onRestart}
      />
    );
  }

  return (
    <div className="grid gap-6">
      <Steps current={current} />

      {data ? (
        // A etapa 1 recolhida num resumo de uma linha (UX-A1).
        <div
          data-import-file-summary
          className="bg-card shadow-card ring-foreground/[0.06] flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 ring-1 sm:px-5"
        >
          <p className="flex min-w-0 flex-1 basis-56 items-center gap-2.5 text-sm">
            <FileSpreadsheet className="text-muted-foreground size-5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              Planilha: <span className="font-bold">{data.fileName || "sem nome"}</span>,{" "}
              {data.table.rows.length === 1 ? "1 linha" : `${n(data.table.rows.length)} linhas`}.
            </span>
          </p>
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-full px-4"
            onClick={changeFile}
          >
            <Repeat aria-hidden />
            Trocar a planilha
          </Button>
        </div>
      ) : (
        <SectionCard
          icon={<FileSpreadsheet />}
          title="1. Enviar a planilha"
          description="Salve a planilha em CSV (no Excel ou no Google Planilhas: Arquivo, Salvar como ou Fazer download, CSV)."
        >
          <div className="grid gap-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <ul className="text-muted-foreground grid gap-1.5 text-sm text-pretty">
                <li>Uma linha por aluno, até 1.000 linhas e 1 MB por arquivo.</li>
                <li>Datas em dd/mm/aaaa. Nome completo e data de nascimento são obrigatórios.</li>
                <li>
                  Menor de idade sem mãe, pai ou responsável legal entra como inativo, até ter um.
                </li>
                <li>
                  Aluno que já existe (mesmo nome e data de nascimento) é pulado, nunca sobrescrito.
                </li>
                <li>A linha de exemplo do modelo é ignorada; escreva os alunos embaixo dela.</li>
              </ul>
              <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
                <a href={templateHref} download={templateFilename}>
                  <Download aria-hidden />
                  Baixar o modelo
                </a>
              </Button>
            </div>

            <form onSubmit={submitFile} noValidate className="grid gap-4">
              <div className="grid gap-2">
                <span id={`${id}-file-label`} className="text-sm font-bold">
                  Arquivo da planilha (.csv)
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id={`${id}-file`}
                    type="file"
                    name={IMPORT_FILE_FIELD}
                    accept={IMPORT_FILE_ACCEPT}
                    aria-labelledby={`${id}-file-label ${id}-file-button`}
                    aria-describedby={`${id}-file-chosen ${id}-xlsx`}
                    className="peer sr-only"
                    onChange={(e) => {
                      setFile(e.target.files?.[0] ?? null);
                      setLocalErrors([]);
                    }}
                  />
                  <label
                    id={`${id}-file-button`}
                    htmlFor={`${id}-file`}
                    className="bg-brand-soft text-brand peer-focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-bold peer-focus-visible:ring-3"
                  >
                    <FileUp className="size-4" aria-hidden />
                    {file ? "Trocar o arquivo" : "Escolher a planilha"}
                  </label>
                  <span
                    id={`${id}-file-chosen`}
                    data-import-file-name
                    className={cn(
                      "min-w-0 text-sm break-all",
                      file ? "font-semibold" : "text-muted-foreground",
                    )}
                  >
                    {file ? `${file.name} (${fileSize(file.size)})` : "Nenhum arquivo escolhido."}
                  </span>
                </div>
                <p id={`${id}-xlsx`} className="text-muted-foreground text-xs text-pretty">
                  Sua planilha é do Excel (.xlsx)? No Excel: Arquivo, Salvar como, CSV (separado por
                  ponto e vírgula).
                </p>
              </div>
              <label className="flex min-h-11 items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={notice}
                  onChange={(e) => {
                    setNotice(e.target.checked);
                    setLocalErrors([]);
                  }}
                  className="accent-brand mt-0.5 size-5 shrink-0"
                />
                <span className="text-pretty">
                  {DATA_NOTICE_TEXT} Vale para todos os alunos da planilha.
                </span>
              </label>
              {localErrors.length > 0 ? (
                <div
                  ref={localErrorRef}
                  tabIndex={-1}
                  className="grid gap-2 rounded-lg outline-none"
                >
                  {localErrors.map((message) => (
                    <FormMessage key={message} state={{ status: "error", message }} />
                  ))}
                </div>
              ) : (
                fileError.message
              )}
              <PendingButton
                pending={previewPending && source === "file"}
                pendingLabel="Conferindo…"
                className="w-full sm:w-fit"
              >
                <ListChecks aria-hidden />
                Conferir a planilha
              </PendingButton>
            </form>
          </div>
        </SectionCard>
      )}

      {data ? (
        <div
          ref={stepRef}
          tabIndex={-1}
          role="region"
          aria-label={mapping ? "Etapa 2: ligar as colunas" : "Etapa 3: conferir e importar"}
          className="scroll-mt-6 outline-none"
        >
          {mapping ? (
            <MappingStep
              key={version}
              data={data}
              error={mappingError}
              pending={previewPending && source === "mapping"}
              action={submitMapping}
            />
          ) : (
            <PreviewStep
              key={version}
              data={data}
              commitError={commitError}
              committing={committing}
              onCommit={submitCommit}
              onRemap={() => setRemap(true)}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Etapa 2: qual coluna da planilha vai em cada campo. */
function MappingStep({
  data,
  error,
  pending,
  action,
}: {
  data: ImportPreviewData;
  /** O erro do último envio desta etapa, ou null. */
  error: ImportPreviewState | null;
  pending: boolean;
  action: (formData: FormData) => void;
}) {
  const { message } = useFormError(error ?? initialActionState);
  const example = data.table.rows[0] ?? [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Sem `action` no formulário: os seletores ficam como a pessoa deixou se o envio falhar.
    const formData = new FormData(event.currentTarget);
    formData.set(IMPORT_TABLE_FIELD, JSON.stringify(data.table));
    formData.set(IMPORT_FILE_NAME_FIELD, data.fileName);
    formData.set(IMPORT_NOTICE_FIELD, "on");
    action(formData);
  };
  return (
    <SectionCard
      icon={<Columns3 />}
      title="2. Ligar as colunas"
      description={
        data.missing.length > 0
          ? `Não achamos na planilha ${data.missing.length === 1 ? "a coluna" : "as colunas"} de ${data.missing.map((k) => IMPORT_FIELD_LABELS[k]).join(" e ")}. Escolha qual coluna vai em cada campo.`
          : "Escolha qual coluna da planilha vai em cada campo. Campo sem coluna fica em branco."
      }
    >
      <form onSubmit={submit} noValidate className="grid gap-5" data-import-mapping>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {IMPORT_FIELDS.map((field) => {
            const selected = data.mapping[field.key];
            return (
              <SelectField
                key={field.key}
                name={mappingFieldName(field.key)}
                id={`map-${field.key}`}
                label={field.required ? `${field.label} (obrigatório)` : field.label}
                defaultValue={selected === null ? "" : String(selected)}
                className="min-w-0"
              >
                <option value="">Não usar</option>
                {data.table.headers.map((header, i) => (
                  <option key={i} value={String(i)}>
                    {(header || `Coluna ${i + 1}`).slice(0, 60)}
                    {example[i] ? ` (ex.: ${example[i].slice(0, 30)})` : ""}
                  </option>
                ))}
              </SelectField>
            );
          })}
        </div>
        {message}
        <PendingButton pending={pending} pendingLabel="Conferindo…" className="w-full sm:w-fit">
          <ListChecks aria-hidden />
          Conferir a planilha
        </PendingButton>
      </form>
    </SectionCard>
  );
}

type Filter = "all" | ImportRowKind;

/** Faixa e grau, situação e responsável de uma linha (UX-A3), com o aviso do grau. */
function RowDetails({ row, maxDegrees }: { row: ImportRow; maxDegrees: BeltMaxDegrees }) {
  const details = importRowDetails(row);
  const birth = typeof row.birth_date === "string" ? row.birth_date : "";
  const minor = isMinor(birth);
  const warning = degreeWarning(row, maxDegrees);
  return (
    <span className="grid min-w-0 gap-1 text-xs" data-import-row-details>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {details.belt ? (
          <BeltChip belt={details.belt} degree={details.degree} className="text-xs" />
        ) : (
          <span className="text-muted-foreground">Faixa não informada</span>
        )}
        <span className="text-muted-foreground">{details.statusLabel}</span>
      </span>
      {minor && details.guardian ? (
        <span className="text-pretty">
          <span className="text-muted-foreground">Responsável: </span>
          {details.guardian}
        </span>
      ) : null}
      {minor && details.guardianNotLegal ? (
        <span className="text-muted-foreground text-pretty">
          Só mãe, pai ou responsável legal contam como responsável legal.
        </span>
      ) : null}
      {warning ? (
        <span className="text-foreground flex items-start gap-1.5 font-semibold text-pretty">
          <CircleAlert className="text-warning mt-px size-3.5 shrink-0" aria-hidden />
          {warning}
        </span>
      ) : null}
    </span>
  );
}

/** A lista das linhas com o resultado de cada uma, com filtro e "Mostrar mais". */
function RowList({
  rows,
  results,
  lines,
  maxDegrees,
  today,
  done,
}: {
  rows: readonly ImportRow[];
  results: readonly ImportPreviewRow[];
  lines: readonly number[];
  maxDegrees: BeltMaxDegrees;
  today: string | null;
  done: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const lineOf = (rowNumber: number) => lines[rowNumber - 1] ?? rowNumber + 1;
  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: results.length,
      create: 0,
      create_inactive_minor: 0,
      duplicate_existing: 0,
      duplicate_in_file: 0,
      error: 0,
    };
    for (const r of results) c[importRowKind(r)] += 1;
    return c;
  }, [results]);
  const shown = filter === "all" ? results : results.filter((r) => importRowKind(r) === filter);
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Todas" },
    { value: "error", label: "Com erro" },
    { value: "create", label: done ? "Criados" : "Serão criados" },
    { value: "create_inactive_minor", label: "Menores inativos" },
    { value: "duplicate_existing", label: "Já cadastrados" },
    { value: "duplicate_in_file", label: "Repetidos na planilha" },
  ];
  return (
    <div className="grid gap-3">
      {/* Quebra em mais de uma linha no celular, em vez de rolar de lado escondido (UX-B9). */}
      <div role="group" aria-label="Mostrar as linhas" className="flex flex-wrap gap-2">
        {filters
          .filter((f) => f.value === "all" || counts[f.value] > 0)
          .map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => {
                setFilter(f.value);
                setLimit(PAGE);
              }}
              className={cn(
                "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 outline-none focus-visible:ring-3",
                filter === f.value
                  ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                  : "bg-card ring-border hover:bg-muted",
              )}
            >
              {f.label}
              <span className="tabular-nums">{n(counts[f.value])}</span>
            </button>
          ))}
      </div>
      <p className="text-muted-foreground text-xs">
        Os números são os das linhas da planilha: a linha 1 é o cabeçalho.
      </p>
      <ul className="grid gap-2" data-import-rows>
        {shown.slice(0, limit).map((r) => {
          const row = rows[r.rowNumber - 1] ?? {};
          const name = typeof row.full_name === "string" ? row.full_name : "";
          const birth = typeof row.birth_date === "string" ? row.birth_date : "";
          const kind = importRowKind(r);
          const messages = importRowMessages(row, r, today);
          return (
            <li
              key={r.rowNumber}
              data-import-row={lineOf(r.rowNumber)}
              data-outcome={r.outcome}
              data-kind={kind}
              className="ring-border grid min-w-0 grid-cols-[3.75rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-2xl px-3.5 py-3 ring-1 lg:grid-cols-[4.25rem_minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)]"
            >
              <span className="text-muted-foreground pt-0.5 text-xs font-semibold tabular-nums">
                Linha {n(lineOf(r.rowNumber))}
              </span>
              <span className="grid min-w-0">
                <span className="truncate text-sm font-bold">{name || "Sem nome"}</span>
                <span className="text-muted-foreground text-xs">
                  {/^\d{4}-\d{2}-\d{2}$/.test(birth) ? formatDateBR(birth) : birth || "Sem data"}
                </span>
              </span>
              <span className="col-start-2 min-w-0 lg:col-start-3">
                <RowDetails row={row} maxDegrees={maxDegrees} />
              </span>
              <span className="col-start-2 grid min-w-0 gap-1 lg:col-start-4">
                <StatusPill tone={KIND_TONES[kind]} className="whitespace-normal">
                  {importRowLabel(r, done, lineOf)}
                </StatusPill>
                {messages.length > 0 ? (
                  <ul className="text-destructive grid gap-0.5 text-xs text-pretty">
                    {messages.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {shown.length > limit ? (
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 w-fit rounded-full px-5"
          onClick={() => setLimit((l) => l + PAGE)}
        >
          Mostrar mais {n(Math.min(PAGE, shown.length - limit))}
        </Button>
      ) : null}
    </div>
  );
}

/** "A linha de exemplo do modelo (linha 2) foi ignorada." */
function ExampleNotice({ line }: { line: number | null }) {
  if (line === null) return null;
  return (
    <p
      role="note"
      data-import-example-skipped
      className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
    >
      <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="text-pretty">
        A linha de exemplo do modelo (linha {n(line)}) foi ignorada.
      </span>
    </p>
  );
}

/** "12 linhas estão sem data de matrícula. Os alunos entram com a data de hoje e contam como..." */
function MissingEnrollmentNotice({ data }: { data: ImportPreviewData }) {
  const notice = missingEnrollmentNotice(
    data.rows,
    data.preview,
    data.mapping.enrolled_on !== null,
  );
  if (notice === null) return null;
  return (
    <p
      role="note"
      data-import-missing-enrollment
      className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
    >
      <CircleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="text-pretty">{notice}</span>
    </p>
  );
}

/** Etapa 3: a prévia e a confirmação (exportada para o teste). */
export function PreviewStep({
  data,
  commitError,
  committing,
  onCommit,
  onRemap,
}: {
  data: ImportPreviewData;
  commitError: ImportCommitState | null;
  committing: boolean;
  onCommit: () => void;
  onRemap: () => void;
}) {
  const { message } = useFormError(commitError ?? initialActionState);
  const counts = data.counts;
  const empty = data.rows.length === 0;

  return (
    <SectionCard icon={<ListChecks />} tone="orange" title="3. Conferir e importar">
      <div className="grid gap-5">
        <div className="grid gap-1.5" data-import-summary>
          <p className="text-lg font-extrabold tracking-[-0.01em] text-pretty">
            {empty
              ? "Nenhum aluno na planilha além da linha de exemplo."
              : countsSentence(counts, false)}
          </p>
          <p className="text-muted-foreground text-sm">
            {empty
              ? "Escreva os alunos embaixo do cabeçalho do modelo e envie de novo."
              : "Nada foi gravado ainda. Confira as linhas e confirme."}
          </p>
        </div>

        <ExampleNotice line={data.exampleLine} />
        <MissingEnrollmentNotice data={data} />

        {empty ? null : (
          <RowList
            rows={data.rows}
            results={data.preview}
            lines={data.lines}
            maxDegrees={data.maxDegrees}
            today={data.today}
            done={false}
          />
        )}

        <div className="border-border/80 grid gap-4 border-t pt-5">
          {counts.error > 0 ? (
            <p
              role="note"
              className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
            >
              <CircleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="text-pretty">
                As linhas com erro não entram. Para incluí-las, corrija a planilha e envie de novo;
                quem já entrou será pulado.
              </span>
            </p>
          ) : null}
          {message}
          <div className="flex flex-wrap items-center gap-3">
            {counts.toCreate > 0 ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  onCommit();
                }}
              >
                <PendingButton variant="action" pending={committing} pendingLabel="Importando…">
                  {importLabel(counts.toCreate)}
                </PendingButton>
              </form>
            ) : (
              <p className="text-sm font-semibold text-pretty" data-import-nothing>
                Nenhum aluno novo para importar nesta planilha.
              </p>
            )}
            {empty ? null : (
              <Button
                type="button"
                variant="outline"
                className="bg-card h-11 rounded-full px-5"
                onClick={() =>
                  downloadCsv(
                    importResultCsv(data.rows, data.preview, false, data.lines, data.today),
                    "previa-importacao-alunos.csv",
                  )
                }
              >
                <Download aria-hidden />
                Baixar a prévia
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              onClick={onRemap}
            >
              <Columns3 aria-hidden />
              Ligar as colunas
            </Button>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

/** Gravado: o resultado (exportado para o teste). */
export function Result({
  rows,
  results,
  counts,
  lines,
  exampleLine,
  maxDegrees,
  today,
  studentsHref,
  onRestart,
}: {
  rows: ImportRow[];
  results: ImportPreviewRow[];
  counts: ImportCounts;
  lines: number[];
  exampleLine: number | null;
  maxDegrees: BeltMaxDegrees;
  today: string | null;
  studentsHref: string;
  onRestart: () => void;
}): ReactNode {
  // O resultado vem para o topo da tela e recebe o foco (UX-M3): o título e "Ver os alunos" à vista.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bringIntoView(ref.current);
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-label="Resultado da importação"
      className="grid scroll-mt-6 gap-6 outline-none"
      data-import-result
    >
      <HighlightCard
        eyebrow="Importação concluída"
        title={
          counts.toCreate === 1 ? "1 aluno importado" : `${n(counts.toCreate)} alunos importados`
        }
        description={countsSentence(counts, true)}
        action={<HighlightLink href={studentsHref}>Ver os alunos</HighlightLink>}
        beltinho={{ pose: counts.toCreate > 0 ? "vitoria" : "duvida", decorative: true }}
      />
      <ExampleNotice line={exampleLine} />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 rounded-full px-5"
          onClick={() =>
            downloadCsv(importResultCsv(rows, results, true, lines, today), IMPORT_RESULT_FILENAME)
          }
        >
          <Download aria-hidden />
          Baixar o resultado
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full px-4"
          onClick={onRestart}
        >
          <RotateCcw aria-hidden />
          Importar outra planilha
        </Button>
      </div>
      <SectionCard icon={<ListChecks />} title="Linha por linha">
        <RowList
          rows={rows}
          results={results}
          lines={lines}
          maxDegrees={maxDegrees}
          today={today}
          done
        />
      </SectionCard>
    </div>
  );
}
