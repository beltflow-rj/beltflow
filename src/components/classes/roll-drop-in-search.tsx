"use client";

import { Clock, UserPlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { MinorBadge } from "@/components/classes/roll-badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchDropInCandidatesAction } from "@/features/attendance/actions";
import type { DropInCandidate } from "@/lib/classes/results";
import { SEARCH_QUERY_MAX, studentSearchTerm } from "@/lib/classes/search";
import { failedReadMessage } from "@/lib/forms";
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
 * num resultado inclui o aluno como presente (o banco marca como avulso). Respostas de buscas
 * antigas são descartadas: vale sempre a do texto mais recente. Com `blockedReason` (uma marcação
 * no ar depois do tempo-limite), a busca não sai: ela esperaria na fila de Server Actions do Next
 * atrás da marcação, em "Buscando…" sem fim, e o motivo aparece no lugar.
 */
export function RollDropInSearch({
  slug,
  sessionId,
  exclude,
  disabled,
  blockedReason = null,
  onAdd,
}: {
  slug: string;
  sessionId: string;
  /** Quem já está na chamada (some dos resultados). */
  exclude: ReadonlySet<string>;
  disabled: boolean;
  /** Por que a busca espera agora (null: pode buscar). */
  blockedReason?: string | null;
  onAdd: (student: DropInCandidate) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const inputId = useId();
  const hintId = useId();

  // Ao sair da tela, a busca que ainda ia sair não sai mais.
  useEffect(() => {
    const pending = timer;
    return () => clearTimeout(pending.current);
  }, []);

  function cancelSearch() {
    clearTimeout(timer.current);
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

  function onQueryChange(value: string) {
    setQuery(value);
    cancelSearch();
    const current = sequence.current;
    if (blockedReason || !studentSearchTerm(value)) {
      setSearch({ status: "idle" });
      return;
    }
    setSearch({ status: "loading" });
    timer.current = setTimeout(async () => {
      let next: SearchState;
      try {
        const result = await searchDropInCandidatesAction(slug, sessionId, value);
        next = result.ok
          ? { status: "done", students: result.students }
          : { status: "error", message: result.error };
      } catch (error) {
        next = { status: "error", message: failedReadMessage(error, SEARCH_FAILED) };
      }
      // Uma busca mais nova já saiu: esta resposta não vale mais.
      if (sequence.current === current) setSearch(next);
    }, SEARCH_DEBOUNCE_MS);
  }

  function add(student: DropInCandidate) {
    onAdd(student);
    // O botão tocado some da lista: o foco volta para a busca, pronto para o próximo.
    inputRef.current?.focus();
  }

  const blocked = blockedReason !== null && blockedReason !== "";
  const visible =
    search.status === "done" && !blocked ? search.students.filter((s) => !exclude.has(s.id)) : [];
  // Bloqueada, a busca não mostra "Buscando…" de um pedido que espera na fila do Next: o motivo
  // aparece no lugar da dica do campo.
  const status = blocked ? "" : searchStatusText(search, visible.length);

  return (
    <div className="grid gap-3">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={blocked && !open ? hintId : undefined}
        disabled={blocked && !open}
        onClick={toggle}
      >
        {open ? <X aria-hidden /> : <UserPlus aria-hidden />}
        {open ? "Fechar busca de avulso" : "Incluir avulso"}
      </Button>
      {blocked && !open ? (
        <p id={hintId} className="text-muted-foreground flex items-start gap-1.5 text-sm">
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {blockedReason}
        </p>
      ) : null}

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
              maxLength={SEARCH_QUERY_MAX}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Nome ou matrícula"
              aria-describedby={hintId}
              disabled={blocked}
              className="h-11"
            />
            <p id={hintId} className="text-muted-foreground text-xs">
              {blocked
                ? blockedReason
                : "Quem é da turma já está na lista. O avulso entra como presente."}
            </p>
          </div>

          {/* Sempre na árvore de acessibilidade (sr-only quando vazio): o leitor de tela anuncia a mudança. */}
          <p role="status" className={cn("text-muted-foreground text-sm", !status && "sr-only")}>
            {status}
          </p>

          {visible.length > 0 ? (
            <ul className="divide-y rounded-lg border">
              {visible.map((student) => (
                <li key={student.id}>
                  <button
                    type="button"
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
