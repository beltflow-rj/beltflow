import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/shift-clock.ts"],
    // Compilar uma página ou desenhar um PDF passa dos 5 s do padrão quando a máquina roda outras coisas junto.
    testTimeout: 30_000,
  },
});
