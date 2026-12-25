import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Next swaps this marker out at build time; tests have no client bundle to protect.
      "server-only": path.resolve(import.meta.dirname, "src/lib/server/server-only.stub.ts"),
    },
  },
});
