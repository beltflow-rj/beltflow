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
import {
  type ReactNode,
  type Ref,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { RowResults, useReportRow } from "@/components/app/row-results";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { ImportNote } from "@/components/import/import-parts";
import { Button } from "@/components/ui/button";
import type { PortalNewLink } from "@/features/portal/actions";
import { type ActionState, initialActionState, settleFormAction } from "@/lib/forms";
import {
  type OneByOneReason,
  oneByOneReason,
  type PortalCard,
  portalEmailHref,
  portalFixLink,
  type PortalGroup,
  portalGroup,
  portalPersonAnchor,
  type PortalSituation,
  verifyQuestions,
} from "@/lib/students/portal-people";
import { cn } from "@/lib/utils";

import { ConfirmAction, EXIT, ExitText } from "./confirm-action";
import { CopyMessageButton, InviteReady } from "./invite-ready";
import { type CreatedLink, useLastLoaded, usePortalLinks } from "./portal-links";
import { undoSeen, undoVerificationQuestion, verifyGuardianQuestion } from "./view";

// Sprint 16 — Alunos → Convidar para o portal: um cartão por pessoa e um passo de cada vez (conferir, criar o convite,
// mandar). Nada sai sozinho: o WhatsApp abre com o texto pronto, e quem manda é a pessoa.

type PersonAction = (
  prev: ActionState<unknown>,
  formData: FormData,
) => Promise<ActionState<PortalNewLink>>;

/** As ações do servidor, já com a academia no bind. O campo `op` do formulário escolhe uma. */
export type PortalPeopleActions = Record<"verify" | "undo" | "create" | "replace", PersonAction>;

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
/** O responsável conferido e sem convite: o que já foi feito, com o ícone da conferência. */
const VERIFIED_PILL: (typeof PILLS)["ready"] = ["active", ShieldCheck];

/** No celular, o botão toma a largura do cartão; um nome comprido quebra a linha. */
const WIDE = "h-auto min-h-11 w-full py-2 wrap-anywhere whitespace-normal sm:w-fit";
const PRIMARY = "bg-brand text-primary-foreground dark:hover:bg-brand/85 hover:bg-(--navy-deep)";
const TEXT_LINK =
  "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

function Who({
  card,
  emailExit,
  children,
}: {
  card: PortalCard;
  /** Embaixo do e-mail: por onde se corrige. */
  emailExit?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-x-3">
      <InitialsAvatar name={card.name} className="size-11" />
      <div className="grid min-w-0 gap-1.5">
        <div className="grid gap-0.5">
          <p className="text-[0.9375rem] font-bold wrap-anywhere">{card.name}</p>
          {card.relation.map((line) => (
            // A lista segue o nome da criança: é ele que se procura na porta do treino.
            <p
              key={line}
              className={cn(
                "text-sm wrap-anywhere",
                card.kind === "guardian" ? "font-semibold" : "text-muted-foreground",
              )}
            >
              {line}
            </p>
          ))}
          {card.email ? (
            <p className="text-muted-foreground text-sm wrap-anywhere">{card.email}</p>
          ) : null}
        </div>
        {emailExit}
        {children}
      </div>
    </div>
  );
}

function Notes({ notes }: { notes: readonly string[] }) {
  return notes.map((note) => (
    <p key={note} className="text-muted-foreground text-sm text-pretty wrap-anywhere">
      {note}
    </p>
  ));
}

/** O prazo da chamada para uma requisição presa (Wi-Fi ligado, sem internet). */
const NO_ANSWER_MS = 20_000;

/** O envio passou do prazo sem resposta. Não dá para cortá-lo: as ações do servidor saem uma de cada vez. */
function useNoAnswer(pending: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setLate(true), NO_ANSWER_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [pending]);
  return pending && late;
}

