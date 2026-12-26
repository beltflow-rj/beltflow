import { z } from "zod";

import type { RollStorage } from "@/components/classes/roll-tab";

// O que foi aberto no WhatsApp neste aparelho, em "Vence em breve" e "Ainda não vieram", para ninguém avisar duas vezes
// depois de parar no meio. Só o id da linha e a hora: nada de nome, telefone nem texto. Fica no aparelho (localStorage),
// porque o WhatsApp do celular pode derrubar a aba. O app sabe que abriu, e não que a mensagem saiu. Sem React (testado
// em tests/unit/whatsapp-opened.test.ts).

/** O "Sair" apaga tudo o que começa por "beltflow.whatsapp-opened." (sign-out-form.tsx). */
const OPENED_PREFIX = "beltflow.whatsapp-opened.v1.";
export const OPENED_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** De quem é: cada conta, em cada academia, tem o seu. */
export type OpenedOwner = { userId: string; academyId: string };
const savedSchema = z.record(z.string(), z.number());
type Saved = z.output<typeof savedSchema>;

const keyOf = ({ userId, academyId }: OpenedOwner) => `${OPENED_PREFIX}${userId}.${academyId}`;

/** O localStorage, ou null: no servidor, ou bloqueado (modo privado restrito). */
export function deviceStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const fresh = (at: number, now: number) => at <= now && now - at < OPENED_MAX_AGE_MS;

function read(storage: RollStorage, key: string, now: number): Saved {
  try {
    const saved = savedSchema.safeParse(JSON.parse(storage.getItem(key) ?? "{}"));
    if (!saved.success) return {};
    return Object.fromEntries(Object.entries(saved.data).filter(([, at]) => fresh(at, now)));
  } catch {
    return {};
  }
}

/** Tira do aparelho o vencido desta conta e tudo o que é de outra. */
export function sweepOpened(storage: RollStorage | null, owner: OpenedOwner, now = Date.now()) {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) {
      if (!key?.startsWith(OPENED_PREFIX)) continue;
      const left = key.startsWith(`${OPENED_PREFIX}${owner.userId}.`)
        ? read(storage, key, now)
        : {};
      if (Object.keys(left).length === 0) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(left));
    }
  } catch {
    // Sem acesso ao armazenamento: nada guardado.
  }
}

/** Guarda que a conversa desta linha foi aberta agora. */
export function markOpened(
  storage: RollStorage | null,
  owner: OpenedOwner,
  id: string,
  now = Date.now(),
) {
  if (!storage) return;
  try {
    const saved = { ...read(storage, keyOf(owner), now), [id]: now };
    storage.setItem(keyOf(owner), JSON.stringify(saved));
  } catch {
    // Cota cheia ou modo privado: a linha só não diz a hora.
  }
}

/** "Aberto hoje às 10:32", ou "Aberto ontem às 22:10", no relógio do aparelho; null: não foi, ou já passou de 24 h. */
export function openedText(
  storage: RollStorage | null,
  owner: OpenedOwner,
  id: string,
  now = Date.now(),
): string | null {
  const at = storage && read(storage, keyOf(owner), now)[id];
  if (!at) return null;
  const when = new Date(at);
  const day = when.toDateString() === new Date(now).toDateString() ? "hoje" : "ontem";
  const time = when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `Aberto ${day} às ${time}`;
}
