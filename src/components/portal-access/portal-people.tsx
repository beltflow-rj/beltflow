"use client";

import {
  ChevronDown,
  CircleCheck,
  CircleMinus,
  Clock,
  Link2,
  type LucideIcon,
  MailPlus,
  MailX,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
  UserRound,
  UserRoundX,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useEffect, useId, useRef, useState } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { RowResults, useReportRow } from "@/components/app/row-results";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import type { PortalNewLink } from "@/features/portal/actions";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";
import {
  type PortalCard,
  portalFixLink,
  type PortalGroup,
  portalGroup,
  portalPersonAnchor,
  type PortalSituation,
  sameRelationship,
  verifyQuestions,
} from "@/lib/students/portal-people";
import { cn } from "@/lib/utils";

import { ConfirmAction } from "./confirm-action";
import { CopyMessageButton, InviteReady } from "./invite-ready";
import { verifyGuardianQuestion } from "./view";

// Sprint 16 — Alunos → Convidar para o portal: um cartão por pessoa e um passo de cada vez (conferir, criar o convite,
// mandar). Nada sai sozinho: o WhatsApp abre com o texto pronto, e quem manda é a pessoa.

type PersonAction = (
  prev: ActionState<unknown>,
  formData: FormData,
) => Promise<ActionState<PortalNewLink>>;

/** As ações do servidor, já com a academia no bind. O campo `op` do formulário escolhe uma. */
export type PortalPeopleActions = Record<"verify" | "create" | "replace", PersonAction>;

type Shared = {
  slug: string;
  /** Esta tela, na turma escolhida: quem sai para preencher um e-mail volta para ela. */
  back: string;
  actions: PortalPeopleActions;
};

/** `round` muda a cada resposta e fecha a pergunta aberta: depois de uma recusa, ela é lida de novo. */
type CardState = ActionState<PortalNewLink> & { round: number };

const PILLS: Record<PortalSituation, [StatusTone, LucideIcon]> = {
  waiting: ["paused", ShieldQuestion],
  unverified: ["paused", ShieldQuestion],
  ready: ["inactive", CircleMinus],
  expired: ["paused", Clock],
  open: ["info", Link2],
  in: ["active", CircleCheck],
  no_email: ["paused", MailX],
  same_email: ["paused", TriangleAlert],
  no_guardian: ["paused", UserRoundX],
  inactive: ["paused", UserRoundX],
  self: ["info", UserRound],
};

/** No celular, o botão toma a largura do cartão; um nome comprido quebra a linha. */
const WIDE = "h-auto min-h-11 w-full py-2 wrap-anywhere whitespace-normal sm:w-fit";
const PRIMARY = "bg-brand text-primary-foreground dark:hover:bg-brand/85 hover:bg-(--navy-deep)";
const TEXT_LINK =
  "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

/**
 * A última lista que carregou; null se nenhuma carregou. Uma atualização que falha chega sem lista, e os cartões ficam:
 * um deles pode ter o link que não aparece de novo.
 */
function useLastLoaded<T extends PortalCard>(cards: T[] | null): T[] | null {
  const [last, setLast] = useState(cards);
  if (cards !== null && cards !== last) setLast(cards);
  return cards ?? last;
}

function Who({ card, children }: { card: PortalCard; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-x-3">
      <InitialsAvatar name={card.name} className="size-11" />
      <div className="grid min-w-0 gap-1.5">
        <div className="grid gap-0.5">
          <p className="text-[0.9375rem] font-bold wrap-anywhere">{card.name}</p>
          {card.relation.map((line) => (
            <p key={line} className="text-muted-foreground text-sm wrap-anywhere">
              {line}
            </p>
          ))}
          {card.email ? <p className="text-sm wrap-anywhere">{card.email}</p> : null}
        </div>
        {children}
      </div>
    </div>
  );
}

