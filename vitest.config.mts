import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Enhetstester: raske, uten database. `npm test`
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
