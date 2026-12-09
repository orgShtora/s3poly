import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Test files the offline suites run. src/integration-r2.test.ts needs
    // real R2 credentials, so package.json scripts name the offline files
    // explicitly and never rely on this discovery alone.
    include: ["src/**/*.test.ts"],
    globals: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      // Coverage measures non-test source only.
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      // Thresholds enforced by bun run test; dropping below fails CI.
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});