function PersonCard({
  card,
  slug,
  back,
  actions,
  onAct,
}: Shared & { card: PortalCard; onAct?: () => void }) {
  const report = useReportRow();
  const [state, dispatch] = useActionState<CardState, FormData>(
    async (prev, formData) => {
      const action = actions[formData.get("op") as keyof PortalPeopleActions];
      const next = await settleFormAction(() => action(initialActionState, formData));
      report(card.key, next);
      return { ...next, round: prev.round + 1 };
    },
    { status: "idle", round: 0 },
  );
  const item = useRef<HTMLLIElement>(null);
  const result = useRef<HTMLDivElement>(null);

  // O botão que a pessoa tocou some depois do sucesso: o foco segue para o resultado, a menos que ela já esteja em outro
  // cartão. Na recusa, quem cuida é o FormMessage.
  useEffect(() => {
    if (state.status !== "success") return;
    const active = document.activeElement;
    if (!active || active === document.body || item.current?.contains(active))
      result.current?.focus();
  }, [state]);

  const { situation } = card;
  const created = state.data;
  // O link só existe aqui, e vale enquanto o convite aberto é o dele. "ready" e "expired" são a lista de antes de ele
  // existir.
  const link =
    created &&
    (situation === "ready" ||
      situation === "expired" ||
      (situation === "open" && card.invitationId === created.invitationId))
      ? created
      : null;
  const fix = portalFixLink(card, slug, back);
  const fixLink = fix && (
    <Link href={fix.href} className={situation === "self" ? cn(TEXT_LINK, "-my-2") : undefined}>
      {fix.label}
      <span className="sr-only"> de {card.name}</span>
      <LinkPending />
    </Link>
  );
  const [tone, icon] = PILLS[situation];
  const person = { kind: card.kind, personId: card.id };

  return (
    <li
      ref={item}
      id={portalPersonAnchor(card.kind, card.id)}
      aria-label={card.name}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 scroll-mt-20 content-start gap-4 rounded-2xl p-4 ring-1 sm:p-5 lg:scroll-mt-6"
      onSubmitCapture={onAct}
    >
      <Who card={card}>
        <StatusPill tone={tone} icon={icon} className="whitespace-normal">
          {card.label}
        </StatusPill>
        {card.notes.map((note) => (
          <p key={note} className="text-muted-foreground text-sm text-pretty wrap-anywhere">
            {note}
          </p>
        ))}
      </Who>

      {state.status !== "idle" && !created ? (
        <div ref={result} tabIndex={-1} className="rounded-lg">
          <FormMessage state={state} />
        </div>
      ) : null}

      {link ? (
        <InviteReady
          ref={result}
          title="Convite criado. Agora mande."
          message={link.message}
          note={link.note}
          footnote={`O link aparece só agora e funciona uma vez${link.validUntil ? `, até ${link.validUntil}` : ""}.`}
        >
          {link.whatsappHref ? (
            <Button asChild className={cn("h-11 rounded-full px-5", PRIMARY)}>
              <a href={link.whatsappHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden />
                Abrir WhatsApp
                <span className="sr-only"> para {card.name} (abre em outra aba)</span>
              </a>
            </Button>
          ) : null}
          <CopyMessageButton message={link.message} />
        </InviteReady>
      ) : situation === "waiting" || situation === "unverified" ? (
        <VerifyStep card={card} slug={slug} back={back} action={dispatch} round={state.round} />
      ) : situation === "ready" || situation === "expired" ? (
        <form action={dispatch}>
          {Object.entries({ op: "create", ...person, email: card.email ?? "" }).map(
            ([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ),
          )}
          <SubmitButton pendingLabel="Criando…" className={cn("w-full sm:w-fit", PRIMARY)}>
            <MailPlus aria-hidden />
            Criar convite<span className="sr-only"> para {card.name}</span>
          </SubmitButton>
        </form>
      ) : situation === "open" ? (
        <ConfirmAction
          key={state.round}
          tone="brand"
          triggerAriaLabel={`Criar outro link para ${card.name}`}
          triggerClassName={WIDE}
          question="Criar outro link? O de antes deixa de funcionar."
          confirmLabel="Sim, criar outro"
          pendingLabel="Criando…"
          action={dispatch}
          fields={{ op: "replace", ...person, invitationId: card.invitationId ?? "" }}
        >
          <RefreshCw aria-hidden />
          Criar outro link
        </ConfirmAction>
      ) : fixLink && situation !== "self" ? (
        <Button asChild variant="outline" className={cn(WIDE, "px-4")}>
          {fixLink}
        </Button>
      ) : (
        // "É você" não tem botão: é só a saída de quem não é.
        fixLink
      )}
    </li>
  );
}

/**
 * "Confirmar vínculo", com a pergunta no próprio cartão. Irmãos com o mesmo parentesco vão juntos. Com parentescos
 * diferentes, ou sem o parentesco escrito, uma pergunta por criança e o aviso: um e-mail repetido na planilha junta duas
 * famílias num responsável só, e um "sim" abriria os dados do filho de outra.
 */
function VerifyStep({
  card,
  slug,
  back,
  action,
  round,
}: {
  card: PortalCard;
  slug: string;
  back: string;
  action: (formData: FormData) => void;
  round: number;
}) {
  const mixed = !sameRelationship(card.children);
  // Todos iguais e mesmo assim um por um: o que está escrito não é um parentesco.
  const unknown = new Set(card.children.map((c) => c.relationship)).size === 1;
  return (
    <div className="grid gap-3">
      {mixed ? (
        <div className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="grid min-w-0 gap-1">
            <p className="text-pretty">
              {unknown
                ? "O cadastro não diz o parentesco com estas crianças"
                : "O parentesco não é o mesmo com todas as crianças"}
              : pode ser outra família com o mesmo e-mail. Confira uma por uma. Se alguma não for
              desta pessoa, acerte o responsável na ficha dela.
            </p>
            <div className="-mb-2 flex flex-wrap gap-x-5">
              {card.children.map((child) => (
                <Link
                  key={child.id}
                  href={`/app/${slug}/students/${child.id}`}
                  className={cn(TEXT_LINK, "wrap-anywhere")}
                >
                  Ficha de {child.name}
                  <LinkPending />
                </Link>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {verifyQuestions(card.children).map((q) => (
        <ConfirmAction
          key={`${q.childIds.join()}:${round}`}
          tone="brand"
          triggerAriaLabel={`Confirmar vínculo com ${q.names}, de ${card.name}`}
          triggerClassName={WIDE}
          question={verifyGuardianQuestion(card.email, q.subject)}
          confirmLabel="Sim, conferi"
          pendingLabel="Registrando…"
          action={action}
          fields={{
            op: "verify",
            personId: card.id,
            childIds: q.childIds.join(),
            relationship: q.relationship,
            email: card.email ?? "",
          }}
          aside={
            <Link
              href={`/app/${slug}/guardians/${card.id}/edit?from=${encodeURIComponent(back)}`}
              className={cn(TEXT_LINK, "-my-2")}
            >
              O e-mail está errado? Corrigir
              <LinkPending />
            </Link>
          }
        >
          <ShieldCheck aria-hidden />
          {mixed ? `Confirmar vínculo com ${q.names}` : "Confirmar vínculo"}
        </ConfirmAction>
      ))}
    </div>
  );
}

function Group({
  title,
  count,
  headingLevel: Heading = "h3",
  children,
}: {
  title: string;
  count: number;
  headingLevel?: "h2" | "h3";
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <Heading
        id={id}
        className={cn(
          "flex items-baseline gap-2 font-extrabold tracking-[-0.02em]",
          Heading === "h2" ? "text-xl" : "text-lg",
        )}
      >
        {title}{" "}
        <span className="text-muted-foreground text-sm font-semibold tabular-nums">{count}</span>
      </Heading>
      <ul className="grid min-w-0 items-start gap-3 lg:grid-cols-2">{children}</ul>
    </section>
  );
}

/**
 * "Entraram e esperam você": da academia toda, no alto da tela. Conferido, o cartão sai do grupo, e a resposta fica no
 * lugar dele, com o foco (RowResults). O grupo aparece em todas as turmas, e por isso cada cartão traz o `back` dele: com o
 * e-mail corrigido, a pessoa deixa de esperar, e o cartão vai para a turma dela.
 */
export function PortalWaiting({
  cards,
  ...shared
}: Omit<Shared, "back"> & { cards: (PortalCard & Pick<Shared, "back">)[] | null }) {
  const people = useLastLoaded(cards) ?? [];
  return (
    <div className="min-w-0 empty:hidden">
      <RowResults present={people.map((card) => card.key)}>
        {people.length > 0 ? (
          <Group title="Entraram e esperam você" count={people.length} headingLevel="h2">
            {people.map((card) => (
              <PersonCard key={card.key} card={card} back={card.back} {...shared} />
            ))}
          </Group>
        ) : null}
      </RowResults>
    </div>
  );
}

/**
 * As pessoas de uma turma: por fazer, com convite aberto e, recolhidas, as que já entraram. O cartão em que alguém mexeu
 * fica no grupo em que estava: ele tem o link, e não pode mudar de lugar debaixo do dedo. As contagens seguem a situação
 * de agora.
 */
export function PortalInvites({
  cards,
  nobodyText,
  ...shared
}: Shared & {
  cards: PortalCard[] | null;
  /** O que dizer quando não falta ninguém nesta turma. */
  nobodyText: string;
}) {
  const people = useLastLoaded(cards);
  const [held, setHeld] = useState<Record<string, PortalGroup>>({});
  // Nada carregou: a página diz isso, e aqui não se diz "ninguém".
  if (!people) return null;
  const groupOf = (card: PortalCard): PortalGroup => {
    const now = portalGroup(card.situation);
    return now === "waiting" ? now : (held[card.key] ?? now);
  };
  const count = (group: PortalGroup) =>
    people.filter((card) => portalGroup(card.situation) === group).length;
  const inGroup = (group: PortalGroup) => people.filter((card) => groupOf(card) === group);
  const cardsOf = (group: PortalGroup) =>
    inGroup(group).map((card) => (
      <PersonCard
        key={card.key}
        card={card}
        {...shared}
        onAct={() => setHeld((all) => ({ ...all, [card.key]: group }))}
      />
    ));
  const todo = cardsOf("todo");
  const open = cardsOf("open");
  const inside = inGroup("in");

  return (
    <div className="min-w-0">
      <RowResults
        present={people.filter((card) => groupOf(card) !== "waiting").map((card) => card.key)}
      >
        <div className="grid min-w-0 gap-6">
          {todo.length > 0 ? (
            <Group title="Por fazer" count={count("todo")}>
              {todo}
            </Group>
          ) : (
            <p className="text-muted-foreground text-sm wrap-anywhere">{nobodyText}</p>
          )}
          {open.length > 0 ? (
            <Group title="Convite aberto" count={count("open")}>
              {open}
            </Group>
          ) : null}
          {inside.length > 0 ? (
            <details className="group/in min-w-0">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg [&::-webkit-details-marker]:hidden">
                <h3 className="text-lg font-extrabold tracking-[-0.02em]">
                  Já entraram{" "}
                  <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                    {count("in")}
                  </span>
                </h3>
                <ChevronDown
                  aria-hidden
                  className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/in:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <ul className="bg-card shadow-card ring-foreground/[0.06] divide-border/70 mt-3 divide-y rounded-2xl ring-1">
                {inside.map((card) => (
                  <li key={card.key} className="px-4 py-3 sm:px-5">
                    <Who card={card} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </RowResults>
    </div>
  );
}
