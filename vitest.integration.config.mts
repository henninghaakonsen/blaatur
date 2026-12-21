import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Integrasjonstester mot ekte Postgres (Testcontainers, krever Docker). `npm run test:integration`
// Alternativt: TEST_DATABASE_URL=postgres://… mot en tom database du har selv.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 180_000, // første kjøring laster ned Postgres-imaget
    fileParallelism: false,
  },
});
