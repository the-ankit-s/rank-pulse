import { existsSync, readFileSync } from "node:fs";
import { basename, extname, isAbsolute, relative, resolve } from "node:path";
import {
  generateRandomEncKey,
  generateSheetPayload,
  normalizeEncKey,
  SSC_PART_META,
  SSC_PARTS,
  type SscPartNumber,
} from "./generator";
import {
  DEFAULT_TEMPLATE_DIR,
  listLoadedTemplates,
  OFFICIAL_BASE_PATH,
  renderPatchedSscHtml,
} from "./template-patcher";

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function parsePartFromPathname(pathname: string): SscPartNumber | null {
  const lower = pathname.toLowerCase();
  if (lower.endsWith("/viewcandresponse.aspx")) return 1;
  if (lower.endsWith("/viewcandresponse2.aspx")) return 2;
  if (lower.endsWith("/viewcandresponse3.aspx")) return 3;
  if (lower.endsWith("/viewcandresponse4.aspx")) return 4;
  return null;
}

function getEncKeyParam(searchParams: URLSearchParams): string | null {
  for (const [k, v] of searchParams.entries()) {
    if (k.toLowerCase() === "enckey") return v;
  }
  return null;
}

function renderIndexHtml(baseUrl: string, sampleKey: string): string {
  const summary = generateSheetPayload(sampleKey, 1);
  const partLinks = SSC_PARTS.map((p) => {
    const meta = SSC_PART_META[p];
    const url = `${OFFICIAL_BASE_PATH}/${meta.urlFile}?enckey=${encodeURIComponent(sampleKey)}`;
    return `<li><strong>${meta.label}</strong> (${meta.subjectName}, Q${meta.firstQuestionNo}–${meta.firstQuestionNo + meta.questionCount - 1}): <a href="${url}">${baseUrl}${url}</a></li>`;
  }).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Mock SSC CPO 2026 Answer Key Server</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 40px auto; padding: 0 20px; line-height: 1.5; color: #111; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 18px 20px; margin: 16px 0; }
    .btn { display: inline-block; background: #007bff; color: #fff; padding: 8px 14px; border-radius: 6px; text-decoration: none; font-weight: 600; border: 0; cursor: pointer; }
    input[type="text"] { padding: 8px 10px; border: 1px solid #d1d5db; border-radius: 6px; width: 260px; font-family: monospace; }
    li { margin: 8px 0; word-break: break-all; }
  </style>
</head>
<body>
  <h1>Mock SSC CPO 2026 Answer Key Server</h1>
  <p>Deterministic Eduquity (<code>cbexams.com</code>) response sheets backed by your saved local templates. Pasting the same URL always returns the exact same student details and answer key.</p>

  <div class="card">
    <a class="btn" href="/random">Generate New Random Answer Key</a>
    <form style="display:inline-block;margin-left:12px;" method="GET" action="${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx">
      <input type="text" name="enckey" value="${sampleKey}" placeholder="Enter enckey seed" />
      <button class="btn" type="submit" style="background:#111827;">Open enckey</button>
    </form>
  </div>

  <div class="card">
    <h2 style="margin-top:0;">Sample Deterministic Links (<code>enckey=${sampleKey}</code>)</h2>
    <p>Candidate: <strong>${summary.profile.candidateName}</strong> · Roll: <code>${summary.profile.rollNumber}</code> · Shift: ${summary.profile.testTimeAndShift} · Overall Raw: <strong>${summary.overall.rawScore}</strong> (${summary.overall.right}R / ${summary.overall.wrong}W / ${summary.overall.unattempted}U)</p>
    <ul>
      ${partLinks}
    </ul>
    <p>Ground-truth JSON: <a href="${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=${encodeURIComponent(sampleKey)}&format=json">?format=json</a></p>
  </div>
</body>
</html>`;
}

export function createMockSscHandler(options?: {
  templateDir?: string;
  port?: number;
}) {
  const templateDir =
    options?.templateDir ??
    process.env.SSC_TEMPLATE_DIR ??
    DEFAULT_TEMPLATE_DIR;
  const port = options?.port ?? Number(process.env.MOCK_SSC_PORT ?? 4010);

  return (req: Request): Response => {
    const url = new URL(req.url);
    const { pathname, searchParams } = url;

    if (pathname === "/health") {
      const loaded = listLoadedTemplates(templateDir);
      return Response.json({
        status: loaded.length === 4 ? "ok" : "degraded",
        templatesLoaded: loaded.length,
        parts: loaded,
        port,
      });
    }

    if (pathname === "/") {
      const sampleKey = normalizeEncKey(
        getEncKeyParam(searchParams) ?? "1NkhnqSVJ4Pzudrwqas",
      );
      return new Response(renderIndexHtml(url.origin, sampleKey), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (pathname === "/random") {
      const newKey = generateRandomEncKey();
      return Response.redirect(
        `${url.origin}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=${encodeURIComponent(newKey)}`,
        302,
      );
    }

    // Serve static CSS/image assets from the corresponding *_files folder safely.
    const assetMatch = /^\/assets\/([1-4])\/(.+)$/.exec(pathname);
    if (assetMatch) {
      const part = Number(assetMatch[1]) as SscPartNumber;
      const rawName = decodeURIComponent(assetMatch[2] ?? "");
      if (rawName.includes("disable_rightclick")) {
        return new Response("", {
          status: 200,
          headers: { "Content-Type": "application/javascript; charset=utf-8" },
        });
      }
      const safeName = basename(rawName);
      if (
        safeName !== rawName ||
        !safeName ||
        safeName === "." ||
        safeName === ".."
      ) {
        return new Response("Forbidden", { status: 403 });
      }
      const root = resolve(templateDir, SSC_PART_META[part].assetsDir);
      const target = resolve(root, safeName);
      const rel = relative(root, target);
      if (rel.startsWith("..") || isAbsolute(rel) || !existsSync(target)) {
        return new Response("Not Found", { status: 404 });
      }
      const ext = extname(safeName).toLowerCase();
      return new Response(readFileSync(target), {
        headers: {
          "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Serve PART-A..PART-D Eduquity HTML (or JSON ground truth when ?format=json).
    const part = parsePartFromPathname(pathname);
    if (part !== null) {
      const enckey = normalizeEncKey(getEncKeyParam(searchParams));
      const payload = generateSheetPayload(enckey, part);

      if (searchParams.get("format") === "json") {
        return Response.json(payload);
      }

      const html = renderPatchedSscHtml({
        templateDir,
        payload,
        part,
      });
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (pathname.toLowerCase().endsWith("/challenge_item.aspx")) {
      const qno = searchParams.get("qno") ?? "?";
      const enckey = normalizeEncKey(getEncKeyParam(searchParams));
      return new Response(
        `<!doctype html><html><body style="font-family:system-ui;padding:24px;"><h2>Mock Challenge Placeholder</h2><p>Question #${qno} · <code>enckey=${enckey}</code></p><p><a href="javascript:history.back()">← Back to Response Sheet</a></p></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    return new Response("Not Found", { status: 404 });
  };
}

if (import.meta.main) {
  const port = Number(process.env.MOCK_SSC_PORT ?? 4010);
  const templateDir = process.env.SSC_TEMPLATE_DIR ?? DEFAULT_TEMPLATE_DIR;
  const loaded = listLoadedTemplates(templateDir);
  if (loaded.length === 0) {
    console.error(
      `[mock-ssc-server] No templates found in "${templateDir}". Set SSC_TEMPLATE_DIR.`,
    );
    process.exit(1);
  }

  const server = Bun.serve({
    port,
    fetch: createMockSscHandler({ templateDir, port }),
  });

  console.log(
    `[mock-ssc-server] Listening at http://localhost:${server.port} (${loaded.length}/4 templates loaded)`,
  );
  console.log(
    `[mock-ssc-server] Part A: http://localhost:${server.port}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas`,
  );
  console.log(
    `[mock-ssc-server] Random: http://localhost:${server.port}/random`,
  );
}
