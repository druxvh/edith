import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Some of these draw thousands of pictures, and a small or busy computer needs time for that.
  test: { testTimeout: 60_000 },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Next swaps this marker out at build time; tests have no client bundle to protect.
      "server-only": path.resolve(import.meta.dirname, "src/lib/server/server-only.stub.ts"),
    },
  },
});