/** O link criado, com os botões de quem manda. Com `ref`, recebe o foco que estava no botão de criar. */
function LinkReady({
  link,
  title,
  ref,
}: {
  link: CreatedLink;
  title: string;
  ref?: Ref<HTMLDivElement>;
}) {
  const { markUsed } = usePortalLinks();
  return (
    // Abriu o WhatsApp, tocou em copiar ou copiou o texto à mão: este link já não vai atrás de quem trocar de turma.
    <div
      className="contents"
      onClick={(event) => {
        if ((event.target as Element).closest("a, button")) markUsed(link.key);
      }}
      onCopy={() => markUsed(link.key)}
    >
      <InviteReady
        ref={ref}
        title={title}
        message={link.message}
        note={link.note}
        footnote={`O link aparece só agora e funciona uma vez${link.validUntil ? `, até ${link.validUntil}` : ""}.`}
      >
        {link.whatsappHref ? (
          <Button asChild className={cn("h-11 rounded-full px-5", PRIMARY)}>
            <a href={link.whatsappHref} target="_blank" rel="noopener noreferrer">
              <MessageCircle aria-hidden />
              Abrir WhatsApp
              <span className="sr-only"> para {link.name} (abre em outra aba)</span>
            </a>
          </Button>
        ) : null}
        <CopyMessageButton message={link.message} name={link.name} />
      </InviteReady>
    </div>
  );
}

/** Os links de quem não tem cartão nesta tela. Se o foco se perdeu com o cartão que saiu, ele vem para o mais novo. */
function LooseLinks({ links }: { links: readonly CreatedLink[] }) {
  const newest = links.at(-1)?.invitationId;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (newest && (!active || active === document.body)) box.current?.focus();
  }, [newest]);
  if (links.length === 0) return null;
  return (
    <div className="grid min-w-0 gap-3">
      {links.map((link) => (
        <LinkReady
          key={link.invitationId}
          ref={link.invitationId === newest ? box : undefined}
          link={link}
          title={`Convite de ${link.name} criado. Agora mande.`}
        />
      ))}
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
  const { links, keep } = usePortalLinks();
  const [state, dispatch, pending] = useActionState<CardState, FormData>(
    async (prev, formData) => {
      const action = actions[formData.get("op") as keyof PortalPeopleActions];
      const next = await settleFormAction(() => action(initialActionState, formData));
      if (next.data) keep(card, next.data);
      report(card.key, next);
      return { ...next, round: prev.round + 1 };
    },
    { status: "idle", round: 0 },
  );
  const noAnswer = useNoAnswer(pending);
  const item = useRef<HTMLLIElement>(null);
  const result = useRef<HTMLDivElement>(null);

  // O botão que a pessoa tocou some depois do sucesso: o foco segue para o resultado, a menos que ela já esteja nele (o
  // link aparece antes de a lista voltar) ou em outro cartão. Na recusa, quem cuida é o FormMessage.
  useEffect(() => {
    if (state.status !== "success") return;
    const active = document.activeElement;
    if (result.current?.contains(active)) return;
    if (!active || active === document.body || item.current?.contains(active))
      result.current?.focus();
  }, [state]);

  const { situation } = card;
  const entered = situation === "in" || situation === "waiting";
  const link = entered ? undefined : links.find((created) => created.key === card.key);
  const unsent = links.some((created) => created.works && !created.used);
  const fix = portalFixLink(card, slug, back);
  const fixLink = fix && (
    <Link href={fix.href} className={situation === "self" ? cn(TEXT_LINK, "-my-2") : undefined}>
      {fix.label}
      <span className="sr-only"> de {card.name}</span>
      <LinkPending />
    </Link>
  );
  const [tone, icon] =
    situation === "ready" && card.kind === "guardian" ? VERIFIED_PILL : PILLS[situation];
  const person = { kind: card.kind, personId: card.id };
  const emailHref = portalEmailHref(card, slug, back);
  const undoable = card.verified.length > 0 && card.children.some((child) => child.verified);

  return (
    <li
      ref={item}
      id={portalPersonAnchor(card.kind, card.id)}
      aria-label={card.name}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 scroll-mt-20 content-start gap-4 rounded-2xl p-4 ring-1 sm:p-5 lg:scroll-mt-6"
      onSubmitCapture={onAct}
    >
      <Who
        card={card}
        emailExit={
          card.email && fix?.href !== emailHref ? (
            <Link href={emailHref} className={EXIT}>
              <ExitText question="O e-mail está errado?">
                Corrigir<span className="sr-only"> o e-mail de {card.name}</span>
              </ExitText>
              <LinkPending />
            </Link>
          ) : null
        }
      >
        <StatusPill tone={tone} icon={icon} className="whitespace-normal">
          {card.label}
        </StatusPill>
        <Notes notes={card.notes} />
      </Who>

      {noAnswer ? (
        <ImportNote as="div" tone="warning" role="status">
          <p>
            O servidor ainda não respondeu. Confira a conexão e recarregue a página para ver se foi
            salvo.
            {unsent
              ? " Antes, mande ou copie os convites que estão na tela: eles não aparecem de novo."
              : null}
          </p>
          <Button
            type="button"
            variant="outline"
            className="bg-card mt-2 h-11 rounded-full px-4"
            onClick={() => window.location.reload()}
          >
            <RefreshCw aria-hidden />
            Recarregar a página
          </Button>
        </ImportNote>
      ) : null}

      {state.status !== "idle" && !state.data ? (
        <div ref={result} tabIndex={-1} className="rounded-lg">
          <FormMessage state={state} />
        </div>
      ) : null}

      {link?.works ? (
        <LinkReady
          ref={state.data ? result : undefined}
          link={link}
          title="Convite criado. Agora mande."
        />
      ) : link ? (
        <ImportNote tone="warning" role="status">
          O link criado aqui já não funciona: o convite foi revogado ou trocado, ou o cadastro
          mudou. Se você já o mandou, será preciso mandar outro.
        </ImportNote>
      ) : null}

      {/* Com o link à vista, o cartão não oferece criar outro. O que falta no cadastro continua oferecido. */}
      {situation === "waiting" || situation === "unverified" ? (
        <VerifyStep card={card} slug={slug} action={dispatch} round={state.round} />
      ) : fixLink ? (
        // "É você" não tem botão: é só a saída de quem não é.
        situation === "self" ? (
          fixLink
        ) : (
          <Button asChild variant="outline" className={cn(WIDE, "px-4")}>
            {fixLink}
          </Button>
        )
      ) : link?.works ? null : situation === "ready" || situation === "expired" ? (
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
      ) : null}

      {/* De quem ainda não entrou: tirar o acesso de quem já entrou é na ficha, com a pergunta de lá. */}
      {undoable && !entered && !fix ? (
        <ConfirmAction
          key={`undo:${state.round}`}
          // O link do convite aparece antes de a resposta terminar, e a pergunta aberta aí se fechava sozinha.
          disabled={pending}
          triggerVariant="link"
          triggerAriaLabel={`Conferiu por engano? Desfazer a conferência de ${card.name}`}
          question={undoVerificationQuestion(
            card.verified.map(({ name }) => name),
            { status: "Falta conferir", openInvitation: card.invitationId !== null },
          )}
          confirmLabel="Sim, desfazer"
          pendingLabel="Desfazendo…"
          action={dispatch}
          fields={{
            op: "undo",
            personId: card.id,
            ...undoSeen(card.verified, card.invitationId),
          }}
        >
          <ExitText question="Conferiu por engano?">Desfazer</ExitText>
        </ConfirmAction>
      ) : null}
    </li>
  );
}

