import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(process.cwd(), "apps/web/src");
const ALLOWLIST_FILES = new Set([
  "app/globals.css",
  "lib/canvas-theme.ts",
  "app/global-error.tsx",
]);

const HARDCODED_COLOR_RE =
  /(?<![a-z-])(bg-white|text-white|bg-black|text-black|(?:bg|text|border|ring|from|to|via|fill|stroke|divide|accent)-(?:slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)(?:-\d{2,3})?(?:\/\d{1,3})?|#[0-9a-fA-F]{3,8}\b)/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|css)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk(ROOT);
const findings: Array<{ file: string; count: number; samples: string[] }> = [];
let totalHits = 0;

for (const file of files) {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  if (ALLOWLIST_FILES.has(rel)) continue;
  const content = readFileSync(file, "utf8");
  const matches = content.match(HARDCODED_COLOR_RE);
  if (matches && matches.length > 0) {
    totalHits += matches.length;
    findings.push({
      file: rel,
      count: matches.length,
      samples: [...new Set(matches)].slice(0, 5),
    });
  }
}

findings.sort((a, b) => b.count - a.count);

if (findings.length === 0) {
  console.log(
    "[PASS] Design token check: 0 hardcoded color hits across apps/web/src",
  );
  process.exit(0);
}

console.log(
  `[FAIL] Design token check: ${totalHits} hardcoded color hit(s) in ${findings.length} file(s)`,
);
for (const f of findings) {
  console.log(
    `  ${String(f.count).padStart(4)}  ${f.file}  (${f.samples.join(", ")})`,
  );
}
process.exit(1);
