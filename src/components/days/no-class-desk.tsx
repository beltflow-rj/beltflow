"use client";

import { PencilLine } from "lucide-react";
import { createContext, type ReactNode, use, useState } from "react";

import { RowResults } from "@/components/app/row-results";
import { Button } from "@/components/ui/button";
import type { NoClassPeriod } from "@/lib/days/domain";

/** Desfeito um registro de vários dias: as datas dele estão no formulário. */
export type UndoneReply = { severalDays: true };

/** O primeiro campo de Registrar. */
export const NO_CLASS_START_ID = "no-class-start";

const DeskContext = createContext<{
  undone: NoClassPeriod | null;
  setUndone: (period: NoClassPeriod) => void;
}>({ undone: null, setUndone: () => {} });

/** O registro de vários dias que a pessoa acabou de desfazer: ele volta ao formulário, para tirar só alguns dias. */
export const useUndonePeriod = () => use(DeskContext).undone;
export const useReportUndone = () => use(DeskContext).setUndone;

/** Dias sem aula: o formulário e a lista, que passa a ele o que foi desfeito. */
export function NoClassDesk({ children }: { children: ReactNode }) {
  const [undone, setUndone] = useState<NoClassPeriod | null>(null);
  return <DeskContext value={{ undone, setUndone }}>{children}</DeskContext>;
}

/** Os registros, com a resposta do que foi desfeito e, se eram vários dias, o caminho de volta ao formulário. */
export function NoClassRows({
  present,
  children,
}: {
  present: readonly string[];
  children: ReactNode;
}) {
  const toForm = () => {
    const field = document.getElementById(NO_CLASS_START_ID);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  };
  return (
    <RowResults
      present={present}
      after={(state) =>
        (state.data as UndoneReply | undefined)?.severalDays ? (
          <div className="mt-2 grid gap-2">
            <p className="text-sm text-pretty">
              Eram só alguns dias? As datas antigas já estão em Registrar: deixe só as que continuam
              sem aula.
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-fit rounded-full px-4"
              onClick={toForm}
            >
              <PencilLine aria-hidden />
              Mudar as datas
            </Button>
          </div>
        ) : null
      }
    >
      {children}
    </RowResults>
  );
}
