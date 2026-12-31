import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.spec.ts", "tests/**/*.test.ts"],
    globals: false,
    // 自动化测试统一使用独立物理隔离的 SQLite 库（prisma/test.db），绝不触碰或污染正式库 prisma/dev.db
    globalSetup: ["./tests/setup-test-db.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: "file:./test.db",
      AI_API_KEY: "",
      LLM_API_KEY: "",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
