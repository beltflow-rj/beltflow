"use client";

import { LogOut, WifiOff } from "lucide-react";
import { useRef, useState } from "react";

import { confirmSignOut, signOutQuestion } from "@/components/classes/leave-guard";
import { rollStore } from "@/components/classes/roll-store";
import { forgetDevice } from "@/components/notices/device-memory";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deviceStorage } from "@/lib/whatsapp-opened";

/** Texto quando o aparelho sabe que está sem rede: o pedido nem sairia, e a sessão ficaria. `button`: o nome na tela. */
export const signOutOffline = (button: string) =>
  `Sem conexão: não foi possível sair. Conecte-se e toque em ${button} de novo.`;

const CLEARED = ["beltflow.roll-", "beltflow.batch-payments.", "beltflow.whatsapp-opened."];

/**
 * Apaga o que a chamada guardou nesta aba (id de aba e fila de marcações sem confirmação, com nomes
 * de alunos avulsos) e as marcas de "Registrar vários pagamentos", e, no aparelho (localStorage), as horas em que
 * as conversas do WhatsApp foram abertas: depois do "Sair", o próximo usuário do aparelho não lê nada do anterior
 * (SEC-AO-01). Só depois de a pessoa confirmar a saída: recusando, a fila continua e é enviada.
 */
export function clearRollStorage(storage: Storage | undefined = globalThis.sessionStorage) {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (CLEARED.some((prefix) => key?.startsWith(prefix))) keys.push(key!);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Armazenamento bloqueado (modo privado restrito): não há o que apagar.
  }
}

/**
 * "Sair": POST nativo para o Route Handler (recarrega a página e descarta a memória da aba). Com o
 * aparelho sem rede (navigator.onLine false), o pedido não sairia do navegador, a tela de erro do
 * navegador apareceria e a sessão continuaria no aparelho, com a pessoa achando que saiu: aqui o
 * envio para e a mensagem diz o que fazer. Com rede (ou sem saber), segue o POST de sempre. Com
 * marcação de chamada sem salvar, pergunta antes: a pergunta do navegador não aparece no iPhone, e
 * viria tarde, com a fila já apagada.
 */
export function SignOutForm({
  action,
  className,
  placement = "below",
  next,
  label,
}: {
  action: string;
  className?: string;
  /** Onde o aviso "sem conexão" aparece: abaixo do botão, ou acima (rodapé da barra lateral). */
  placement?: "below" | "above";
  /** Para onde o login leva depois (ex.: o convite do portal); o servidor confere o caminho. */
  next?: string;
  /** Outro nome para o botão, comprido, no meio de um cartão: o aviso fica embaixo dele, no lugar, e não por cima. */
  label?: string;
}) {
  const [offline, setOffline] = useState(false);
  const device = useRef<HTMLInputElement>(null);
  return (
    <form
      method="post"
      action={action}
      className={cn("relative", className)}
      onSubmit={(event) => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          event.preventDefault();
          setOffline(true);
          return;
        }
        setOffline(false);
        const question = signOutQuestion(rollStore.unsavedRolls());
        if (question && !window.confirm(question)) {
          event.preventDefault();
          return;
        }
        confirmSignOut();
        // Antes de apagar: a resposta de uma marcação no ar não pode guardar a fila de novo.
        rollStore.discardAll();
        clearRollStorage();
        clearRollStorage(deviceStorage() ?? undefined);
        // Os avisos deste aparelho são de quem está saindo (Sprint 20b): o servidor o desliga junto com a sessão.
        if (device.current) device.current.value = forgetDevice() ?? "";
      }}
    >
      <input ref={device} type="hidden" name="device" defaultValue="" />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Button
        type="submit"
        variant="outline"
        className="h-11 w-full justify-start gap-3 rounded-2xl px-3.5"
      >
        <LogOut className="size-5" aria-hidden />
        {label ?? "Sair"}
      </Button>
      {offline ? (
        <p
          role="alert"
          className={cn(
            "bg-card text-destructive border-destructive/40 flex items-start gap-1.5 rounded-lg border p-3 text-sm",
            // Solto, ele passava da beira do cartão, que corta o que sobra. `w-0`: a frase não alarga o botão.
            label
              ? "mt-2 w-0 min-w-full"
              : [
                  "absolute z-20 w-64 shadow-md",
                  placement === "above" ? "bottom-full left-0 mb-2" : "top-full right-0 mt-2",
                ],
          )}
        >
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          {signOutOffline(label ? `“${label}”` : "Sair")}
        </p>
      ) : null}
    </form>
  );
}