const ONE_BY_ONE: Record<OneByOneReason, string> = {
  relationship: "O parentesco não é o mesmo com todas as crianças",
  unknown: "O cadastro não diz o parentesco com estas crianças",
  // "Nenhum sobrenome em comum" seria falso para meio-irmãos com um só no meio (Theo Souza Almeida e Nina Souza Reis).
  surname: "As crianças não têm o mesmo sobrenome",
};

const NOT_THEIRS = "Se alguma não for desta pessoa, acerte o responsável na ficha dela.";

/** Onde se acerta o responsável de cada criança. */
function ChildRecords({ card, slug }: { card: PortalCard; slug: string }) {
  return (
    <div className="-mb-2 flex flex-wrap gap-x-5">
      {card.children.map((child) => (
        <Link
          key={child.id}
          href={`/app/${slug}/students/${child.id}#responsaveis`}
          className={cn(TEXT_LINK, "wrap-anywhere")}
        >
          Ficha de {child.name}
          <LinkPending />
        </Link>
      ))}
    </div>
  );
}

/**
 * "Confirmar vínculo", com a pergunta no próprio cartão. Os irmãos vão juntos; havendo motivo (oneByOneReason), uma
 * pergunta por criança e o aviso. Um e-mail repetido na planilha junta duas famílias num responsável só, e um "sim"
 * abriria os dados do filho de outra: por isso, com mais de uma criança, a saída de quem responde "não" está sempre à mão.
 */
