"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button
      type="button"
      variant="outline"
      className="bg-card h-11 rounded-full px-4"
      onClick={() => window.print()}
    >
      <Printer aria-hidden />
      Imprimir
    </Button>
  );
}
