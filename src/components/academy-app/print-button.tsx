"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PrintSheetButton() {
  return (
    <Button type="button" className="h-12 rounded-full px-6" onClick={() => window.print()}>
      <Printer aria-hidden />
      Imprimir
    </Button>
  );
}
