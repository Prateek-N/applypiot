import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __APP_URL__: JSON.stringify("http://localhost:3000") },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
  },
});
