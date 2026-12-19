"use client";

import { SlidersHorizontal } from "lucide-react";
import Form from "next/form";
import { useRef, useState } from "react";

import { FinanceSheet } from "@/components/finance/invoices/finance-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { AUDIT_KIND_LABELS, AUDIT_KINDS, type AuditFilters } from "@/lib/audit/domain";

type Props = {
  /** Endereço da página (o formulário é um GET para ela). */
  action: string;
  filters: AuditFilters;
  actors: { id: string; name: string }[];
  today: string;
  /** Resumo dos filtros em uso, para o botão do celular. */
  summary: string;
};

/** Os campos do filtro. `prefix` separa os ids do formulário da tela e do da folha. */
function Fields({
  prefix,
  filters,
  actors,
  today,
  stacked,
}: Omit<Props, "action" | "summary"> & {
  prefix: string;
  stacked: boolean;
}) {
  const field = "grid gap-1.5";
  const width = stacked ? "w-full" : "w-44";
  return (
    <>
      <div className={field}>
        <Label htmlFor={`${prefix}-from`}>De</Label>
        <Input
          id={`${prefix}-from`}
          name="from"
          type="date"
          defaultValue={filters.from}
          max={today}
          className={`h-11 ${width}`}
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
          className={`h-11 ${width}`}
        />
      </div>
      <div className={field}>
        <Label htmlFor={`${prefix}-person`}>Pessoa</Label>
        <NativeSelect
          id={`${prefix}-person`}
          name="person"
          defaultValue={filters.actorId ?? ""}
          className={stacked ? "" : "w-52"}
        >
          <option value="">Todas as pessoas</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className={field}>
        <Label htmlFor={`${prefix}-kind`}>Tipo</Label>
        <NativeSelect
          id={`${prefix}-kind`}
          name="kind"
          defaultValue={filters.kind ?? ""}
          className={stacked ? "" : "w-56"}
        >
          <option value="">Todos os tipos</option>
          {AUDIT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {AUDIT_KIND_LABELS[kind]}
            </option>
          ))}
        </NativeSelect>
      </div>
    </>
  );
}

/**
 * Filtros do histórico (período, pessoa e tipo), num formulário GET: o filtro fica na URL e a
 * página relê no servidor. Da tela média em diante, os campos ficam à vista; no celular, um botão
 * "Filtros" abre uma folha de baixo com os mesmos campos.
 */
export function AuditFiltersForm({ action, filters, actors, today, summary }: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Form action={action} className="hidden flex-wrap items-end gap-3 sm:flex">
        <Fields prefix="audit" filters={filters} actors={actors} today={today} stacked={false} />
        <Button type="submit" variant="outline" className="h-11 px-4">
          Filtrar
        </Button>
      </Form>

      <div className="min-w-0 sm:hidden">
        <Button
          ref={opener}
          type="button"
          variant="outline"
          className="h-11 w-full max-w-full min-w-0 justify-start px-4"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <SlidersHorizontal aria-hidden />
          <span className="min-w-0 truncate">Filtros: {summary}</span>
        </Button>
        <FinanceSheet
          open={open}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
          title="Filtrar o histórico"
          description="Escolha o período (até 1 ano), a pessoa e o tipo de alteração."
        >
          <Form action={action} className="grid gap-4" onSubmit={() => setOpen(false)}>
            <Fields prefix="audit-sheet" filters={filters} actors={actors} today={today} stacked />
            <Button type="submit" className="h-11">
              Ver alterações
            </Button>
          </Form>
        </FinanceSheet>
      </div>
    </>
  );
}
