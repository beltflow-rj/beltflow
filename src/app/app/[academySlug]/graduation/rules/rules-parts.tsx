import { Info } from "lucide-react";
import type { ReactNode } from "react";

import {
  KIDS_SUGGESTION_LABELS,
  KIDS_SUGGESTIONS,
  kidsSuggestionFor,
  suggestionText,
  usesItem14,
} from "@/lib/graduation/ibjjf-suggestions";
import type { BeltColor, OfficialBeltRule } from "@/lib/graduation/official-rules";
import {
  officialDegreesText,
  officialMinAgeText,
  officialMinTimeText,
} from "@/lib/graduation/rules-form";

// Partes da tela de critérios usadas pela leitura (servidor) e pelo formulário (cliente). Sem
// estado: só exibem.

export const TRACK_LABELS = { kids: "Infantil", adults: "Adulto" } as const;

/** O título de cada trilha: "trilha" pede o feminino, e a aba diz "Adulto". */
export const TRACK_TITLES = { kids: "Trilha infantil", adults: "Trilha adulta" } as const;

export const TRACK_INTRO = {
  kids: "Até 15 anos, pela idade no ano. Aos 16, o aluno passa para a trilha adulta.",
  adults: "A partir de 16 anos, pela idade no ano.",
} as const;

export const NOT_REVIEWED_TEXT =
  "Padrão baseado no Sistema de Graduação da IBJJF (v3.3, jun/2026), com escolhas do BeltFlow marcadas. A confirmar pelo mestre.";

/** Marca das escolhas do BeltFlow: ícone + texto. */
export function BeltFlowChoice({ children = "escolha do BeltFlow" }: { children?: ReactNode }) {
  return (
    <span className="text-info inline-flex items-center gap-1 text-xs font-semibold">
      <Info className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

/** Aviso da trilha ainda não revisada pelo mestre. */
export function NotReviewedNotice({ canEdit }: { canEdit: boolean }) {
  return (
    <div
      role="status"
      className="bg-info-soft flex items-start gap-3 rounded-2xl px-4 py-3 text-sm sm:px-5"
    >
      {/* O mesmo ícone do aviso na tela Graduação. */}
      <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {NOT_REVIEWED_TEXT}
        {canEdit ? " Ao salvar os critérios, a trilha conta como revisada." : null}
      </p>
    </div>
  );
}

/** Regra oficial da faixa, só para leitura. */
export function OfficialRuleList({ rule }: { rule: OfficialBeltRule }) {
  return (
    <div className="bg-muted/70 grid gap-2 rounded-2xl p-4">
      <p className="text-sm font-semibold">Regra da IBJJF (não muda)</p>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">Idade mínima para receber esta faixa</dt>
          <dd>{officialMinAgeText(rule)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tempo mínimo nesta faixa antes da próxima</dt>
          <dd>{officialMinTimeText(rule)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Graus</dt>
          <dd>{officialDegreesText(rule)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Sugestão oficial opcional de uma faixa infantil (o item 1.4 na branca e na cinza e branca). */
export function KidsSuggestionNote({ belt }: { belt: BeltColor }) {
  if (usesItem14(belt)) {
    return (
      <div className="grid gap-1 text-sm">
        <p className="font-semibold">Sugestão da IBJJF (item 1.4)</p>
        <p className="text-muted-foreground">
          {suggestionText(kidsSuggestionFor(belt, "quarterly"))}
        </p>
        <BeltFlowChoice>os 5 graus são escolha do BeltFlow</BeltFlowChoice>
      </div>
    );
  }
  return (
    <div className="grid gap-1 text-sm">
      <p className="font-semibold">Sugestão da IBJJF</p>
      <ul className="text-muted-foreground grid gap-0.5">
        {KIDS_SUGGESTIONS.map((system) => (
          <li key={system}>
            <span className="capitalize">{KIDS_SUGGESTION_LABELS[system]}</span>:{" "}
            {suggestionText(kidsSuggestionFor(belt, system))}
          </li>
        ))}
        <li>Mensal: 11 graus, 1 mês entre graus, 12 meses na faixa. Não disponível no BeltFlow.</li>
      </ul>
    </div>
  );
}
