import { z } from "zod";

import type { RollStorage } from "@/components/classes/roll-tab";
import { BATCH_MAX } from "@/lib/finance/batch-payments";
import { PAYMENT_METHODS } from "@/lib/validations/finance";

// O que "Registrar vários pagamentos" guarda na aba (sessionStorage), para sair da tela e voltar sem perder nada, como
// a chamada (roll-tab.ts). Só ids, data, forma e o número do envio sem resposta: nada de nome nem valor. Sem React
// (testado em tests/unit/finance-batch-draft.test.ts).

/** O "Sair" apaga tudo o que começa por "beltflow.batch-payments." (sign-out-form.tsx). */
const DRAFT_PREFIX = "beltflow.batch-payments.v1.";

/** Contado da última mudança na tela. */
export const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const draftSchema = z.object({
  paidOn: z.string(),
  method: z.enum(PAYMENT_METHODS),
  /** `version`: a última mudança da mensalidade que a tela conhecia. Outra no banco, e a marca não volta. */
  marks: z.array(z.object({ id: z.string(), version: z.string() })).max(BATCH_MAX),
  /** O envio que saiu com estas marcas e ainda não teve resposta. */
  requestId: z.string().nullable(),
});
const savedSchema = z.object({ savedAt: z.number(), draft: draftSchema });

export type BatchDraft = z.output<typeof draftSchema>;
/** De quem é: cada conta, em cada academia, tem o seu. */
export type DraftOwner = { userId: string; academyId: string };

const keyOf = ({ userId, academyId }: DraftOwner) => `${DRAFT_PREFIX}${userId}.${academyId}`;

function read(storage: RollStorage, key: string) {
  try {
    const saved = savedSchema.safeParse(JSON.parse(storage.getItem(key) ?? "null"));
    return saved.success ? saved.data : null;
  } catch {
    return null;
  }
}

/** Guarda o que está na tela, ou apaga, sem nada para guardar. Igual ao de antes, a hora dele não muda. */
export function saveDraft(
  storage: RollStorage | null,
  owner: DraftOwner,
  draft: BatchDraft,
  now = Date.now(),
): void {
  if (!storage) return;
  const key = keyOf(owner);
  try {
    if (!draft.paidOn && draft.marks.length === 0) return storage.removeItem(key);
    const before = read(storage, key);
    if (before && JSON.stringify(before.draft) === JSON.stringify(draftSchema.parse(draft))) return;
    storage.setItem(key, JSON.stringify({ savedAt: now, draft }));
  } catch {
    // Cota cheia ou modo privado: fica só na memória da página.
  }
}

/** O que esta conta deixou nesta academia, se ainda vale. O vencido, o estragado e o de outra conta saem da aba. */
export function loadDraft(
  storage: RollStorage | null,
  owner: DraftOwner,
  now = Date.now(),
): BatchDraft | null {
  if (!storage) return null;
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys)
      if (key?.startsWith(DRAFT_PREFIX) && !key.startsWith(`${DRAFT_PREFIX}${owner.userId}.`))
        storage.removeItem(key);
    const saved = read(storage, keyOf(owner));
    if (saved && now - saved.savedAt <= DRAFT_MAX_AGE_MS) return saved.draft;
    storage.removeItem(keyOf(owner));
  } catch {
    // Sem acesso ao armazenamento: nada guardado.
  }
  return null;
}
