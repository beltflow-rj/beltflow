import { Check, ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { HighlightArrow, highlightButtonClass } from "@/components/app/highlight-card";
import { SALES_CONTAINER, SalesFooter, SalesHeader } from "@/components/sales/chrome";
import { MORE_FEATURES, salesQuestions } from "@/components/sales/content";
import { Screen, type ScreenName } from "@/components/sales/screens";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/env";
import { formatBRL } from "@/lib/finance/money";
import { salesWhatsappHref } from "@/lib/sales/contact";
import { SALES_PLANS, SALES_TRIAL_DAYS, type SalesPlan } from "@/lib/sales/plans";
import { cn } from "@/lib/utils";

const salesHref = () => salesWhatsappHref(process.env.NEXT_PUBLIC_SALES_WHATSAPP);

const TITLE = "BeltFlow, gestão para academias de Jiu-Jitsu";
const lowestPrice = Math.min(...SALES_PLANS.map((plan) => plan.priceCents));
const DESCRIPTION = `Chamada, graduação, mensalidades e portal do aluno num lugar só. A partir de ${formatBRL(lowestPrice)} por mês, com ${SALES_TRIAL_DAYS} dias de teste.`;

export function generateMetadata(): Metadata {
  const image = {
    url: siteUrl("/brand/beltflow-compartilhar.png"),
    width: 1200,
    height: 630,
    alt: "BeltFlow. Menos burocracia. Mais Jiu-Jitsu.",
  };
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: siteUrl() },
    // Sem o WhatsApp das vendas, a página ainda não atende ninguém: fica fora da busca, como o resto do app.
    robots: { index: salesHref() !== null, follow: false },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: "BeltFlow",
      url: siteUrl(),
      title: TITLE,
      description: DESCRIPTION,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: TITLE,
      description: DESCRIPTION,
      images: [image],
    },
  };
}

/** A ação da página: entrar no painel, falar no WhatsApp ou entrar na conta, conforme quem abriu. */
type MainAction = { label: string; href: string; external: boolean };

/** Vai dentro de um `Button asChild`: repassa ao link as classes que recebe dele. */
function MainActionLink({
  action,
  children,
  ...props
}: { action: MainAction } & Omit<ComponentProps<"a">, "href">) {
  if (!action.external)
    return (
      <Link href={action.href} {...props}>
        {children ?? action.label}
      </Link>
    );
  return (
    <a href={action.href} target="_blank" rel="noopener noreferrer" {...props}>
      {children ?? action.label}
      <span className="sr-only"> (abre o WhatsApp)</span>
    </a>
  );
}

const sectionTitle =
  "text-[1.875rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance sm:text-[2.5rem]";
const lead = "text-muted-foreground max-w-[62ch] text-lg leading-relaxed text-pretty";

/** Uma tela do app ao lado do que ela resolve. */
function Showcase({
  title,
  text,
  points,
  screen,
}: {
  title: string;
  text: string;
  points: readonly string[];
  screen: ScreenName;
}) {
  return (
    <article className="grid content-start gap-6 lg:row-span-2 lg:grid-rows-subgrid">
      <div className="grid content-start gap-3">
        <h3 className="text-2xl leading-tight font-extrabold tracking-[-0.02em]">{title}</h3>
        <p className="text-muted-foreground leading-relaxed text-pretty">{text}</p>
        <ul className="grid gap-2">
          {points.map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <Check className="text-success mt-1 size-4 shrink-0" aria-hidden />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
      <Screen
        name={screen}
        sizes="(min-width: 1024px) 336px, (min-width: 640px) 320px, 88vw"
        className="mx-auto max-w-80"
      />
    </article>
  );
}

function PlanItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <Check className="text-success mt-1 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function PlanCard({ plan }: { plan: SalesPlan }) {
  return (
    <li className="bg-card shadow-card border-highlight-border grid content-start gap-5 rounded-(--radius-card) border p-6 sm:p-7">
      <div className="grid gap-1">
        <h3 className="text-xl font-extrabold tracking-[-0.02em]">{plan.name}</h3>
        <p className="text-brand font-semibold">Até {plan.studentLimit} alunos ativos</p>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-4xl leading-none font-extrabold tracking-[-0.03em] whitespace-nowrap tabular-nums">
          {formatBRL(plan.priceCents)}
        </span>{" "}
        <span className="text-muted-foreground whitespace-nowrap">por mês</span>
      </p>
      <ul className="grid gap-2">
        <PlanItem>Todos os recursos</PlanItem>
        <PlanItem>
          {plan.appLookCents > 0
            ? `Aplicativo com o nome e o ícone da academia por ${formatBRL(plan.appLookCents)}, uma vez só, se você quiser`
            : "Aplicativo com o nome e o ícone da academia, grátis"}
        </PlanItem>
        {plan.prioritySupport ? <PlanItem>Suporte prioritário</PlanItem> : null}
      </ul>
    </li>
  );
}

