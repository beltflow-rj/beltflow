"use client";

import type { ReactNode } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";

/** O rótulo de um link para a chamada. Com a academia suspensa ou encerrada, só dá para ver. */
export function RollLinkLabel({ children }: { children: ReactNode }) {
  return useAcademyReadOnly() ? "Ver chamada" : children;
}
