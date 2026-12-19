import { Search, TriangleAlert, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BeltChip } from "@/components/students/belt-chip";
import { StudentStatusBadge } from "@/components/students/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAcademy } from "@/lib/data/academies";
import { getStudentBelts } from "@/lib/data/graduation";
import { getAcademySettings, listStudents } from "@/lib/data/students";
import { displayBelt } from "@/lib/graduation/display-belt";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  ageOn,
  formatRegistration,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUSES,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Alunos" };

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Teto do ?page= da URL: números absurdos viram uma página alta e caem no redirecionamento. */
const MAX_PAGE = 100_000;

export default async function StudentsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/students">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const settings = await getAcademySettings(academy.id);

  const q = one(sp.q)?.slice(0, 80) ?? "";
  const statusParam = one(sp.status);
  const status = STUDENT_STATUSES.includes(statusParam as StudentStatus)
    ? (statusParam as StudentStatus)
    : undefined;
  const archived = one(sp.archived) === "1";
  const page = Math.min(MAX_PAGE, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));

  const base = `/app/${academy.slug}/students`;
  const href = (next: Record<string, string | undefined>) => {
    const usp = new URLSearchParams();
    const merged = { q: q || undefined, status, archived: archived ? "1" : undefined, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) usp.set(k, v);
    const s = usp.toString();
    return s ? `${base}?${s}` : base;
  };

  // A faixa atual (student_belts, todos os papéis) falha sozinha: sem ela, a lista mostra a
  // faixa declarada, com o rótulo "declarada" e um aviso.
  const [result, belts] = await Promise.all([
    listStudents(academy.id, { q, status, page, archived }),
    loadSection(getStudentBelts(academy.id)),
  ]);
  // Página além da última (link antigo, alunos arquivados nesse meio-tempo ou URL digitada):
  // vai para a última página válida, com os mesmos filtros, em vez de uma lista vazia ou de erro.
  if (page > result.pages) {
    redirect(href({ page: result.pages > 1 ? String(result.pages) : undefined }));
  }
  const today = todayIn(settings.timezone);

  const filters: { label: string; value?: StudentStatus }[] = [
    { label: "Todos" },
    ...STUDENT_STATUSES.map((s) => ({ label: STUDENT_STATUS_LABELS[s], value: s })),
  ];

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">{archived ? "Alunos arquivados" : "Alunos"}</h1>
          <p className="text-muted-foreground mt-1 text-sm break-words">
            {result.total === 1 ? "1 aluno" : `${result.total} alunos`}
            {status ? ` com status ${STUDENT_STATUS_LABELS[status].toLowerCase()}` : ""}
            {q ? ` para "${q}"` : ""}
          </p>
        </div>
        {can.editStudents(membership.role) ? (
          <Button asChild className="h-11 px-4">
            <Link href={`${base}/new`}>
              <UserPlus aria-hidden />
              Cadastrar aluno
            </Link>
          </Button>
        ) : null}
      </div>

      <form role="search" action={base} className="flex gap-2">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        {archived ? <input type="hidden" name="archived" value="1" /> : null}
        <label htmlFor="busca" className="sr-only">
          Buscar por nome ou matrícula
        </label>
        <Input
          id="busca"
          name="q"
          defaultValue={q}
          placeholder="Nome ou matrícula"
          className="h-11"
          autoComplete="off"
        />
        <Button type="submit" variant="outline" className="h-11 px-4">
          <Search aria-hidden />
          Buscar
        </Button>
      </form>

      <nav aria-label="Filtrar por status" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {filters.map((f) => {
          const active = f.value === status;
          return (
            <Link
              key={f.label}
              href={href({ status: f.value, page: undefined })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors",
                active
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card hover:bg-muted",
              )}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>

      {!belts.ok && result.items.length > 0 ? (
        <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível carregar a faixa atual agora: a lista mostra a faixa declarada no
            cadastro. Recarregue a página para tentar de novo.
          </span>
        </p>
      ) : null}

      {result.items.length === 0 ? (
        <div className="bg-card rounded-xl border p-8 text-center">
          <p className="font-semibold">
            {q || status
              ? "Nenhum aluno encontrado com esses filtros."
              : archived
                ? "Nenhum aluno arquivado."
                : "Nenhum aluno cadastrado ainda."}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            {q || status
              ? "Confira a busca ou mostre todos os alunos."
              : archived
                ? "Quando um aluno for arquivado, ele aparece aqui."
                : can.editStudents(membership.role)
                  ? "Cadastre o primeiro aluno para começar."
                  : "Quando a equipe cadastrar alunos, eles aparecem aqui."}
          </p>
          {q || status ? (
            <Button asChild variant="outline" className="mt-4 h-10">
              <Link href={archived ? `${base}?archived=1` : base}>Mostrar todos</Link>
            </Button>
          ) : null}
        </div>
      ) : (
        // min-w-0: um nome comprido (truncate) não pode alargar a coluna da página no celular.
        <ul className="bg-card min-w-0 divide-y rounded-xl border">
          {result.items.map((s) => {
            const age = ageOn(s.birthDate, today);
            const shown = displayBelt(
              belts.ok ? belts.value.get(s.id) : undefined,
              s.declaredBelt,
              s.declaredDegree,
            );
            return (
              <li key={s.id}>
                <Link
                  href={`${base}/${s.id}`}
                  className="hover:bg-muted/60 focus-visible:bg-muted/60 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5"
                >
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block truncate font-semibold">{s.fullName}</span>
                    <span className="text-muted-foreground block text-sm tabular-nums">
                      Matrícula {formatRegistration(s.registrationNumber)},{" "}
                      {age === 1 ? "1 ano" : `${age} anos`}
                    </span>
                  </span>
                  <span className="flex basis-40 flex-wrap items-center gap-x-2 gap-y-1">
                    <BeltChip belt={shown.belt} degree={shown.degree} />
                    {shown.declared ? (
                      <span className="text-muted-foreground text-xs">declarada</span>
                    ) : null}
                  </span>
                  <StudentStatusBadge status={s.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {result.pages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" className="h-10">
              <Link href={href({ page: String(page - 1) })}>Anterior</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm tabular-nums">
            Página {page} de {result.pages}
          </span>
          {page < result.pages ? (
            <Button asChild variant="outline" className="h-10">
              <Link href={href({ page: String(page + 1) })}>Próxima</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      <p className="text-sm">
        <Link
          className="text-primary underline-offset-4 hover:underline"
          href={archived ? base : `${base}?archived=1`}
        >
          {archived ? "Voltar para a lista principal" : "Ver alunos arquivados"}
        </Link>
      </p>
    </div>
  );
}
