import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const dir = ".next/static/css";
const files = readdirSync(dir,{ recursive: true }).filter(s => s.endsWith(".css"));
const css = files.map(f => readFileSync(join(dir, f), "utf8")).join("");
const missing = [".bg-primary", ".bg-surface", ".text-ink"].filter(s => !css.includes(s));
const raw = ["@theme", "@tailwind"].filter(s => css.includes(s));
console.log({ files, chars: css.length, missing, raw });
if (!files.length || missing.length || raw.length) process.exitCode = 1;
