"use client";

import { RotateCcw, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { MinorBadge } from "@/components/classes/roll-badges";
import { searchDropIns } from "@/components/classes/roll-send";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DropInCandidate } from "@/lib/classes/results";
import { SEARCH_QUERY_MAX, studentSearchTerm } from "@/lib/classes/search";
import { formatRegistration } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

/** Espera depois da última tecla antes de buscar. */
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_FAILED = "Não foi possível buscar alunos. Tente de novo.";

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; students: DropInCandidate[] }
  | { status: "error"; message: string };

/** O que a busca diz embaixo do campo (`visible`: resultados que ainda não estão na chamada). */
export function searchStatusText(search: SearchState, visible: number): string {
  switch (search.status) {
    case "idle":
      return "";
    case "loading":
      return "Buscando…";
    case "error":
      return search.message;
    case "done":
      if (visible > 0)
        return visible === 1 ? "1 aluno encontrado." : `${visible} alunos encontrados.`;
      return search.students.length > 0
        ? "Os alunos encontrados já estão na chamada."
        : "Nenhum aluno encontrado fora da lista. Veja se ele já está na turma ou em Afastados. Aluno inativo não aparece aqui: o dono ou um administrador pode ativar na ficha dele.";
  }
}

/**
 * "Incluir avulso": busca (com espera de 300 ms) quem pode treinar e não está na chamada. Tocar
 * num resultado inclui o aluno como presente (o banco marca como avulso). A busca nova corta a
 * anterior: vale sempre a do texto mais recente. A que caiu sai de novo com "Tentar de novo", com a tecla
 * Buscar do teclado ou sozinha, quando a conexão volta.
 */
export function RollDropInSearch({
  slug,
  sessionId,
  exclude,
  disabled,
  registerHref,
  onAdd,
}: {
  slug: string;
  sessionId: string;
  /** Quem já está na chamada (some dos resultados). */
  exclude: ReadonlySet<string>;
  disabled: boolean;
  /** Novo aluno, já como experimental, para quem pode cadastrar; null para os outros. */
  registerHref: string | null;
  onAdd: (student: DropInCandidate) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sent = useRef<AbortController | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const inputId = useId();
  const hintId = useId();

  // Ao sair da tela, a busca que ainda ia sair não sai mais, e a que está no ar é cortada.
  useEffect(() => {
    const [pending, request] = [timer, sent];
    return () => {
      clearTimeout(pending.current);
      request.current?.abort();
    };
  }, []);

  function cancelSearch() {
    clearTimeout(timer.current);
    sent.current?.abort();
    sequence.current += 1;
  }

  function toggle() {
    if (open) {
      cancelSearch();
      flushSync(() => {
        setOpen(false);
        setQuery("");
        setSearch({ status: "idle" });
      });
      triggerRef.current?.focus();
      return;
    }
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
  }

  function runSearch(value: string, delay = 0) {
    cancelSearch();
    const current = sequence.current;
    if (!studentSearchTerm(value)) {
      setSearch({ status: "idle" });
      return;
    }
    setSearch({ status: "loading" });
    timer.current = setTimeout(async () => {
      let next: SearchState;
      sent.current = new AbortController();
      try {
        const result = await searchDropIns(slug, sessionId, value, sent.current);
        next = result.ok
          ? { status: "done", students: result.students }
          : { status: "error", message: result.error };
      } catch {
        next = { status: "error", message: SEARCH_FAILED };
      }
      // Uma busca mais nova já saiu: esta resposta não vale mais.
      if (sequence.current === current) setSearch(next);
    }, delay);
  }

  function onQueryChange(value: string) {
    setQuery(value);
    runSearch(value, SEARCH_DEBOUNCE_MS);
  }

  /** O botão sai da tela enquanto a busca anda: o foco fica no campo. */
  function retry() {
    runSearch(query);
    inputRef.current?.focus();
  }

  const failed = search.status === "error";
  const again = useEffectEvent(() => runSearch(query));
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);

  function add(student: DropInCandidate) {
    onAdd(student);
    // O botão tocado some da lista: o foco volta para a busca, pronto para o próximo.
    inputRef.current?.focus();
  }

  const visible = search.status === "done" ? search.students.filter((s) => !exclude.has(s.id)) : [];
  const status = searchStatusText(search, visible.length);
  // Só com a busca vazia: quem já está na chamada, ou apareceu nos resultados, não é aluno novo.
  const unknown = search.status === "done" && search.students.length === 0;

  return (
    <div className="grid gap-3">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
      >
        {open ? <X aria-hidden /> : <UserPlus aria-hidden />}
        {open ? "Fechar busca de avulso" : "Incluir avulso"}
      </Button>

      {open ? (
        <div id={panelId} className="bg-card grid gap-3 rounded-xl border p-4">
          <div className="grid gap-1.5">
            <Label htmlFor={inputId}>Buscar aluno para incluir como avulso</Label>
            <Input
              ref={inputRef}
              id={inputId}
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              // A tecla Buscar do teclado do celular.
              onKeyDown={(event) => {
                if (event.key === "Enter") runSearch(query);
              }}
              maxLength={SEARCH_QUERY_MAX}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Nome ou matrícula"
              aria-describedby={hintId}
              className="h-11"
            />
            <p id={hintId} className="text-muted-foreground text-xs">
              Quem é da turma já está na lista. O avulso entra como presente.
            </p>
          </div>

          {/* Sempre na árvore de acessibilidade (sr-only quando vazio): o leitor de tela anuncia a mudança. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p role="status" className={cn("text-muted-foreground text-sm", !status && "sr-only")}>
              {status}
            </p>
            {unknown && registerHref ? (
              <p className="text-sm">
                Primeira vez?{" "}
                <Link
                  href={registerHref}
                  className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 items-center rounded-full font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
                >
                  Cadastrar como experimental
                </Link>
              </p>
            ) : null}
            {failed ? (
              <Button type="button" variant="outline" className="h-11 px-4" onClick={retry}>
                <RotateCcw aria-hidden />
                Tentar de novo
              </Button>
            ) : null}
          </div>

          {visible.length > 0 ? (
            <ul className="divide-y rounded-lg border">
              {visible.map((student) => (
                <li key={student.id}>
                  <button
                    type="button"
                    data-marks
                    disabled={disabled}
                    onClick={() => add(student)}
                    className="hover:bg-muted flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">{student.fullName}</span>
                      <span className="text-muted-foreground block text-sm tabular-nums">
                        Matrícula {formatRegistration(student.registrationNumber)}
                      </span>
                    </span>
                    {student.minor ? <MinorBadge /> : null}
                    <span className="text-primary inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold">
                      <UserPlus className="size-4" aria-hidden />
                      Incluir
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
