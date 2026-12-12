import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    server: {
      deps: {
        inline: ["next-auth"],
      },
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "lcov"],
      include: [
        "src/app/api/**/*.ts",
        "src/app/u/**/route.ts",
        "src/instrumentation.ts",
        "src/lib/**/*.ts",
        "src/services/**/*.ts",
        "src/agent/**/*.ts",
      ],
      exclude: ["src/lib/prisma.ts"],
      thresholds: {
        lines: 75,
      },
    },
  },
});

