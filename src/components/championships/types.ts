import type { ChampionshipStatus, Organizer } from "@/lib/championships/domain";
import type { Championship, CompetitionEntry } from "@/lib/data/championships";
import type { ActionState } from "@/lib/forms";
import type { BeltColor } from "@/lib/students/domain";

// O que as telas dos Campeonatos recebem. As páginas montam estes objetos a partir do DAL
// (src/lib/data/championships.ts e src/lib/data/portal.ts): os componentes não leem o banco nem
// conhecem as RPCs.

/** Ação de formulário já com o slug (e os ids) no bind, como as outras telas do app. */
export type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** Um evento na lista e no cabeçalho da ficha (o tipo do DAL). */
export type ChampionshipCardData = Championship;

/** Uma inscrição de aluno no evento, com o resultado (o tipo do DAL). */
export type EntryRowData = CompetitionEntry;

/** Os valores do formulário do evento (novo: tudo vazio). */
export type ChampionshipFormDefaults = {
  name: string;
  organizer: Organizer | "";
  organizerState: string;
  city: string;
  state: string;
  startsOn: string;
  endsOn: string;
  registrationDeadline: string;
  officialUrl: string;
  status: ChampionshipStatus | "";
  notes: string;
};

export const EMPTY_CHAMPIONSHIP_DEFAULTS: ChampionshipFormDefaults = {
  name: "",
  organizer: "",
  organizerState: "",
  city: "",
  state: "",
  startsOn: "",
  endsOn: "",
  registrationDeadline: "",
  officialUrl: "https://",
  status: "announced",
  notes: "",
};

/** Um aluno para escolher na inscrição (só id, nome e a faixa atual, se houver). */
export type StudentOption = { id: string; fullName: string; belt: BeltColor | null };

/** Os valores do formulário a partir de um evento salvo (o fim igual ao início fica em branco). */
export function toChampionshipDefaults(c: {
  name: string;
  organizer: Organizer;
  organizerState: string | null;
  city: string | null;
  state: string | null;
  startsOn: string;
  endsOn: string;
  registrationDeadline: string | null;
  officialUrl: string | null;
  status: ChampionshipStatus;
  notes: string | null;
}): ChampionshipFormDefaults {
  return {
    name: c.name,
    organizer: c.organizer,
    organizerState: c.organizerState ?? "",
    city: c.city ?? "",
    state: c.state ?? "",
    startsOn: c.startsOn,
    endsOn: c.endsOn === c.startsOn ? "" : c.endsOn,
    registrationDeadline: c.registrationDeadline ?? "",
    officialUrl: c.officialUrl ?? "https://",
    status: c.status,
    notes: c.notes ?? "",
  };
}

/**
 * Chave do formulário que muda a cada resposta com erro: o React 19 limpa o formulário depois da
 * ação, e os seletores não voltam sozinhos para o `defaultValue` novo. Remontar devolve o que a
 * pessoa escolheu (os `values` da resposta).
 */
export function formKey(state: {
  status: string;
  values?: Record<string, string>;
  message?: string;
}) {
  return state.status === "error"
    ? `error:${state.message ?? ""}:${JSON.stringify(state.values ?? null)}`
    : state.status;
}
