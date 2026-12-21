"use client";

import {
  CircleAlert,
  Columns3,
  Download,
  FileSpreadsheet,
  FileUp,
  ListChecks,
  RotateCcw,
} from "lucide-react";
import { type ReactNode, useActionState, useEffect, useId, useMemo, useRef, useState } from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import type {
  ImportCommitState,
  ImportPreviewData,
  ImportPreviewState,
} from "@/features/students/import-actions";
import {
  IMPORT_FILE_ACCEPT,
  IMPORT_FILE_FIELD,
  IMPORT_FILE_NAME_FIELD,
  IMPORT_NOTICE_FIELD,
  IMPORT_ROWS_FIELD,
  IMPORT_TABLE_FIELD,
  mappingFieldName,
} from "@/features/students/import-schemas";
import { initialActionState, settledAction } from "@/lib/forms";
import {
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  IMPORT_OUTCOME_DONE_LABELS,
  IMPORT_OUTCOME_LABELS,
  IMPORT_RESULT_FILENAME,
  IMPORT_TEMPLATE_MIME,
  type ImportCounts,
  type ImportOutcome,
  type ImportPreviewRow,
  type ImportRow,
  importResultCsv,
} from "@/lib/import/students";
import { DATA_NOTICE_TEXT, formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Sprint 10a — Importar alunos por planilha (plano, seção 3; contrato, seção 3). Três etapas na
// mesma página: (1) baixar o modelo, enviar o arquivo e confirmar a ciência dos dados; (2) ligar as
// colunas quando o nome ou a data de nascimento não forem reconhecidos (ou quando a pessoa quiser
// revisar); (3) a prévia, com a contagem, o resultado de cada linha e o botão laranja "Importar N
// alunos". Nada é gravado antes da confirmação. A planilha lida e as linhas normalizadas ficam só na
// memória da página e voltam ao servidor no envio (o arquivo não é guardado), e o banco confere
// tudo de novo. A academia vem do slug da URL, pelo bind das ações no servidor.

type PreviewAction = (prev: ImportPreviewState, formData: FormData) => Promise<ImportPreviewState>;
type CommitAction = (prev: ImportCommitState, formData: FormData) => Promise<ImportCommitState>;

const OUTCOME_TONES: Record<ImportOutcome, StatusTone> = {
  create: "active",
  create_inactive_minor: "paused",
  duplicate: "inactive",
  error: "danger",
};

/** Quantas linhas a lista mostra de cada vez (a prévia pode ter 1.000). */
const PAGE = 200;

const n = (value: number) => value.toLocaleString("pt-BR");

/** "118 serão criados, 2 menores entram como inativos, 3 já existem e 4 com erro." */
export function countsSentence(counts: ImportCounts, done: boolean): string {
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
  if (counts.duplicate > 0)
    parts.push(
      done
        ? `${n(counts.duplicate)} já ${counts.duplicate === 1 ? "existia (pulado)" : "existiam (pulados)"}`
        : `${n(counts.duplicate)} já ${counts.duplicate === 1 ? "existe" : "existem"}`,
    );
  if (counts.error > 0) parts.push(`${n(counts.error)} com erro`);
  if (parts.length === 0) return "Nenhuma linha na planilha.";
  const last = parts.pop()!;
  return `${parts.length > 0 ? `${parts.join(", ")} e ${last}` : last}.`;
}

function importLabel(count: number): string {
  return count === 1 ? "Importar 1 aluno" : `Importar ${n(count)} alunos`;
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

/** O passo atual no topo: 1 enviar, 2 ligar colunas, 3 conferir e importar. */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Enviar a planilha", "Ligar as colunas", "Conferir e importar"];
  return (
    <ol aria-label="Etapas da importação" className="flex flex-wrap gap-2">
      {steps.map((label, i) => {
        const step = i + 1;
        const active = step === current;
        const past = step < current;
        return (
          <li
            key={label}
            aria-current={active ? "step" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm ring-1",
              active
                ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                : past
                  ? "bg-card ring-border text-foreground font-semibold"
                  : "bg-card ring-border text-muted-foreground font-medium",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-6 place-items-center rounded-full text-xs font-bold tabular-nums",
                active ? "bg-brand text-white" : "bg-muted text-foreground",
              )}
            >
              {step}
            </span>
            {label}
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
  const [notice, setNotice] = useState(false);
  const [preview, previewFormAction] = useActionState<ImportPreviewState, FormData>(
    settledAction(previewAction),
    initialActionState,
  );
  // De onde veio o último envio: o arquivo (passo 1) ou a ligação das colunas (passo 2). O erro
  // aparece perto de onde a pessoa tocou.
  const [source, setSource] = useState<"file" | "mapping">("file");
  // A última planilha lida com sucesso fica na tela enquanto a pessoa religa as colunas, mesmo
  // que um envio falhe (ex.: limite de tentativas). Um arquivo novo com erro limpa tudo.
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
  const mapping = data !== undefined && (data.step === "mapping" || remap);
  const current: 1 | 2 | 3 = !data ? 1 : mapping ? 2 : 3;
  const fileError = useFormError(source === "file" ? preview : initialActionState);
  const mappingError = source === "mapping" && preview.status === "error" ? preview : null;
  const submitFile = (formData: FormData) => {
    setSource("file");
    previewFormAction(formData);
  };
  const submitMapping = (formData: FormData) => {
    setSource("mapping");
    previewFormAction(formData);
  };

  return (
    <div className="grid gap-6">
      <Steps current={current} />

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
              <li>Menor de idade sem responsável entra como inativo, até ter um responsável.</li>
              <li>
                Aluno que já existe (mesmo nome e data de nascimento) é pulado, nunca sobrescrito.
              </li>
            </ul>
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
              <a href={templateHref} download={templateFilename}>
                <Download aria-hidden />
                Baixar o modelo
              </a>
            </Button>
          </div>

          <form action={submitFile} noValidate className="grid gap-4">
            <div className="grid gap-1.5">
              <label htmlFor={`${id}-file`} className="text-sm font-bold">
                Arquivo da planilha (.csv)
              </label>
              <input
                id={`${id}-file`}
                type="file"
                name={IMPORT_FILE_FIELD}
                accept={IMPORT_FILE_ACCEPT}
                className="border-input bg-card file:bg-brand-soft file:text-brand min-h-11 w-full min-w-0 rounded-2xl border px-3 py-2 text-sm file:mr-3 file:min-h-8 file:rounded-full file:border-0 file:px-4 file:text-sm file:font-bold"
              />
            </div>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                name={IMPORT_NOTICE_FIELD}
                checked={notice}
                onChange={(e) => setNotice(e.target.checked)}
                className="accent-brand mt-0.5 size-5 shrink-0"
              />
              <span className="text-pretty">
                {DATA_NOTICE_TEXT} Vale para todos os alunos da planilha.
              </span>
            </label>
            {fileError.message}
            <SubmitButton pendingLabel="Conferindo…" className="w-full sm:w-fit">
              <ListChecks aria-hidden />
              Conferir a planilha
            </SubmitButton>
          </form>
        </div>
      </SectionCard>

      {data && mapping ? (
        <MappingStep
          key={version}
          data={data}
          error={mappingError}
          notice={notice}
          action={submitMapping}
        />
      ) : null}

      {data && !mapping ? (
        <PreviewStep
          key={version}
          data={data}
          notice={notice}
          commitAction={commitAction}
          studentsHref={studentsHref}
          onRemap={() => setRemap(true)}
          onRestart={onRestart}
        />
      ) : null}
    </div>
  );
}

/** Etapa 2: qual coluna da planilha vai em cada campo. */
function MappingStep({
  data,
  error,
  notice,
  action,
}: {
  data: ImportPreviewData;
  /** O erro do último envio desta etapa, ou null. */
  error: ImportPreviewState | null;
  notice: boolean;
  action: (formData: FormData) => void;
}) {
  const { message } = useFormError(error ?? initialActionState);
  const example = data.table.rows[0] ?? [];
  const submit = (formData: FormData) => {
    formData.set(IMPORT_TABLE_FIELD, JSON.stringify(data.table));
    formData.set(IMPORT_FILE_NAME_FIELD, data.fileName);
    if (notice) formData.set(IMPORT_NOTICE_FIELD, "on");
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
      <form action={submit} noValidate className="grid gap-5" data-import-mapping>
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
        <SubmitButton pendingLabel="Conferindo…" className="w-full sm:w-fit">
          <ListChecks aria-hidden />
          Conferir a planilha
        </SubmitButton>
      </form>
    </SectionCard>
  );
}

type Filter = "all" | ImportOutcome;

/** A lista das linhas com o resultado de cada uma, com filtro e "Mostrar mais". */
function RowList({
  rows,
  results,
  done,
}: {
  rows: readonly ImportRow[];
  results: readonly ImportPreviewRow[];
  done: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const labels = done ? IMPORT_OUTCOME_DONE_LABELS : IMPORT_OUTCOME_LABELS;
  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: results.length,
      create: 0,
      create_inactive_minor: 0,
      duplicate: 0,
      error: 0,
    };
    for (const r of results) c[r.outcome] += 1;
    return c;
  }, [results]);
  const shown = filter === "all" ? results : results.filter((r) => r.outcome === filter);
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Todas" },
    { value: "error", label: "Com erro" },
    { value: "create", label: done ? "Criados" : "Serão criados" },
    { value: "create_inactive_minor", label: "Menores inativos" },
    { value: "duplicate", label: "Já existem" },
  ];
  return (
    <div className="grid gap-3">
      <div
        role="group"
        aria-label="Mostrar as linhas"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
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
      <ul className="grid gap-2" data-import-rows>
        {shown.slice(0, limit).map((r) => {
          const row = rows[r.rowNumber - 1] ?? {};
          const name = typeof row.full_name === "string" ? row.full_name : "";
          const birth = typeof row.birth_date === "string" ? row.birth_date : "";
          return (
            <li
              key={r.rowNumber}
              data-import-row={r.rowNumber}
              data-outcome={r.outcome}
              className="ring-border grid min-w-0 grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 rounded-2xl px-3.5 py-3 ring-1 md:grid-cols-[3.5rem_minmax(0,1.3fr)_minmax(0,1fr)] md:items-center"
            >
              <span className="text-muted-foreground text-xs font-semibold tabular-nums md:row-span-1">
                Linha {r.rowNumber}
              </span>
              <span className="grid min-w-0">
                <span className="truncate text-sm font-bold">{name || "Sem nome"}</span>
                <span className="text-muted-foreground text-xs">
                  {/^\d{4}-\d{2}-\d{2}$/.test(birth) ? formatDateBR(birth) : birth || "Sem data"}
                </span>
              </span>
              <span className="col-start-2 grid min-w-0 gap-1 md:col-start-3">
                <StatusPill tone={OUTCOME_TONES[r.outcome]} className="whitespace-normal">
                  {labels[r.outcome]}
                </StatusPill>
                {r.errorMessage ? (
                  <span className="text-destructive text-xs text-pretty">{r.errorMessage}</span>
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

/** Etapa 3: a prévia e a confirmação; depois de gravar, o resultado. */
function PreviewStep({
  data,
  notice,
  commitAction,
  studentsHref,
  onRemap,
  onRestart,
}: {
  data: ImportPreviewData;
  notice: boolean;
  commitAction: CommitAction;
  studentsHref: string;
  onRemap: () => void;
  onRestart: () => void;
}) {
  const [commit, commitFormAction] = useActionState<ImportCommitState, FormData>(
    settledAction(async (prev, formData) => {
      formData.set(IMPORT_ROWS_FIELD, JSON.stringify(data.rows));
      if (notice) formData.set(IMPORT_NOTICE_FIELD, "on");
      return commitAction(prev, formData);
    }),
    initialActionState,
  );
  const { message } = useFormError(commit);
  const counts = data.counts;

  if (commit.status === "success" && commit.data) {
    const result = commit.data;
    return (
      <Result
        rows={result.rows}
        results={result.preview}
        counts={result.counts}
        studentsHref={studentsHref}
        onRestart={onRestart}
      />
    );
  }

  return (
    <SectionCard
      icon={<ListChecks />}
      tone="orange"
      title="3. Conferir e importar"
      description={data.fileName ? `Planilha: ${data.fileName}` : undefined}
    >
      <div className="grid gap-5">
        <div className="grid gap-1.5" data-import-summary>
          <p className="text-lg font-extrabold tracking-[-0.01em] text-pretty">
            {countsSentence(counts, false)}
          </p>
          <p className="text-muted-foreground text-sm">
            Nada foi gravado ainda. Confira as linhas e confirme.
          </p>
        </div>

        <RowList rows={data.rows} results={data.preview} done={false} />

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
              <form action={commitFormAction}>
                <SubmitButton variant="action" pendingLabel="Importando…">
                  {importLabel(counts.toCreate)}
                </SubmitButton>
              </form>
            ) : (
              <p className="text-sm font-semibold text-pretty" data-import-nothing>
                Nenhum aluno novo para importar nesta planilha.
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              className="bg-card h-11 rounded-full px-5"
              onClick={() =>
                downloadCsv(
                  importResultCsv(data.rows, data.preview, false),
                  "previa-importacao-alunos.csv",
                )
              }
            >
              <Download aria-hidden />
              Baixar a prévia
            </Button>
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

function Result({
  rows,
  results,
  counts,
  studentsHref,
  onRestart,
}: {
  rows: ImportRow[];
  results: ImportPreviewRow[];
  counts: ImportCounts;
  studentsHref: string;
  onRestart: () => void;
}): ReactNode {
  // O resultado recebe o foco e vem para a tela (no celular ele fica abaixo da etapa 1).
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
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
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 rounded-full px-5"
          onClick={() => downloadCsv(importResultCsv(rows, results, true), IMPORT_RESULT_FILENAME)}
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
        <RowList rows={rows} results={results} done />
      </SectionCard>
    </div>
  );
}