function VerifyStep({
  card,
  slug,
  action,
  round,
}: {
  card: PortalCard;
  slug: string;
  action: (formData: FormData) => void;
  round: number;
}) {
  const reason = oneByOneReason(card.children);
  return (
    <div className="grid gap-3">
      {reason ? (
        <div className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="grid min-w-0 gap-1">
            <p className="text-pretty">
              {ONE_BY_ONE[reason]}: pode ser outra família com o mesmo e-mail. Confira uma por uma.{" "}
              {NOT_THEIRS}
            </p>
            <ChildRecords card={card} slug={slug} />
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
            !reason && card.children.length > 1 ? (
              <div className="grid gap-1 text-sm">
                <p className="text-pretty">{NOT_THEIRS}</p>
                <ChildRecords card={card} slug={slug} />
              </div>
            ) : undefined
          }
        >
          <ShieldCheck aria-hidden />
          {reason ? `Confirmar vínculo com ${q.names}` : "Confirmar vínculo"}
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

/** O que falta fazer, na ordem da tela: o passo de agora, o seguinte e quem não anda sem um acerto no cadastro. */
const TO_DO = [
  ["verify", "Falta conferir"],
  ["invite", "Falta convidar"],
  ["fix", "Precisa de acerto"],
] as const;

const hasEntered = (group: PortalGroup) => group === "in" || group === "waiting";

/**
 * As pessoas de uma turma: o que falta fazer, com convite aberto e, recolhidas, as que já entraram. Cada cartão fica no
 * grupo em que apareceu, até recarregar ou trocar de turma: saindo dele, também pelo que outra pessoa fez, a grade andava
 * e o cartão mudava de lugar debaixo do dedo. Só quem entrou passa para "Já entraram", a menos que alguém tenha mexido no
 * cartão aqui: ele tem o link e a resposta. As contagens seguem a situação de agora.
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
  const [held, setHeld] = useState<Record<string, { group: PortalGroup; touched?: true }>>({});
  // Quem já tinha entrado e perdeu o acesso aparece de novo, no grupo do que falta agora.
  const appeared = (people ?? []).filter(({ key, situation }) => {
    const before = held[key]?.group;
    return !before || (hasEntered(before) && !hasEntered(portalGroup(situation)));
  });
  if (appeared.length > 0)
    setHeld((all) => ({
      ...all,
      ...Object.fromEntries(appeared.map((c) => [c.key, { group: portalGroup(c.situation) }])),
    }));
  const { links } = usePortalLinks();
  const loose = links.filter(
    (link) => link.works && !people?.some((card) => card.key === link.key),
  );
  // Nada carregou: a página diz isso, e aqui não se diz "ninguém".
  if (!people) return <LooseLinks links={loose} />;
  const groupOf = (card: PortalCard): PortalGroup => {
    const now = portalGroup(card.situation);
    const { group, touched } = held[card.key] ?? { group: now };
    return now === "waiting" || (now === "in" && !touched) ? now : group;
  };
  // Pessoas, como no resumo e na pílula da turma: quem treina e é responsável tem dois cartões.
  const count = (group: PortalGroup) =>
    new Set(
      people.filter((card) => portalGroup(card.situation) === group).map(({ person }) => person),
    ).size;
  const inGroup = (group: PortalGroup) => people.filter((card) => groupOf(card) === group);
  const cardsOf = (group: PortalGroup) =>
    inGroup(group).map((card) => (
      <PersonCard
        key={card.key}
        card={card}
        {...shared}
        onAct={() => setHeld((all) => ({ ...all, [card.key]: { group, touched: true } }))}
      />
    ));
  const todo = TO_DO.map(([group, title]) => [group, title, cardsOf(group)] as const).filter(
    ([, , groupCards]) => groupCards.length > 0,
  );
  // Desfeita a conferência de quem tinha convite aberto, o cartão fica onde estava, e ainda falta conferir alguém.
  const nobody = todo.length === 0 && TO_DO.every(([group]) => count(group) === 0);
  const open = cardsOf("open");
  const inside = inGroup("in");

  return (
    <div className="min-w-0">
      <RowResults
        // A resposta de quem ganhou um link é o próprio link, com cartão ou sem.
        present={[...people.filter((card) => groupOf(card) !== "waiting"), ...links].map(
          ({ key }) => key,
        )}
      >
        <div className="grid min-w-0 gap-6">
          <LooseLinks links={loose} />
          {todo.map(([group, title, groupCards]) => (
            <Group key={group} title={title} count={count(group)}>
              {groupCards}
            </Group>
          ))}
          {nobody ? (
            <p className="text-muted-foreground text-sm wrap-anywhere">{nobodyText}</p>
          ) : null}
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
                    <Who card={card}>
                      <Notes notes={card.notes} />
                    </Who>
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