export default async function HomePage() {
  // Serviço de login fora do ar: a página inicial abre do mesmo jeito, com o botão de entrar.
  const user = await getCurrentUser().catch(() => null);
  const enter = user
    ? { href: "/app", label: "Abrir o painel" }
    : { href: "/login", label: "Entrar" };
  const whatsapp = user ? null : salesHref();
  const action: MainAction = whatsapp
    ? { label: "Quero conhecer", href: whatsapp, external: true }
    : { ...enter, external: false };

  return (
    <>
      <SalesHeader enter={enter} />
      <main id="conteudo" className="flex flex-col">
        <section
          className={cn(
            SALES_CONTAINER,
            "grid items-center gap-10 pt-8 pb-16 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14 lg:pb-24",
          )}
        >
          <div className="grid gap-6">
            <h1 className="text-[2.75rem] leading-[1.04] font-extrabold tracking-[-0.03em] text-balance sm:text-6xl">
              Menos burocracia. Mais Jiu-Jitsu.
            </h1>
            <p className={lead}>
              Chamada, graduação, mensalidades e portal do aluno num lugar só, no celular e no
              computador. Feito para academia de Jiu-Jitsu.
            </p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <Button asChild variant="action">
                <MainActionLink action={action} />
              </Button>
              <Button
                asChild
                variant="ghost"
                className="text-brand hover:bg-brand-soft hover:text-brand h-12 px-3 text-base font-bold sm:px-5"
              >
                <a href="#precos">Ver os preços</a>
              </Button>
            </div>
            <p className="text-muted-foreground text-sm">
              {whatsapp
                ? `A conversa é pelo WhatsApp, e a academia tem ${SALES_TRIAL_DAYS} dias de teste.`
                : `Toda academia nova tem ${SALES_TRIAL_DAYS} dias de teste.`}
            </p>
          </div>
          <Screen name="graduation" first sizes="(min-width: 1024px) 580px, 92vw" />
        </section>

        <section
          aria-labelledby="resolve"
          className="border-highlight-border bg-highlight-tint border-y"
        >
          <div className={cn(SALES_CONTAINER, "grid gap-12 py-16 lg:py-24")}>
            <div className="grid gap-4">
              <h2 id="resolve" className={sectionTitle}>
                O que sai do caderno e da sua cabeça
              </h2>
              <p className={lead}>
                Estas são telas do app, com uma academia de demonstração. Os nomes e os valores são
                fictícios.
              </p>
            </div>
            <div className="grid gap-x-10 gap-y-14 lg:grid-cols-3">
              <Showcase
                title="A chamada, no celular do professor"
                text="Um toque por aluno, ali no tatame. A internet falhou? Ele continua marcando com a chamada aberta, e o resto sai quando ela volta."
                points={["Aula experimental e aula extra", "Quem parou de vir aparece em Ações"]}
                screen="roll"
              />
              <Showcase
                title="Quem atrasou, sem planilha"
                text="A lista diz quem falta pagar, quanto e há quantos dias. O WhatsApp abre com a mensagem pronta, e quem envia é você."
                points={["Caixa do dia, da semana e do mês", "Recibo para mandar ao aluno"]}
                screen="overdue"
              />
              <Showcase
                title="O aluno acompanha o próprio treino"
                text="Faixa, frequência, mensalidades, horários e certificados, na conta dele. O responsável vê os filhos."
                points={["Acesso só por convite da academia", "Recados do mestre no portal"]}
                screen="portal"
              />
            </div>
            <div className="border-highlight-border grid gap-3 border-t pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-10">
              <h3 className="text-2xl leading-tight font-extrabold tracking-[-0.02em] text-balance">
                Graduação: o app mostra, o mestre decide
              </h3>
              <p className="text-muted-foreground text-lg leading-relaxed text-pretty">
                Você define os critérios da academia, como o tempo na faixa e o número de aulas. O
                app separa quem já está pronto para avaliação. Ninguém muda de faixa sem a aprovação
                do mestre.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="tambem" className={cn(SALES_CONTAINER, "py-16 lg:py-24")}>
          <h2 id="tambem" className={sectionTitle}>
            Também vem em todos os planos
          </h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {MORE_FEATURES.map(({ title, text }) => (
              <div
                key={title}
                className="border-highlight-border grid content-start gap-1.5 border-t pt-4"
              >
                <dt className="text-lg font-bold tracking-[-0.01em]">{title}</dt>
                <dd className="text-muted-foreground leading-relaxed text-pretty">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          id="precos"
          aria-labelledby="precos-titulo"
          className="border-highlight-border bg-highlight-tint border-y"
        >
          <div className={cn(SALES_CONTAINER, "grid gap-10 py-16 lg:py-24")}>
            <div className="grid gap-4">
              <h2 id="precos-titulo" className={sectionTitle}>
                O preço muda pelo número de alunos
              </h2>
              <p className={lead}>
                Os recursos são os mesmos nos três planos. Passou do limite, nada trava: o app avisa
                e a gente combina a troca.
              </p>
            </div>
            <ul className="grid gap-4 lg:grid-cols-3">
              {SALES_PLANS.map((plan) => (
                <PlanCard key={plan.code} plan={plan} />
              ))}
            </ul>
            <p className="text-muted-foreground max-w-[72ch] text-pretty">
              A personalização é opcional. Sem ela, o aplicativo tem o nome e o ícone da BeltFlow,
              com os mesmos avisos.
            </p>
          </div>
        </section>

        <section
          id="perguntas"
          aria-labelledby="perguntas-titulo"
          className={cn(
            SALES_CONTAINER,
            "grid gap-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14 lg:py-24",
          )}
        >
          <h2 id="perguntas-titulo" className={sectionTitle}>
            Perguntas frequentes
          </h2>
          <div className="divide-highlight-border border-highlight-border divide-y border-y">
            {salesQuestions(whatsapp !== null).map(({ question, answer }) => (
              <details key={question} className="group">
                <summary className="focus-visible:ring-ring/50 flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 text-lg font-bold outline-none focus-visible:ring-3 [&::-webkit-details-marker]:hidden">
                  {question}
                  <ChevronDown
                    className="text-muted-foreground size-5 shrink-0 transition-transform duration-150 group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p className="text-muted-foreground max-w-[68ch] pb-5 leading-relaxed text-pretty">
                  {answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        {whatsapp ? (
          <section
            aria-labelledby="conversa"
            className={cn(SALES_CONTAINER, "grid justify-items-start gap-5 pb-16 lg:pb-24")}
          >
            <h2 id="conversa" className={sectionTitle}>
              Conte como é a sua academia
            </h2>
            <p className={lead}>
              A mensagem já vem escrita. Você lê, muda o que quiser e envia. Esta página não guarda
              nenhum dado seu.
            </p>
            <Button asChild className={highlightButtonClass}>
              <MainActionLink action={action}>
                {action.label}
                <HighlightArrow />
              </MainActionLink>
            </Button>
          </section>
        ) : null}
      </main>
      <SalesFooter />
    </>
  );
}
