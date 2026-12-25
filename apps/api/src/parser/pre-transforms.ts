import type { HtmlPreTransform } from "@repo/shared";
import { load } from "cheerio";

/**
 * Applies declarative HTML cleanup strictly on an in-memory copy for DOM parsing.
 * NEVER use the output of this function to overwrite or strip stored raw `.html` captures.
 */
export function applyHtmlPreTransforms(
  html: string,
  transforms?: readonly HtmlPreTransform[],
): string {
  if (!transforms || transforms.length === 0) return html;

  let result = html;
  const domRemovals = new Set<HtmlPreTransform>();

  for (const t of transforms) {
    if (t === "strip_comments") {
      result = result.replace(/<!--[\s\S]*?-->/g, "");
    } else {
      domRemovals.add(t);
    }
  }

  if (domRemovals.size === 0) return result;

  const $ = load(result, { xmlMode: false });
  if (domRemovals.has("strip_scripts")) $("script").remove();
  if (domRemovals.has("strip_styles")) $("style").remove();
  if (domRemovals.has("strip_hidden")) {
    $("[style]").each((_i, el) => {
      const style = $(el).attr("style") ?? "";
      if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) {
        $(el).remove();
      }
    });
    $("[hidden]").remove();
  }

  return $.html();
}
