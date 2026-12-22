"use client";

import { SlidersHorizontal } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { FinanceSheet } from "@/components/finance/invoices/finance-sheet";
import { FormPending, LinkPending, PendingLine } from "@/components/app/link-pending";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  AUDIT_KIND_LABELS,
  AUDIT_KINDS,
  type AuditFilters,
  type AuditKind,
} from "@/lib/audit/domain";
import { cn } from "@/lib/utils";

type Props = {
  /** Endereço da página (o formulário é um GET para ela). */
  action: string;
  filters: AuditFilters;
  actors: { id: string; name: string }[];
  today: string;
  /** Resumo dos filtros em uso, para o botão do celular. */
  summary: string;
  /** O período é o padrão (não vai para a URL das pílulas). */
  defaultPeriod: boolean;
};

/** A pílula: azul-marinho quando escolhida, branca com contorno fino quando não (como em Alunos). */
const PILL =
  "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3";
const PILL_ON = "bg-brand text-primary-foreground shadow-[0_6px_16px_-8px_rgb(27_58_107/0.6)]";
const PILL_OFF = "bg-card ring-border hover:bg-muted text-foreground ring-1";

const KIND_OPTIONS: { value: AuditKind | null; label: string }[] = [
  { value: null, label: "Todos os tipos" },
  ...AUDIT_KINDS.map((kind) => ({ value: kind, label: AUDIT_KIND_LABELS[kind] })),
];

/** Período e pessoa (os campos de texto e a lista). `prefix` separa os ids da tela e da folha. */
function PeriodAndPerson({
  prefix,
  filters,
  actors,
  today,
  stacked,
}: Pick<Props, "filters" | "actors" | "today"> & { prefix: string; stacked: boolean }) {
  const field = "grid gap-1.5";
  const width = stacked ? "w-full" : "w-44";
  return (
    <>
      <div className={cn(field, stacked ? "grid-cols-1" : null)}>
        <Label htmlFor={`${prefix}-from`}>De</Label>
        <Input
          id={`${prefix}-from`}
          name="from"
          type="date"
          defaultValue={filters.from}
          max={today}
          className={cn("h-11 rounded-full px-4", width)}
        />
      </div>
      <div className={field}>
        <Label htmlFor={`${prefix}-to`}>Até</Label>
        <Input
          id={`${prefix}-to`}
          name="to"
          type="date"
          defaultValue={filters.to}
          max={today}
          className={cn("h-11 rounded-full px-4", width)}
        />
      </div>
      <div className={cn(field, stacked ? null : "min-w-0")}>
        <Label htmlFor={`${prefix}-person`}>Pessoa</Label>
        <NativeSelect
          id={`${prefix}-person`}
          name="person"
          defaultValue={filters.actorId ?? ""}
          className={stacked ? "" : "w-56"}
        >
          <option value="">Todas as pessoas</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </NativeSelect>
      </div>
    </>
  );
}

/**
 * Filtros do histórico (tipo, período e pessoa), todos na URL: a página relê no servidor.
 * Telas médias em diante: o tipo em pílulas (um toque filtra) e, embaixo, o período e a pessoa
 * com "Filtrar". Celular: um botão "Filtros: …" abre a folha de baixo com tudo, o tipo também em
 * pílulas (rádios), e "Ver alterações".
 */
export function AuditFiltersForm({
  action,
  filters,
  actors,
  today,
  summary,
  defaultPeriod,
}: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // No celular o formulário mora na folha, que fecha ao enviar: a espera aparece fora dela.
  const [waiting, startWaiting] = useTransition();

  const kindHref = (kind: AuditKind | null) => {
    const usp = new URLSearchParams();
    if (!defaultPeriod) {
      usp.set("from", filters.from);
      usp.set("to", filters.to);
    }
    if (filters.actorId) usp.set("person", filters.actorId);
    if (kind) usp.set("kind", kind);
    const qs = usp.toString();
    return qs ? `${action}?${qs}` : action;
  };

  return (
    <>
      <div className="hidden min-w-0 gap-4 sm:grid">
        <ul aria-label="Tipo de alteração" className="flex flex-wrap gap-2">
          {KIND_OPTIONS.map((option) => {
            const active = option.value === filters.kind;
            return (
              <li key={option.label}>
                <Link
                  href={kindHref(option.value)}
                  aria-current={active ? "page" : undefined}
                  className={cn(PILL, active ? PILL_ON : PILL_OFF)}
                >
                  {option.label}
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
        <Form action={action} className="flex flex-wrap items-end gap-3">
          {filters.kind ? <input type="hidden" name="kind" value={filters.kind} /> : null}
          <PeriodAndPerson
            prefix="audit"
            filters={filters}
            actors={actors}
            today={today}
            stacked={false}
          />
          <Button type="submit" variant="outline" className="bg-card h-11 rounded-full px-5">
            Filtrar
          </Button>
          <FormPending />
        </Form>
      </div>

      <div className="min-w-0 sm:hidden">
        <Button
          ref={opener}
          type="button"
          variant="outline"
          className="bg-card h-11 w-full max-w-full min-w-0 justify-start rounded-full px-4"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <SlidersHorizontal aria-hidden />
          <span className="min-w-0 truncate">Filtros: {summary}</span>
        </Button>
        {waiting ? <PendingLine /> : null}
        <FinanceSheet
          open={open}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
          title="Filtrar o histórico"
          description="Escolha o tipo de alteração, o período (até 1 ano) e a pessoa."
        >
          <Form
            action={action}
            className="grid gap-5"
            onSubmit={() => {
              setOpen(false);
              startWaiting(() => {});
            }}
          >
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold">Tipo</legend>
              <div className="flex flex-wrap gap-2">
                {KIND_OPTIONS.map((option) => {
                  const id = `audit-sheet-kind-${option.value ?? "all"}`;
                  return (
                    <span key={option.label} className="contents">
                      <input
                        id={id}
                        type="radio"
                        name="kind"
                        value={option.value ?? ""}
                        defaultChecked={option.value === filters.kind}
                        className="peer sr-only"
                      />
                      <label
                        htmlFor={id}
                        className={cn(
                          PILL,
                          PILL_OFF,
                          "peer-checked:bg-brand peer-checked:hover:bg-brand peer-checked:ring-brand peer-focus-visible:ring-ring/50 peer-checked:text-primary-foreground cursor-pointer peer-focus-visible:ring-3",
                        )}
                      >
                        {option.label}
                      </label>
                    </span>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-4">
              <PeriodAndPerson
                prefix="audit-sheet"
                filters={filters}
                actors={actors}
                today={today}
                stacked
              />
            </div>
            <Button type="submit" className="bg-brand text-primary-foreground h-11 rounded-full">
              Ver alterações
            </Button>
          </Form>
        </FinanceSheet>
      </div>
    </>
  );
}
