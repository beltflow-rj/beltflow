"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { MissingStudent } from "@/lib/notices/reach";

const FIRST = 20;

/** Os alunos que ainda não recebem, de um motivo só. Cada nome leva à ficha. */
export function ReachList({
  slug,
  students,
}: {
  slug: string;
  students: readonly MissingStudent[];
}) {
  const [all, setAll] = useState(false);
  const shown = all ? students : students.slice(0, FIRST);
  return (
    <div className="grid gap-3">
      <ul className="divide-border/70 grid divide-y">
        {shown.map(({ id, name, readers }) => (
          <li key={id} className="min-w-0">
            <Link
              href={`/app/${slug}/students/${id}#portal`}
              prefetch={false}
              className="hover:text-brand focus-visible:ring-ring/50 grid min-h-11 content-center rounded-md py-1.5 outline-none focus-visible:ring-3"
            >
              <span className="font-semibold wrap-anywhere">{name}</span>
              {readers.length > 0 ? (
                <span className="text-muted-foreground text-sm wrap-anywhere">
                  Quem lê: {readers.join(" e ")}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {students.length > shown.length ? (
        <Button
          type="button"
          variant="outline"
          className="bg-card h-11 w-fit rounded-full px-5"
          onClick={() => setAll(true)}
        >
          Mostrar os {students.length}
        </Button>
      ) : null}
    </div>
  );
}
