import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Vitest 全局初始化：仅针对独立测试库 prisma/test.db 同步最新 Schema，确保正式库 prisma/dev.db 零触碰、零污染。
 */
export default function setupTestDb() {
  const prismaCli = path.resolve(
    process.cwd(),
    "node_modules/prisma/build/index.js"
  );
  execFileSync(
    process.execPath,
    [prismaCli, "db", "push", "--skip-generate", "--accept-data-loss"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: "file:./test.db",
      },
      stdio: "pipe",
    }
  );
}
