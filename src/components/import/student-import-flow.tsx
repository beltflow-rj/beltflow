"use client";

import {
  CircleAlert,
  Columns3,
  Download,
  FileSpreadsheet,
  FileUp,
  ListChecks,
  Repeat,
  RotateCcw,
  Undo2,
  Users,
} from "lucide-react";
import Link from "next/link";
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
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
import { FormMessage, focusReply, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { ChildEmailsQuestion } from "@/components/import/child-emails";
import { ImportNote, PendingButton } from "@/components/import/import-parts";
import { LinksStep } from "@/components/import/links-step";
import { RepeatedEmailsNotice } from "@/components/import/repeated-emails";
import {
  lineIn,
  type RowChecks,
  type SheetChecks,
  sheetChecks,
  type SheetRows,
} from "@/components/import/sheet-checks";
import { BeltChip } from "@/components/students/belt-chip";
import { SupportOpenButton } from "@/components/support/support-sheet";
import { Button } from "@/components/ui/button";
import type {
  ImportCommitData,
  ImportCommitState,
  ImportPreviewData,
  ImportPreviewState,
  ImportStep,
} from "@/features/students/import-actions";
import {
  canReadFile,
  chosenFileProblem,
  EXCEL_SAVE_AS,
  IMPORT_BILLING_FIELD,
  IMPORT_CHILD_EMAILS_FIELD,
  IMPORT_FILE_ACCEPT,
  IMPORT_FILE_CHANGED,
  IMPORT_FILE_FIELD,
  IMPORT_FILE_NAME_FIELD,
  IMPORT_LINKS_DONE_FIELD,
  IMPORT_LINKS_FIELD,
  IMPORT_NOTICE_FIELD,
  IMPORT_NOTICE_REQUIRED,
  IMPORT_PLANS_FROM_FIELD,
  IMPORT_ROWS_FIELD,
  IMPORT_TABLE_FIELD,
  type LinkAnswers,
  mappingFieldName,
} from "@/features/students/import-schemas";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";
import { competenceMonth, competenceOf, formatCompetence } from "@/lib/finance/domain";
import { financePath } from "@/lib/finance/paths";
import { initialActionState, settledAction } from "@/lib/forms";
import { startingBeltsPath } from "@/lib/graduation/paths";
import { childEmailCount, rowIsMinor, withKeptGuardian } from "@/lib/import/guardians";
import { discountRows, type ImportLinks, linkNames } from "@/lib/import/links";
import {
  finalDot,
  IMPORT_FIELD_KEYS,
  IMPORT_FIELDS,
  IMPORT_FIELD_LABELS,
  IMPORT_RESULT_FILENAME,
  IMPORT_TEMPLATE_MIME,
  type ImportCounts,
  importedText,
  importGains,
  type ImportLinkNames,
  type ImportPreviewRow,
  type ImportRow,
  type ImportRowKind,
  importResultCsv,
  importRowDetails,
  importRowKind,
  importRowLabel,
  importRowLinks,
  importRowMessages,
  listText,
  missingEnrollmentNotice,
  prepareImportRows,
} from "@/lib/import/students";
import { DATA_NOTICE_TEXT, formatDateBR, STUDENT_STATUS_LABELS } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Sprint 10a — Importar alunos por planilha (plano, seção 3; contrato, seção 3). As etapas, na mesma
// página: enviar (baixar o modelo, escolher o arquivo e confirmar a ciência dos dados); ligar as
// colunas, quando o nome ou a data de nascimento não forem reconhecidos (ou quando a pessoa quiser
// revisar); turmas e planos, só quando a planilha os traz (Sprint 10d, links-step.tsx); e a prévia,
// com a contagem, o resultado de cada linha e o botão laranja "Importar N alunos". Nada é gravado
// antes da confirmação. O arquivo fica só na memória da página (o envio não esvazia o campo, UX-A1) e
// não é guardado no servidor; o banco confere tudo de novo. A academia vem do slug da URL, pelo bind
// das ações no servidor.
//
// Rodada de correções (revisão de UX da 10a): depois de conferir, a etapa 1 vira um resumo de uma
// linha e a tela leva a rolagem e o foco à etapa nova (UX-A1); o resultado aparece sozinho no topo
// (UX-M3, UX-B9); "Linha N" é a linha do Excel (UX-M2); repetido na planilha e já cadastrado são
// coisas diferentes (UX-M1); a linha de exemplo do modelo é ignorada (UX-A2).
//
// Sprint 16: com um e-mail repetido, a prévia e o resultado mostram quem fica na ficha, e não quem está
// na planilha (repeated-emails.tsx e src/lib/import/guardians.ts). O que cada linha pede para conferir sai de
// uma conta só (sheet-checks.ts), e o filtro "Com aviso" lista essas linhas. O e-mail na linha da criança é
// uma pergunta da prévia (child-emails.tsx): a resposta fica enquanto a planilha for a mesma, também ao voltar
// para as colunas ou para as turmas, e some em "Trocar a planilha".

type PreviewAction = (prev: ImportPreviewState, formData: FormData) => Promise<ImportPreviewState>;
type CommitAction = (prev: ImportCommitState, formData: FormData) => Promise<ImportCommitState>;

const KIND_TONES: Record<ImportRowKind, StatusTone> = {
  create: "active",
  create_inactive_minor: "paused",
  completed: "info",
  duplicate_existing: "inactive",
  duplicate_in_file: "inactive",
  error: "danger",
};

/** Quantas linhas a lista mostra de cada vez (a prévia pode ter 1.000). */
const PAGE = 200;

/** A linha que não pede nada. */
const NO_CHECKS: RowChecks = { people: [], record: [], info: [] };

const n = (value: number) => value.toLocaleString("pt-BR");

/**
 * "118 serão criados, 2 menores entram como inativos, 3 já cadastrados serão completados, 1 já
 * cadastrado sem mudança, 1 repetido na planilha e 4 com erro."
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
  if (counts.completed > 0)
    parts.push(
      counts.completed === 1
        ? `1 já cadastrado ${done ? "foi" : "será"} completado`
        : `${n(counts.completed)} já cadastrados ${done ? "foram" : "serão"} completados`,
    );
  if (counts.duplicateExisting > 0)
    parts.push(
      `${n(counts.duplicateExisting)} já ${counts.duplicateExisting === 1 ? "cadastrado" : "cadastrados"}${counts.completed > 0 ? " sem mudança" : ""}`,
    );
  if (counts.duplicateInFile > 0)
    parts.push(
      `${n(counts.duplicateInFile)} ${counts.duplicateInFile === 1 ? "repetido" : "repetidos"} na planilha`,
    );
  if (counts.error > 0) parts.push(`${n(counts.error)} com erro`);
  return parts.length === 0 ? "Nenhuma linha na planilha." : `${listText(parts)}.`;
}

/** "Importar 99 alunos e completar 3" */
function importLabel({ toCreate, completed }: ImportCounts): string {
  const students = (count: number) => (count === 1 ? "1 aluno" : `${n(count)} alunos`);
  if (toCreate === 0) return `Completar ${students(completed)}`;
  return `Importar ${students(toCreate)}${completed > 0 ? ` e completar ${n(completed)}` : ""}`;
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

/** O arquivo da prévia ou do resultado, com os mesmos motivos que a tela mostra em cada linha. */
function rowsCsv(data: ImportPreviewData, sheet: SheetRows, done: boolean): string {
  const { today, lines } = data;
  const checks = sheetChecks(data, sheet, { done, personal: false });
  return importResultCsv(sheet.rows, sheet.preview, {
    done,
    lines,
    today,
    names: linkNames(data.links),
    notes: (_row, { rowNumber }) => {
      const { people, record, info } = checks.rows.get(rowNumber) ?? NO_CHECKS;
      return [...people, ...info, ...record];
    },
  });
}

/** Leva a rolagem ao começo do elemento e põe o foco nele (sem outra rolagem). */
function bringIntoView(element: HTMLElement | null) {
  if (!element) return;
  element.scrollIntoView({ block: "start" });
  element.focus({ preventScroll: true });
}

// Os envios depois do arquivo, montados fora dos componentes: o teste confere que a ação lê o que a tela
// manda (tests/unit/student-import-actions.test.ts).

/** O que todo envio leva: a planilha já lida, as turmas e os planos escolhidos e de quem é o e-mail da criança. */
export function sheetForm(data: ImportPreviewData, formData = new FormData()): FormData {
  formData.set(IMPORT_TABLE_FIELD, JSON.stringify(data.table));
  formData.set(IMPORT_FILE_NAME_FIELD, data.fileName);
  formData.set(IMPORT_NOTICE_FIELD, "on");
  if (data.childEmailsMoved) formData.set(IMPORT_CHILD_EMAILS_FIELD, "on");
  if (data.links) {
    const answers: LinkAnswers = {
      classes: data.links.classes?.answers ?? [],
      plans: data.links.plans?.answers ?? [],
    };
    formData.set(IMPORT_LINKS_FIELD, JSON.stringify(answers));
    if (data.links.plans) formData.set(IMPORT_BILLING_FIELD, data.links.plans.billing);
  }
  return formData;
}

/**
 * O que a tela guarda da resposta do servidor. A ligação com erro (coluna repetida, obrigatório sem
 * coluna, nomes demais) volta sem as turmas e os planos: as respostas já dadas ficam, e o próximo
 * envio as leva de novo.
 */
export function keepAnswers(
  before: ImportPreviewData | undefined,
  preview: ImportPreviewState & { data: ImportPreviewData },
): ImportPreviewData {
  const { status, data } = preview;
  return status === "error" && data.links === null && before?.links
    ? { ...data, links: before.links }
    : data;
}

/**
 * "Turmas e planos" com as respostas. Sem `done`, a etapa volta com as listas lidas de novo. Com ele e o que já está na
 * tela, é a mesma prévia pedida outra vez (a caixa do e-mail da criança).
 */
export function linksForm(
  data: ImportPreviewData,
  links: ImportLinks | null,
  done: boolean,
): FormData {
  const formData = sheetForm({ ...data, links });
  for (const key of IMPORT_FIELD_KEYS) {
    const column = data.mapping[key];
    if (column !== null) formData.set(mappingFieldName(key), String(column));
  }
  if (done) formData.set(IMPORT_LINKS_DONE_FIELD, "on");
  return formData;
}

/** A confirmação: as linhas da prévia que está na tela e o início da cobrança que ela mostrou. */
export function commitForm(data: ImportPreviewData): FormData {
  const formData = new FormData();
  formData.set(IMPORT_ROWS_FIELD, JSON.stringify(data.rows));
  formData.set(IMPORT_NOTICE_FIELD, "on");
  if (data.plansFrom) formData.set(IMPORT_PLANS_FROM_FIELD, data.plansFrom);
  return formData;
}

/**
 * O passo atual no topo. Texto com número, sem contorno nem cara de botão (UX-B1): só mostra onde a
 * pessoa está.
 */
function Steps({ steps, current }: { steps: readonly string[]; current: number }) {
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
              <span className="sr-only">{`Etapa ${step} de ${steps.length}: `}</span>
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
export function StudentImport(props: ImportFlowProps) {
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

type ImportFlowProps = {
  slug: string;
  previewAction: PreviewAction;
  commitAction: CommitAction;
  studentsHref: string;
  templateHref: string;
  templateFilename: string;
  /** Quem importa liga alunos a planos (o dono)? */
  linksPlans: boolean;
  /** Quem importa aprova graduações, e então confere as faixas? */
  approvesBelts: boolean;
};

function ImportFlow({
  slug,
  previewAction,
  commitAction,
  studentsHref,
  templateHref,
  templateFilename,
  linksPlans,
  approvesBelts,
  onRestart,
}: ImportFlowProps & { onRestart: () => void }) {
  const id = useId();
  // O arquivo e a ciência ficam no estado da página: um envio com erro não esvazia nada (UX-A1).
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState(false);
  const [localErrors, setLocalErrors] = useState<string[]>([]);
  const [preview, previewDispatch, previewPending] = useActionState<ImportPreviewState, FormData>(
    // Só confere a planilha: sem conexão, a frase não pode falar em "já foi salvo".
    settledAction(previewAction, [], { saves: false, limitMs: BATCH_LIMIT_MS }),
    initialActionState,
  );
  // De onde veio o último envio: o arquivo ou uma das etapas seguintes. O erro aparece perto de onde
  // a pessoa tocou.
  const [source, setSource] = useState<"file" | ImportStep>("file");
  // A última planilha lida com sucesso fica na tela enquanto a pessoa religa as colunas, mesmo
  // que um envio falhe (ex.: limite de tentativas). Um arquivo novo com erro volta à etapa 1.
  const [seen, setSeen] = useState(preview);
  const [data, setData] = useState<ImportPreviewData | undefined>(undefined);
  const [version, setVersion] = useState(0);
  // A etapa na tela. A caixa da prévia só troca as linhas: a etapa continua a mesma, com a rolagem, o foco e o
  // filtro onde a pessoa deixou.
  const [shown, setShown] = useState(0);
  // A etapa para onde a pessoa voltou, até o próximo envio.
  const [back, setBack] = useState<"mapping" | "links" | null>(null);
  if (seen !== preview) {
    setSeen(preview);
    if (preview.data) {
      setData(keepAnswers(data, { ...preview, data: preview.data }));
      setVersion((v) => v + 1);
      if (source !== "preview") setShown((s) => s + 1);
      setBack(null);
    } else if (preview.status === "error" && source === "file") {
      setData(undefined);
    }
  }

  // A gravação: as linhas da prévia que está na tela (commitForm).
  const [commit, commitDispatch, committing] = useActionState<ImportCommitState, FormData>(
    settledAction(commitAction, [], { limitMs: BATCH_LIMIT_MS }),
    initialActionState,
  );
  // O erro da gravação só vale para a prévia em que a pessoa tocou "Importar".
  const [commitVersion, setCommitVersion] = useState<number | null>(null);
  const commitError = commit.status === "error" && commitVersion === version ? commit : null;

  const step: ImportStep | null = data ? (back ?? data.step) : null;
  // "Turmas e planos" só entra na conta das etapas quando a planilha traz uma das duas colunas.
  const withLinks =
    data !== undefined &&
    (data.links !== null ||
      (step === "mapping" && (data.mapping.class_name ?? data.mapping.plan_name) !== null));
  const steps = [
    "Enviar a planilha",
    "Ligar as colunas",
    ...(withLinks ? ["Turmas e planos"] : []),
    "Conferir e importar",
  ];
  const current = step === null ? 1 : step === "mapping" ? 2 : step === "links" ? 3 : steps.length;
  const fileError = useFormError(source === "file" && !preview.data ? preview : initialActionState);
  const stepError =
    preview.status === "error" && (preview.data?.step ?? source) === step ? preview : null;

  // Etapa nova à vista: a rolagem e o foco vão para o começo dela (UX-A1).
  const stepRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef<string>("1-0");
  useEffect(() => {
    const key = `${current}-${shown}`;
    if (shownStep.current === key) return;
    shownStep.current = key;
    if (current > 1) bringIntoView(stepRef.current);
  }, [current, shown]);

  // Num efeito, a mensagem já está na tela. Conferir o arquivo é assíncrono, e o requestAnimationFrame podia vir antes.
  const localErrorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (localErrors.length > 0) focusReply(localErrorRef.current);
  }, [localErrors]);
  const fileRef = useRef<HTMLInputElement>(null);
  const submitFile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Os dois avisos juntos, antes de ir ao servidor (UX-B3).
    const errors: string[] = [];
    const problem = chosenFileProblem(file);
    if (problem) errors.push(problem);
    if (!notice) errors.push(IMPORT_NOTICE_REQUIRED);
    // Vazio, o campo aceita a escolha do mesmo arquivo de novo.
    const changed = errors.length === 0 && !(await canReadFile(file!));
    if (changed) {
      errors.push(IMPORT_FILE_CHANGED);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
    }
    setLocalErrors(errors);
    if (errors.length > 0) return;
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
  const submitLinks = (links: ImportLinks, done: boolean) => {
    if (!data) return;
    const formData = linksForm(data, links, done);
    setSource("links");
    startTransition(() => previewDispatch(formData));
  };
  const submitChildEmails = (moved: boolean) => {
    if (!data) return;
    const formData = linksForm({ ...data, childEmailsMoved: moved }, data.links, true);
    setSource("preview");
    startTransition(() => previewDispatch(formData));
  };
  const submitCommit = () => {
    // Com a prévia a caminho, as linhas da tela já não são as que a pessoa escolheu.
    if (!data || previewPending) return;
    const formData = commitForm(data);
    setCommitVersion(version);
    startTransition(() => commitDispatch(formData));
  };
  const changeFile = () => {
    // Quem corrigiu a planilha salvou por cima dela, e o navegador não envia um arquivo que mudou no disco depois de
    // escolhido: a etapa 1 pede a escolha de novo.
    setFile(null);
    setData(undefined);
    setBack(null);
    setLocalErrors([]);
  };

  // Gravado: só o resultado, no topo, sem as etapas (UX-M3, UX-B9).
  if (commit.status === "success" && commit.data && commitVersion === version && data) {
    return (
      <Result
        slug={slug}
        data={data}
        imported={commit.data}
        studentsHref={studentsHref}
        linksPlans={linksPlans}
        approvesBelts={approvesBelts}
        onRestart={onRestart}
      />
    );
  }

  return (
    <div className="grid gap-6">
      <Steps steps={steps} current={current} />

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
            disabled={previewPending || committing}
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
          description="Na primeira vez, importe três alunos e confira as fichas antes de mandar a planilha inteira."
        >
          <div className="grid gap-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <ul className="text-muted-foreground grid gap-1.5 text-sm text-pretty">
                <li>Uma linha por aluno, até 1.000 linhas e 1 MB por arquivo.</li>
                <li>Datas em dd/mm/aaaa. Nome completo e data de nascimento são obrigatórios.</li>
                <li>
                  {linksPlans
                    ? "Com turma, plano e vencimento na planilha, os alunos já entram ligados."
                    : "Com a turma na planilha, os alunos já entram nela."}
                </li>
                <li>
                  Menor de idade sem mãe, pai ou responsável legal entra como inativo. Depois de
                  vincular o responsável legal, mude o status para Ativo na ficha.
                </li>
                <li>
                  Quem já está cadastrado (mesmo nome e data de nascimento) não é criado de novo nem
                  tem nada trocado: só ganha {linksPlans ? "a turma, o plano" : "a turma"} ou a
                  faixa que faltar.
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
                    ref={fileRef}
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
                  No Excel: {EXCEL_SAVE_AS}. No Google Planilhas: Arquivo, Fazer download, e escolha
                  a opção .csv.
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
          aria-label={`Etapa ${current}: ${steps[current - 1]!.toLowerCase()}`}
          className="scroll-mt-6 outline-none"
        >
          {step === "mapping" ? (
            <MappingStep
              key={shown}
              data={data}
              error={stepError}
              pending={previewPending}
              action={submitMapping}
            />
          ) : step === "links" && data.links ? (
            <LinksStep
              key={shown}
              links={data.links}
              slug={slug}
              error={stepError}
              pending={previewPending}
              onSubmit={submitLinks}
              onRemap={(links) => {
                setData({ ...data, links });
                setBack("mapping");
              }}
            />
          ) : (
            <PreviewStep
              key={shown}
              data={data}
              error={stepError}
              checking={previewPending}
              commitError={commitError}
              committing={committing}
              onChildEmails={submitChildEmails}
              onCommit={submitCommit}
              onBack={setBack}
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
    action(sheetForm(data, new FormData(event.currentTarget)));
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
        {/* No começo: a etapa pode abrir já com o erro (coluna errada), e o fim fica longe. */}
        {message}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {IMPORT_FIELDS.map((field) => {
            const selected = data.mapping[field.key];
            return (
              <SelectField
                key={field.key}
                name={mappingFieldName(field.key)}
                id={`map-${field.key}`}
                label={field.required ? `${field.label} (obrigatório)` : field.label}
                hint={field.hint}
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
        <PendingButton pending={pending} pendingLabel="Conferindo…" className="w-full sm:w-fit">
          <ListChecks aria-hidden />
          Conferir a planilha
        </PendingButton>
      </form>
    </SectionCard>
  );
}

/** `flagged`: o "Com aviso", as linhas que entram e pedem para conferir (sheetChecks). */
type Filter = "all" | "flagged" | ImportRowKind;

/** O que pede atenção numa linha, sem impedir que ela entre. */
function RowWarning({ children, ...props }: Omit<ComponentProps<"span">, "className">) {
  return (
    <span className="text-foreground flex items-start gap-1.5 font-semibold text-pretty" {...props}>
      <CircleAlert className="text-warning mt-px size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

const PHONE_TEXT = /((?:\+55 )?(?:\(\d{2}\) ?)?\d{4,5}-\d{4})/;

/** O texto com cada telefone inteiro numa linha: é aqui que a pessoa compara o que fica com o que não entra. */
function WholePhones({ children }: { children: string }) {
  return children.split(PHONE_TEXT).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** "Telefone: (21) 99999-0000" */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="min-w-0 break-words">
      <span className="text-muted-foreground">{label}: </span>
      {children}
    </span>
  );
}

/**
 * O que a linha grava (UX-A3), para uma coluna ligada ao campo errado aparecer antes de gravar: quem
 * entra mostra a ficha inteira, e quem já está cadastrado, só o que vai ser completado. A linha
 * pulada não grava nada. O responsável é quem fica na ficha, que com um e-mail repetido não é o da
 * linha: o que ela traz e não entra vem embaixo.
 */
function RowDetails({
  row,
  result,
  data,
  names,
  checks,
}: {
  row: ImportRow;
  result: ImportPreviewRow;
  data: ImportPreviewData;
  names: ImportLinkNames;
  checks: SheetChecks;
}) {
  if (result.outcome === "duplicate") return null;
  const kept = checks.emails.guardians.get(result.rowNumber);
  const details = importRowDetails(kept ? withKeptGuardian(row, kept) : row);
  const given = importRowLinks(row, result, names);
  const completed = result.outcome === "completed";
  const entering = result.outcome === "create" || result.outcome === "create_inactive_minor";
  const showBelt = !completed || result.beltFilled;
  const minor = rowIsMinor(row, data.today);
  const { people, record, info } = checks.rows.get(result.rowNumber) ?? NO_CHECKS;
  const dates = listText([
    ...(details.beltSince ? [`na faixa desde ${details.beltSince}`] : []),
    ...(details.degreeSince ? [`último grau em ${details.degreeSince}`] : []),
  ]);
  // grid-cols-1: a coluna fica na largura do cartão. Um e-mail comprido a alargava, e o fim dos avisos sumia no celular.
  return (
    <span className="grid min-w-0 grid-cols-1 gap-1 text-xs" data-import-row-details>
      {showBelt ? (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {details.belt ? (
            <BeltChip belt={details.belt} degree={details.degree} className="text-xs" />
          ) : (
            <span className="text-muted-foreground min-w-0 break-words">
              {row.belt ? `Faixa: ${row.belt}` : "Faixa não informada"}
            </span>
          )}
          {completed ? null : (
            <span className="text-muted-foreground">
              {/* O menor sem responsável legal entra inativo, seja qual for a situação da planilha. */}
              {result.outcome === "create_inactive_minor"
                ? STUDENT_STATUS_LABELS.inactive
                : details.statusLabel}
            </span>
          )}
        </span>
      ) : null}
      {dates ? (
        <Detail label="Datas da faixa">
          {dates}
          {showBelt ? "" : " (entram se faltam na ficha e a faixa é a mesma)"}
        </Detail>
      ) : null}
      {completed ? null : (
        <span className="flex flex-wrap gap-x-3 gap-y-1 empty:hidden">
          {details.phone ? (
            <Detail label="Telefone">
              <WholePhones>{details.phone}</WholePhones>
            </Detail>
          ) : null}
          {details.email ? <Detail label="E-mail">{details.email}</Detail> : null}
          {details.enrolledOn || entering ? (
            <Detail label="Matrícula">{details.enrolledOn ?? "hoje"}</Detail>
          ) : null}
        </span>
      )}
      {!completed && minor && details.guardian ? (
        <Detail label="Responsável">
          <WholePhones>
            {details.guardianContact
              ? `${details.guardian}, ${details.guardianContact}`
              : details.guardian}
          </WholePhones>
        </Detail>
      ) : null}
      {people.map((note) => (
        <RowWarning key={note} data-import-row-note>
          <WholePhones>{note}</WholePhones>
        </RowWarning>
      ))}
      {info.map((note) => (
        <span key={note} className="text-muted-foreground min-w-0 text-pretty break-words">
          {note}
        </span>
      ))}
      {!completed && minor && details.guardianNotLegal ? (
        <span className="text-muted-foreground text-pretty">
          Só mãe, pai ou responsável legal contam como responsável legal.
        </span>
      ) : null}
      <span className="flex flex-wrap gap-x-3 gap-y-1 empty:hidden">
        {given.classes.length > 0 ? (
          <Detail label={given.classes.length === 1 ? "Turma" : "Turmas"}>
            {listText(given.classes)}
          </Detail>
        ) : null}
        {given.plan ? (
          <Detail label="Plano">
            {given.plan}, vence {given.dueDay}
          </Detail>
        ) : null}
        {entering && data.links?.classes && given.classes.length === 0 && !given.note ? (
          <span className="text-muted-foreground">Sem turma</span>
        ) : null}
        {entering && data.links?.plans && !given.plan && !given.note ? (
          <span className="text-muted-foreground">Sem plano</span>
        ) : null}
      </span>
      {given.note ? <span className="text-pretty">{given.note}</span> : null}
      {completed ? <span className="text-muted-foreground">O resto da ficha não muda.</span> : null}
      {record.map((note) => (
        <RowWarning key={note} data-import-row-note>
          {note}
        </RowWarning>
      ))}
    </span>
  );
}

/** A lista das linhas com o resultado de cada uma, com filtro e "Mostrar mais". */
function RowList({
  sheet: { rows, preview: results },
  data,
  checks,
  filter: chosen,
  onFilter,
  done,
  ref,
}: {
  sheet: SheetRows;
  data: ImportPreviewData;
  checks: SheetChecks;
  /** O filtro fica com quem mostra a lista: o alto da prévia também leva a "Com aviso". */
  filter: Filter;
  onFilter: (filter: Filter) => void;
  done: boolean;
  /** O começo da lista, com os filtros. */
  ref?: RefObject<HTMLDivElement | null>;
}) {
  const [limit, setLimit] = useState(PAGE);
  const names = useMemo(() => linkNames(data.links), [data.links]);
  const lineOf = lineIn(data);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: results.length,
      flagged: checks.flagged.size,
      create: 0,
      create_inactive_minor: 0,
      completed: 0,
      duplicate_existing: 0,
      duplicate_in_file: 0,
      error: 0,
    };
    for (const r of results) c[importRowKind(r)] += 1;
    return c;
  }, [results, checks]);
  // A caixa do e-mail da criança refaz as linhas com a lista à vista: o filtro que ficou vazio some.
  const filter = counts[chosen] > 0 ? chosen : "all";
  const shown =
    filter === "all"
      ? results
      : filter === "flagged"
        ? results.filter((r) => checks.flagged.has(r.rowNumber))
        : results.filter((r) => importRowKind(r) === filter);
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Todas" },
    { value: "error", label: "Com erro" },
    { value: "flagged", label: "Com aviso" },
    { value: "create", label: done ? "Criados" : "Serão criados" },
    { value: "create_inactive_minor", label: "Menores inativos" },
    { value: "completed", label: done ? "Completados" : "Serão completados" },
    { value: "duplicate_existing", label: "Já cadastrados" },
    { value: "duplicate_in_file", label: "Repetidos na planilha" },
  ];
  return (
    <div className="grid gap-3">
      {/* Quebra em mais de uma linha no celular, em vez de rolar de lado escondido (UX-B9). */}
      <div
        role="group"
        aria-label="Mostrar as linhas"
        ref={ref}
        tabIndex={-1}
        className="flex scroll-mt-6 flex-wrap gap-2 outline-none"
      >
        {filters
          .filter((f) => f.value === "all" || counts[f.value] > 0)
          .map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => {
                onFilter(f.value);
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
          const messages = importRowMessages(row, r, data.today);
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
                <span className="text-sm font-bold wrap-anywhere">{name || "Sem nome"}</span>
                <span className="text-muted-foreground text-xs">
                  {/^\d{4}-\d{2}-\d{2}$/.test(birth) ? formatDateBR(birth) : birth || "Sem data"}
                </span>
              </span>
              <span className="col-start-2 min-w-0 lg:col-start-3">
                <RowDetails row={row} result={r} data={data} names={names} checks={checks} />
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
    <ImportNote data-import-example-skipped>
      A linha de exemplo do modelo (linha {n(line)}) foi ignorada.
    </ImportNote>
  );
}

/** "O BeltFlow não usou as colunas CPF e Observações. ..." */
function UnusedColumnsNotice({ data }: { data: ImportPreviewData }) {
  if (data.unused.length === 0) return null;
  const listed = data.unused.slice(0, 12);
  if (data.unused.length > listed.length) listed.push(`mais ${data.unused.length - listed.length}`);
  const columns = listText(listed);
  return (
    <ImportNote data-import-unused-columns>
      O BeltFlow não usou {data.unused.length === 1 ? "a coluna" : "as colunas"}{" "}
      <span className="font-bold">{columns}</span>
      {finalDot(columns)}
      {data.links?.plansForOwner
        ? " Só o dono liga alunos a planos: ele pode enviar esta mesma planilha depois."
        : data.mapping.due_day !== null && data.plansFrom === null
          ? " O vencimento só vale junto com o plano."
          : ""}{" "}
      Se faltou alguma coisa, toque em Ligar as colunas.
    </ImportNote>
  );
}

/** "5 nomes de alunos e 2 de responsáveis estão todos em maiúsculas ou em minúsculas na planilha. ..." */
function RecasedNotice({ recased: { students, guardians } }: Pick<SheetChecks, "recased">) {
  const total = students + guardians;
  if (total === 0) return null;
  const student = `${n(students)} ${students === 1 ? "nome de aluno" : "nomes de alunos"}`;
  const guardian = `${n(guardians)} ${students > 0 ? "" : guardians === 1 ? "nome " : "nomes "}de ${guardians === 1 ? "responsável" : "responsáveis"}`;
  const who = listText([...(students > 0 ? [student] : []), ...(guardians > 0 ? [guardian] : [])]);
  return (
    <ImportNote data-import-cased-names>
      {who} {total === 1 ? "está todo" : "estão todos"} em maiúsculas ou em minúsculas na planilha.{" "}
      {total === 1 ? "Ele entra" : "Eles entram"} só com as iniciais maiúsculas, como na lista
      abaixo.
    </ImportNote>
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
    <ImportNote tone="warning" data-import-missing-enrollment>
      {notice}
    </ImportNote>
  );
}

/** O mês da primeira mensalidade: "janeiro de 2027". */
const firstMonth = (plansFrom: string) => formatCompetence(competenceOf(plansFrom));

/**
 * "96 alunos vão para uma turma. 90 alunos recebem plano, e a primeira mensalidade é a de janeiro de
 * 2027." O "nenhum" só interessa quando alguém entra: a planilha que só completa não fala dele.
 */
function linksSentence(data: ImportPreviewData): string {
  const gains = importGains(data.rows, data.preview);
  const sentences: string[] = [];
  if (data.links?.classes && gains.withClass + gains.withoutClass > 0)
    sentences.push(
      gains.withClass === 0
        ? "Nenhum aluno vai para uma turma."
        : gains.withClass === 1
          ? "1 aluno vai para uma turma."
          : `${n(gains.withClass)} alunos vão para uma turma.`,
    );
  if (data.links?.plans && gains.withPlan + gains.withoutPlan > 0)
    sentences.push(
      gains.withPlan === 0 || data.plansFrom === null
        ? "Nenhum aluno recebe plano."
        : `${gains.withPlan === 1 ? "1 aluno recebe" : `${n(gains.withPlan)} alunos recebem`} plano, e a primeira mensalidade é a de ${firstMonth(data.plansFrom)}.`,
    );
  return sentences.join(" ");
}

const NOTHING_TO_IMPORT = "Nada a importar: nenhum aluno novo e nada a completar nesta planilha.";

/** A última etapa antes de gravar: a prévia e a confirmação (exportada para o teste). */
export function PreviewStep({
  data,
  error = null,
  checking = false,
  commitError,
  committing,
  onChildEmails,
  onCommit,
  onBack,
}: {
  data: ImportPreviewData;
  /** O erro do último pedido da caixa do e-mail da criança, ou null. */
  error?: ImportPreviewState | null;
  /** A prévia está sendo pedida de novo por essa caixa: até ela chegar, nada é gravado. */
  checking?: boolean;
  commitError: ImportCommitState | null;
  committing: boolean;
  onChildEmails: (moved: boolean) => void;
  onCommit: () => void;
  onBack: (step: "mapping" | "links") => void;
}) {
  const { message } = useFormError(commitError ?? initialActionState);
  const [filter, setFilter] = useState<Filter>("all");
  const listRef = useRef<HTMLDivElement>(null);
  const checks = useMemo(() => sheetChecks(data, data, { done: false }), [data]);
  const childEmails = useMemo(() => {
    const count = (rows: readonly ImportRow[]) => childEmailCount(rows, data.preview, data.today);
    return {
      // Antes da escolha: marcada a caixa, as linhas da prévia já não têm o e-mail na criança.
      count: count(prepareImportRows(data.table, data.mapping).rows),
      // Só fica nela o de quem teria mais de um (moveChildEmails).
      left: data.childEmailsMoved && count(data.rows) > 0,
    };
  }, [data]);
  const counts = data.counts;
  const empty = data.rows.length === 0;
  const nothing = counts.toCreate + counts.completed === 0;
  const links = linksSentence(data);
  const busy = checking || committing;
  const toCheck = checks.flagged.size;

  return (
    <SectionCard
      icon={<ListChecks />}
      tone="orange"
      title={`${data.links ? 4 : 3}. Conferir e importar`}
    >
      <div className="grid gap-5">
        <div className="grid gap-1.5" data-import-summary>
          <p className="text-lg font-extrabold tracking-[-0.01em] text-pretty">
            {empty
              ? "Nenhum aluno na planilha além da linha de exemplo."
              : countsSentence(counts, false)}
          </p>
          {links ? (
            <p className="text-sm font-semibold text-pretty" data-import-links-summary>
              {links}
            </p>
          ) : null}
          {/* Sem nada para confirmar, "Nada a importar" vem já aqui, no lugar do convite. */}
          <p
            className="text-muted-foreground text-sm"
            data-import-nothing={nothing && !empty ? "" : undefined}
          >
            {empty
              ? "Escreva os alunos embaixo do cabeçalho do modelo e envie de novo."
              : nothing
                ? NOTHING_TO_IMPORT
                : "Nada foi gravado ainda. Confira as linhas e confirme."}
          </p>
          {toCheck > 0 ? (
            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1.5"
              data-import-to-check
            >
              <p className="flex items-start gap-2 text-sm font-semibold text-pretty">
                <CircleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                {toCheck === 1
                  ? "1 linha tem algo para conferir."
                  : `${n(toCheck)} linhas têm algo para conferir.`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="bg-card h-11 rounded-full px-5"
                onClick={() => {
                  setFilter("flagged");
                  bringIntoView(listRef.current);
                }}
              >
                {toCheck === 1 ? "Ver a linha com aviso" : "Ver as linhas com aviso"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Antes dos avisos: a resposta muda de quem são os e-mails, e com isso os avisos. */}
        <ChildEmailsQuestion
          count={childEmails.count}
          moved={data.childEmailsMoved}
          left={childEmails.left}
          pending={checking}
          disabled={committing}
          error={error}
          onChange={onChildEmails}
        />
        {/* O primeiro aviso: um responsável trocado não dá erro e não aparece em mais nenhum. */}
        <RepeatedEmailsNotice emails={checks.emails} lineOf={lineIn(data)} />
        <ExampleNotice line={data.exampleLine} />
        <UnusedColumnsNotice data={data} />
        <RecasedNotice recased={checks.recased} />
        <MissingEnrollmentNotice data={data} />

        {empty ? null : (
          <RowList
            sheet={data}
            data={data}
            checks={checks}
            filter={filter}
            onFilter={setFilter}
            done={false}
            ref={listRef}
          />
        )}

        <div className="border-border/80 grid gap-4 border-t pt-5">
          {counts.error > 0 ? (
            <ImportNote tone="warning">
              As linhas com erro não entram. Para incluí-las, corrija a planilha e envie de novo;
              quem já entrou não é criado outra vez.
            </ImportNote>
          ) : null}
          {message}
          <div className="flex flex-wrap items-center gap-3">
            {!nothing ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  onCommit();
                }}
              >
                <PendingButton
                  variant="action"
                  pending={committing}
                  pendingLabel="Importando…"
                  disabled={checking}
                >
                  {importLabel(counts)}
                </PendingButton>
              </form>
            ) : empty ? (
              <p className="text-sm font-semibold text-pretty" data-import-nothing>
                {NOTHING_TO_IMPORT}
              </p>
            ) : null}
            {empty ? null : (
              <Button
                type="button"
                variant="outline"
                className="bg-card h-11 rounded-full px-5"
                onClick={() =>
                  downloadCsv(rowsCsv(data, data, false), "previa-importacao-alunos.csv")
                }
              >
                <Download aria-hidden />
                Baixar a prévia
              </Button>
            )}
            {data.links ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-full px-4"
                disabled={busy}
                onClick={() => onBack("links")}
              >
                <Users aria-hidden />
                Turmas e planos
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              disabled={busy}
              onClick={() => onBack("mapping")}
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

/** "96 alunos foram para uma turma e 4 ficaram sem turma." */
function gainedText(count: number, without: number, [one, many]: [string, string], what: string) {
  const gained =
    count === 0
      ? `Nenhum aluno ${one}`
      : count === 1
        ? `1 aluno ${one}`
        : `${n(count)} alunos ${many}`;
  const left = without === 1 ? " e 1 ficou" : ` e ${n(without)} ficaram`;
  return `${gained}${without > 0 ? `${left} sem ${what}` : ""}.`;
}

/** Quantos alunos cada item dos Próximos passos cita pelo nome. */
const NAMED = 10;

/** Os alunos destas linhas: "Ana, Bia e mais 3". */
function namesText(rows: readonly ImportRow[], rowNumbers: readonly number[]): string {
  const listed = rowNumbers.slice(0, NAMED).map((r) => String(rows[r - 1]?.full_name ?? ""));
  if (rowNumbers.length > NAMED) listed.push(`mais ${n(rowNumbers.length - NAMED)}`);
  return listText(listed);
}

/** Os nomes e o ponto. Os que passam de dez estão na lista de baixo, e a frase diz onde. */
function namesSentence(rows: readonly ImportRow[], rowNumbers: readonly number[]): string {
  const names = namesText(rows, rowNumbers);
  const rest = rowNumbers.length > NAMED ? " Todos estão em Linha por linha, em Com aviso." : "";
  return `${names}${finalDot(names)}${rest}`;
}

/** Até quantos alunos com o responsável trocado vale consertar um por um. Com mais, desfazer e enviar de novo é menos. */
const FEW_TO_FIX = 3;

/**
 * "1 aluno ficou com um responsável de outro nome, porque o e-mail era o mesmo: Davi Rocha. ..." A marca de responsável
 * legal vem na frase porque a ficha de um menor ativo não deixa desvincular o único que tem.
 */
function otherGuardianText(data: ImportPreviewData, imported: ImportCommitData): string | null {
  const { guardians } = sheetChecks(data, imported, { done: true }).emails;
  const linked = [...guardians].flatMap(([rowNumber, { lostName }]) =>
    lostName ? [rowNumber] : [],
  );
  if (linked.length === 0) return null;
  const one = linked.length === 1;
  const what =
    linked.length > FEW_TO_FIX
      ? "Se não forem as mesmas pessoas, o mais rápido é tocar em Desfazer a importação, logo abaixo, corrigir a planilha e enviar de novo. Para acertar só um ou outro"
      : "Se não for a mesma pessoa";
  return `${one ? "1 aluno ficou" : `${n(linked.length)} alunos ficaram`} com um responsável de outro nome, porque o e-mail era o mesmo: ${namesSentence(imported.rows, linked)} ${what}, na ficha ${one ? "do aluno" : "de cada aluno"} abra Cadastrar novo responsável, ponha o certo, com outro e-mail ou só o telefone, e marque “É responsável legal pelo aluno”: só então o outro ganha o botão Desvincular. No irmão, use “Vincular responsável já cadastrado”. Não troque o nome em Editar: ele vale para todos os alunos desse responsável.`;
}

/**
 * Quem recebeu um plano que cobra mais do que a planilha diz, num item para quem não paga e noutro para quem paga outro
 * valor: o desconto entra na ficha, antes de gerar as mensalidades.
 */
function discountItems(data: ImportPreviewData, { rows, preview }: ImportCommitData) {
  const { names } = prepareImportRows(data.table, data.mapping);
  const found = [...discountRows(data.links?.plans ?? null, names, preview)];
  const free = found.filter(([, { discount }]) => discount === "free");
  const other = found.filter(([, { discount }]) => discount !== "free");
  const items: { key: string; text: string }[] = [];
  if (free.length > 0) {
    const one = free.length === 1;
    const said = [...new Set(free.map(([, { name }]) => `“${name.trim().slice(0, 60)}”`))];
    const listed = said.length > 3 ? [...said.slice(0, 3), `mais ${n(said.length - 3)}`] : said;
    items.push({
      key: "scholarships",
      text: `A planilha diz ${listText(listed)}, e o plano ligou sem desconto${one ? "" : ` em ${n(free.length)} alunos`}: ${namesSentence(
        rows,
        free.map(([rowNumber]) => rowNumber),
      )} Antes de gerar, dê o desconto Bolsa na ficha ${one ? "dele" : "de cada um"}: anule a ligação e ligue de novo com o desconto, a mesma data de início e o mesmo vencimento, que já vêm preenchidos.`,
    });
  }
  if (other.length > 0) {
    const one = other.length === 1;
    items.push({
      key: "discounts",
      text: `${one ? "1 aluno tem" : `${n(other.length)} alunos têm`} na planilha um valor diferente do preço do plano: ${namesSentence(
        rows,
        other.map(([rowNumber]) => rowNumber),
      )} Se há desconto, antes de gerar as mensalidades, anule a ligação na ficha ${one ? "dele" : "de cada um"} e ligue de novo com o desconto, a mesma data de início e o mesmo vencimento, que já vêm preenchidos.`,
    });
  }
  return items;
}

/**
 * O que ficou pronto e o que falta fazer depois de importar, com os atalhos só quando há o que fazer
 * neles (exportada para o teste).
 */
export function NextSteps({
  slug,
  data,
  imported,
  linksPlans,
  approvesBelts,
}: {
  slug: string;
  data: ImportPreviewData;
  imported: ImportCommitData;
  linksPlans: boolean;
  approvesBelts: boolean;
}) {
  const { links, plansFrom } = data;
  const { toCreate, createInactiveMinor } = imported.counts;
  const gains = importGains(imported.rows, imported.preview);
  const entered = toCreate === 1 ? "o aluno entrou" : "os alunos entraram";
  const button = "h-11 w-fit rounded-full px-5";
  const items: { key: string; text: string; action?: ReactNode }[] = [];
  // Antes de tudo: é para essa pessoa que a academia liga e cobra.
  const otherGuardian = otherGuardianText(data, imported);
  if (otherGuardian) items.push({ key: "guardians", text: otherGuardian });
  if (links?.classes && gains.withClass + gains.withoutClass > 0)
    items.push({
      key: "classes",
      text: gainedText(
        gains.withClass,
        gains.withoutClass,
        ["foi para uma turma", "foram para uma turma"],
        "turma",
      ),
    });
  // Antes de "Gerar mensalidades": depois de gerada, a mensalidade precisa ser cancelada primeiro.
  items.push(...discountItems(data, imported));
  if (links?.plans && gains.withPlan + gains.withoutPlan > 0) {
    const text = gainedText(
      gains.withPlan,
      gains.withoutPlan,
      ["recebeu plano", "receberam plano"],
      "plano",
    );
    if (gains.withPlan > 0 && plansFrom)
      items.push({
        key: "plans",
        text: `${text} A primeira mensalidade é a de ${firstMonth(plansFrom)}.`,
        action: (
          <Button asChild className={button}>
            <Link href={financePath(slug, competenceMonth(competenceOf(plansFrom)))}>
              Gerar mensalidades
            </Link>
          </Button>
        ),
      });
    else items.push({ key: "plans", text });
  }
  // Quem não dá para ligar agora, pelo mesmo motivo que a prévia mostrou na linha.
  const rowsOf = (outcome: ImportPreviewRow["outcome"]) =>
    imported.preview
      .filter((r) => r.outcome === outcome)
      .map((r) => imported.rows[r.rowNumber - 1] ?? {});
  const onLeave = rowsOf("create").filter(
    (row) => row.status === "on_leave" && row.plan_id !== undefined,
  ).length;
  if (onLeave > 0)
    items.push({
      key: "on-leave",
      text:
        onLeave === 1
          ? "1 aluno já veio afastado na planilha e ficou sem plano, então não é cobrado. Quando ele voltar, mude o status para Ativo na ficha e, depois, ligue o plano ou envie a planilha de novo."
          : `${n(onLeave)} alunos já vieram afastados na planilha e ficaram sem plano, então não são cobrados. Quando voltarem, mude o status para Ativo na ficha e, depois, ligue o plano ou envie a planilha de novo.`,
    });
  const minorRows = rowsOf("create_inactive_minor");
  const minorLinks = [
    ...(minorRows.some((row) => (row.class_ids ?? []).length > 0) ? ["a turma"] : []),
    ...(minorRows.some((row) => row.plan_id !== undefined) ? ["o plano"] : []),
  ];
  // O que a planilha não trouxe também ficou por fazer.
  const absent = [
    ...(links?.classes ? [] : ["turma"]),
    ...(links?.plans || !linksPlans ? [] : ["plano"]),
  ];
  if (toCreate > 0 && absent.length > 0)
    items.push({
      key: "absent",
      text: `A planilha não trouxe ${absent.join(" nem ")}: ${entered} sem.`,
    });
  if (links?.plansForOwner)
    items.push({
      key: "plans-owner",
      text: "Os planos ficaram de fora: só o dono liga alunos a planos. Peça a ele para enviar esta mesma planilha, e o BeltFlow completa o que falta.",
    });
  else if (toCreate > 0 && !linksPlans)
    items.push({
      key: "plans-owner",
      text: `Só o dono liga alunos a planos: ${entered} sem plano.`,
    });
  if (createInactiveMinor > 0)
    items.push({
      key: "minors",
      text: `${createInactiveMinor === 1 ? "1 menor entrou como inativo" : `${n(createInactiveMinor)} menores entraram como inativos`}. Vincule o responsável legal e mude o status para Ativo na ficha.${minorLinks.length > 0 ? ` Depois, envie a planilha de novo para ligar ${listText(minorLinks)}.` : ""}`,
    });
  const belts = [
    ...(gains.beltsToCheck > 0
      ? [
          `${gains.beltsToCheck === 1 ? "1 aluno" : `${n(gains.beltsToCheck)} alunos`} com faixa a confirmar.`,
        ]
      : []),
    ...(gains.beltsFilled > 0
      ? [
          `${gains.beltsFilled === 1 ? "1 ficha ganhou" : `${n(gains.beltsFilled)} fichas ganharam`} a faixa da planilha: quem está inativo ou cancelado só aparece em Conferir faixas quando voltar.`,
        ]
      : []),
  ];
  if (approvesBelts && belts.length > 0)
    items.push({
      key: "belts",
      text: `${belts.join(" ")} Com a faixa confirmada, o BeltFlow passa a contar o tempo.`,
      action: (
        <Button asChild variant="outline" className={cn("bg-card", button)}>
          <Link href={startingBeltsPath(slug)}>Conferir faixas</Link>
        </Button>
      ),
    });
  if (items.length === 0) return null;
  const without = [
    ...(gains.classToLink > 0 ? ["turma"] : []),
    ...(gains.planToLink > 0 && linksPlans ? ["plano"] : []),
  ];
  return (
    <SectionCard icon={<ListChecks />} tone="orange" title="Próximos passos">
      <div className="grid gap-4" data-import-next-steps>
        <ul className="divide-border grid divide-y">
          {items.map(({ key, text, action }) => (
            <li
              key={key}
              data-import-next-step={key}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3 first:pt-0"
            >
              <span className="min-w-0 flex-1 basis-64 text-sm text-pretty">{text}</span>
              {action}
            </li>
          ))}
        </ul>
        {without.length > 0 ? (
          <p className="text-muted-foreground text-sm text-pretty">
            Quem ficou sem {without.join(" ou sem ")}: ligue na ficha do aluno, ou complete a
            planilha e envie de novo. Só entra o que falta.
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}

/** Gravado: o resultado (exportado para o teste). */
export function Result({
  slug,
  data,
  imported,
  studentsHref,
  linksPlans,
  approvesBelts,
  onRestart,
}: {
  slug: string;
  /** A prévia que a pessoa confirmou. */
  data: ImportPreviewData;
  /** O que foi gravado. */
  imported: ImportCommitData;
  studentsHref: string;
  linksPlans: boolean;
  approvesBelts: boolean;
  onRestart: () => void;
}): ReactNode {
  const { counts } = imported;
  const [filter, setFilter] = useState<Filter>("all");
  const checks = useMemo(() => sheetChecks(data, imported, { done: true }), [data, imported]);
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
        title={importedText(counts)}
        description={countsSentence(counts, true)}
        action={<HighlightLink href={studentsHref}>Ver os alunos</HighlightLink>}
        beltinho={{
          pose: counts.toCreate + counts.completed > 0 ? "vitoria" : "duvida",
          decorative: true,
        }}
      />
      <ExampleNotice line={data.exampleLine} />
      <NextSteps
        slug={slug}
        data={data}
        imported={imported}
        linksPlans={linksPlans}
        approvesBelts={approvesBelts}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 rounded-full px-5"
          onClick={() => downloadCsv(rowsCsv(data, imported, true), IMPORT_RESULT_FILENAME)}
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
        {counts.toCreate > 0 ? (
          <Button asChild variant="ghost" className="h-11 rounded-full px-4">
            <Link href={`${studentsHref}/import/undo`}>
              <Undo2 aria-hidden />
              Desfazer a importação
            </Link>
          </Button>
        ) : null}
      </div>
      <SectionCard icon={<ListChecks />} title="Linha por linha">
        <RowList
          sheet={imported}
          data={data}
          checks={checks}
          filter={filter}
          onFilter={setFilter}
          done
        />
      </SectionCard>
    </div>
  );
}
