"use client";

import { CircleAlert, CircleCheck, Download, History, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { EXPORT_LIMIT_MS } from "@/lib/answer-limit";
import { NETWORK_ERROR } from "@/lib/errors";
import { EXPORT_FETCH_HEADER, exportFetchError } from "@/lib/export/academy";

type Last = { kind: "none" } | { kind: "failed" } | { kind: "done"; when: string; by: string };

type Status =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "done" }
  | { kind: "error"; message: string; signIn?: boolean };

/** O nome do arquivo do Content-Disposition (o da rota: beltflow-<slug>-<aaaa-mm-dd>.zip). */
function fileNameFrom(header: string | null): string {
  const match = /filename="([^"]+)"/.exec(header ?? "");
  return match?.[1] ?? "beltflow-dados.zip";
}

/**
 * "Baixar os dados" (Sprint 10a, rodada de correções UX-M4 e UX-B8). Com JavaScript, baixa por
 * `fetch`: o botão fica em "Gerando o arquivo…" e travado até o arquivo chegar, depois a página diz
 * "Arquivo baixado" e mostra a última exportação sem recarregar (router.refresh). Sem JavaScript, o
 * formulário POST comum para a rota continua funcionando (o erro volta como `?erro=`). O aviso do
 * `?erro=` some da URL depois de mostrado: recarregar não traz o mesmo aviso de novo.
 */
export function ExportDownload({
  action,
  last,
  initialError,
}: {
  action: string;
  last: Last;
  /** A mensagem do `?erro=` (já em português, da lista fechada da rota), ou null. */
  initialError: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<Status>(
    initialError ? { kind: "error", message: initialError } : { kind: "idle" },
  );
  const messageRef = useRef<HTMLParagraphElement>(null);

  // Só a resposta de um envio leva o foco, e não o aviso com que a página abre. Num efeito, a mensagem já está na tela:
  // no requestAnimationFrame logo depois do setStatus ela às vezes ainda não estava, quase sempre no Safari.
  const seen = useRef(status);
  useEffect(() => {
    if (seen.current === status) return;
    seen.current = status;
    if (status.kind !== "pending") focusReply(messageRef.current);
  }, [status]);

  // Mostrado o aviso da URL, o parâmetro sai dela.
  useEffect(() => {
    if (initialError && window.location.search.includes("erro="))
      window.history.replaceState(null, "", pathname); // null: ver done-notice.tsx
  }, [initialError, pathname]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status.kind === "pending") return;
    setStatus({ kind: "pending" });
    let next: Status;
    try {
      const response = await fetch(action, {
        method: "POST",
        headers: { [EXPORT_FETCH_HEADER]: "fetch" },
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(EXPORT_LIMIT_MS),
      });
      const type = response.headers.get("Content-Type") ?? "";
      if (response.ok && type.startsWith("application/zip")) {
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileNameFrom(response.headers.get("Content-Disposition"));
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        next = { kind: "done" };
        // A última exportação (data e autor) vem do servidor de novo.
        router.refresh();
      } else {
        const body: unknown = await response.json().catch(() => null);
        next = { kind: "error", ...exportFetchError(response, body) };
      }
    } catch {
      next = { kind: "error", message: NETWORK_ERROR };
    }
    setStatus(next);
  };

  const pending = status.kind === "pending";
  return (
    <div className="grid gap-5">
      <div className="flex items-start gap-2.5 text-sm" data-last-export>
        <History className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
        {last.kind === "done" ? (
          <p className="text-pretty">
            Última exportação em <span className="font-semibold">{last.when}</span>, por{" "}
            <span className="font-semibold">{last.by}</span>.
          </p>
        ) : last.kind === "none" ? (
          <p className="text-muted-foreground">Os dados ainda não foram exportados.</p>
        ) : (
          <p className="text-muted-foreground">
            Não foi possível carregar a última exportação agora.
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-xs text-pretty">
        O arquivo tem dados pessoais de alunos e responsáveis. Guarde em lugar seguro e não mande
        por grupos de mensagem.
      </p>
      {status.kind === "error" ? (
        <p
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          data-export-error
          className="border-destructive/40 text-destructive flex items-start gap-2 rounded-2xl border p-3 pl-4 text-sm font-semibold outline-none"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 text-pretty">
            {status.message}
            {status.signIn ? (
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="focus-visible:ring-ring/50 flex min-h-11 w-fit items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
              >
                Entrar de novo
              </Link>
            ) : null}
          </span>
        </p>
      ) : status.kind === "done" ? (
        <p
          ref={messageRef}
          tabIndex={-1}
          role="status"
          data-export-done
          className="border-success/40 text-success flex items-start gap-2 rounded-2xl border p-3 pl-4 text-sm font-semibold outline-none"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 text-pretty">
            Arquivo baixado. Confira a pasta Downloads do aparelho.
          </span>
        </p>
      ) : null}
      {/* Sem JavaScript, o POST nativo baixa o .zip e fica nesta página. Funciona na academia
          suspensa (nada é gravado na academia, só o registro da exportação). */}
      <form method="post" action={action} onSubmit={submit}>
        <Button
          type="submit"
          variant="action"
          disabled={pending}
          aria-disabled={pending}
          aria-busy={pending}
          className="w-full sm:w-fit"
        >
          {pending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              Gerando o arquivo…
            </>
          ) : (
            <>
              Baixar os dados
              <Download aria-hidden />
            </>
          )}
        </Button>
      </form>
    </div>
  );
}
