"use client";

import { LoaderCircle, RotateCcw, Search, TriangleAlert, UserPlus } from "lucide-react";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import { EnrollStartField } from "@/components/classes/enroll-start-field";
import { FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { enrollStudentAction, searchEnrollmentCandidatesAction } from "@/features/classes/actions";
import type { EnrollmentCandidate } from "@/lib/classes/results";
import { SEARCH_QUERY_MAX, STUDENT_SEARCH_LIMIT, studentSearchTerm } from "@/lib/classes/search";
import {
  type ActionState,
  failedReadMessage,
  initialActionState,
  readAction,
  settleFormAction,
} from "@/lib/forms";
import { formatRegistration } from "@/lib/students/domain";

/** Espera depois da última tecla antes de buscar. */
const DEBOUNCE_MS = 300;

const SEARCH_FAILED = "Não foi possível buscar alunos. Tente de novo.";

type SearchState =
  | { status: "idle" }
  | { status: "done"; query: string; students: EnrollmentCandidate[] }
  | { status: "error"; query: string; message: string };

type Props = {
  slug: string;
  classId: string;
  /** Aviso de faixa etária da turma (ageRangeWarning) ou null quando a turma não tem faixa. */
  ageWarning: string | null;
  /**
   * "A partir de" (Sprint 10c): só para dono e admin, com o intervalo aceito. Sem ele (professor),
   * a matrícula vale a partir de hoje, como antes.
   */
  startRange?: { min: string; max: string } | null;
};

/**
 * "Matricular aluno" na página da turma: busca (com espera de 300 ms) entre os alunos que podem
 * treinar e ainda não estão na turma, e matricula com um toque. Fora da faixa etária só aparece o
 * aviso; a matrícula continua permitida (D-S3-6). O servidor confere tudo de novo.
 */
export function EnrollSearch({ slug, classId, ageWarning, startRange = null }: Props) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Número da última busca pedida: resposta de uma busca antiga é descartada.
  const latest = useRef(0);
  const [query, setQuery] = useState("");
  // Data escolhida em "A partir de": vale para cada "Matricular" da lista (hoje, por padrão).
  const [startsOn, setStartsOn] = useState(startRange?.max ?? "");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const [isSearching, startSearch] = useTransition();
  // A busca mais nova, para a matrícula decidir o que sobra dela quando termina.
  const latestSearch = useRef(search);
  useLayoutEffect(() => {
    latestSearch.current = search;
  });

  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    // Sem conexão, o erro fica aqui, e a busca continua na tela (settleFormAction).
    const result = await settleFormAction(() => enrollStudentAction(slug, prev, formData));
    if (result.status === "success") {
      // Quem acabou de entrar sai dos resultados (ele aparece na lista de matriculados). Se era o
      // último da busca (busca pela matrícula, por exemplo), a busca recomeça vazia: "Nenhum
      // aluno encontrado" logo abaixo de "Aluno matriculado na turma." diria o contrário.
      const enrolledId = formData.get("studentId");
      const current = latestSearch.current;
      const remaining =
        current.status === "done" ? current.students.filter((s) => s.id !== enrolledId) : [];
      startTransition(() => {
        if (current.status === "done" && remaining.length === 0) {
          clearTimeout(timer.current);
          latest.current += 1;
          setQuery("");
          setSearch({ status: "idle" });
          return;
        }
        setSearch((now) =>
          now.status === "done"
            ? { ...now, students: now.students.filter((s) => s.id !== enrolledId) }
            : now,
        );
      });
    }
    return result;
  }, initialActionState);

  // Depois de matricular, a linha do aluno some: o foco volta para a busca, pronta para o próximo.
  useEffect(() => {
    if (state.status === "success") focusReply(inputRef.current);
  }, [state]);

  useEffect(() => {
    const pending = timer;
    return () => clearTimeout(pending.current);
  }, []);

  function runSearch(value: string) {
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    startSearch(async () => {
      let next: SearchState;
      try {
        const result = await readAction(() =>
          searchEnrollmentCandidatesAction(slug, classId, value),
        );
        next = result.ok
          ? { status: "done", query: value, students: result.students }
          : { status: "error", query: value, message: result.error };
      } catch (error) {
        next = {
          status: "error",
          query: value,
          message: failedReadMessage(error, SEARCH_FAILED),
        };
      }
      if (ticket !== latest.current) return;
      startSearch(() => setSearch(next));
    });
  }

  function handleChange(value: string) {
    setQuery(value);
    clearTimeout(timer.current);
    if (!studentSearchTerm(value)) {
      // Nada para buscar: descarta a busca em andamento e volta para a dica.
      latest.current += 1;
      setSearch({ status: "idle" });
      return;
    }
    timer.current = setTimeout(() => runSearch(value), DEBOUNCE_MS);
  }

  const term = studentSearchTerm(query);
  const tooShort = query.trim() !== "" && !term;
  const students = search.status === "done" ? search.students : [];

  return (
    <div className="grid gap-4">
      <form
        role="search"
        className="grid gap-1.5"
        onSubmit={(event) => {
          // Enter busca na hora, sem esperar a pausa na digitação.
          event.preventDefault();
          if (term) runSearch(query);
        }}
      >
        <Label htmlFor={inputId}>Buscar aluno</Label>
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            ref={inputRef}
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => handleChange(event.target.value)}
            placeholder="Nome ou matrícula"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={SEARCH_QUERY_MAX}
            aria-describedby={hintId}
            className="h-11 pl-9"
          />
        </div>
        <p id={hintId} className="text-muted-foreground text-xs">
          Aparecem alunos experimentais, ativos ou afastados que ainda não estão na turma.
        </p>
      </form>

      {startRange ? (
        <EnrollStartField
          min={startRange.min}
          max={startRange.max}
          value={startsOn}
          onChange={setStartsOn}
          appliesToList
        />
      ) : null}

      <FormMessage state={state} />

      <div aria-live="polite" className="text-sm empty:hidden">
        {isSearching && term ? (
          <p className="text-muted-foreground flex items-center gap-2">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Buscando…
          </p>
        ) : tooShort ? (
          <p className="text-muted-foreground">
            Digite pelo menos 2 letras ou o número da matrícula.
          </p>
        ) : search.status === "done" && term ? (
          search.students.length === 0 ? (
            <p className="text-muted-foreground">
              Nenhum aluno encontrado para &ldquo;{search.query.trim()}&rdquo;.
            </p>
          ) : search.students.length >= STUDENT_SEARCH_LIMIT ? (
            <p className="text-muted-foreground">
              Mostrando os {STUDENT_SEARCH_LIMIT} primeiros. Digite mais do nome para achar outros.
            </p>
          ) : null
        ) : null}
      </div>

      {search.status === "error" && term && !isSearching ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-destructive flex items-start gap-2 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {search.message}
          </p>
          <Button type="button" variant="outline" className="h-11" onClick={() => runSearch(query)}>
            <RotateCcw aria-hidden />
            Tentar de novo
          </Button>
        </div>
      ) : null}

      {students.length > 0 && term ? (
        <ul className="grid min-w-0 divide-y rounded-lg border">
          {students.map((s) => (
            <li
              key={s.id}
              className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3"
            >
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-semibold">{s.fullName}</p>
                <p className="text-muted-foreground text-sm tabular-nums">
                  Matrícula {formatRegistration(s.registrationNumber)},{" "}
                  {s.age === 1 ? "1 ano" : `${s.age} anos`}
                </p>
                {s.outOfAgeRange && ageWarning ? (
                  <p id={`${hintId}-${s.id}`} className="mt-1 flex items-start gap-1.5 text-sm">
                    <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>{ageWarning}</span>
                  </p>
                ) : null}
              </div>
              <form action={formAction}>
                <input type="hidden" name="classId" value={classId} />
                <input type="hidden" name="studentId" value={s.id} />
                {startRange ? (
                  <>
                    <input type="hidden" name="startsOn" value={startsOn} />
                    <input type="hidden" name="startsOnToday" value={startRange.max} />
                  </>
                ) : null}
                {/* O aviso de faixa etária é lido junto com o botão (só aviso: matricular continua liberado). */}
                <SubmitButton
                  variant="outline"
                  pendingLabel="Matriculando…"
                  aria-label={`Matricular ${s.fullName}`}
                  aria-describedby={s.outOfAgeRange && ageWarning ? `${hintId}-${s.id}` : undefined}
                >
                  <UserPlus aria-hidden />
                  Matricular
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
