import { load } from "cheerio";

export interface SkeletonOptions {
  /** Maximum output lines (default: 250). */
  maxLines?: number;
  /** Collapse consecutive identical sibling tags (default: true). */
  collapseRepeats?: boolean;
}

/**
 * Generates a text-free DOM outline of an HTML response sheet so admins can
 * author declarative CSS/XPath selectors without exposing student text values.
 */
export function generateDomSkeleton(
  html: string,
  options?: SkeletonOptions,
): { skeleton: string; lineCount: number } {
  const maxLines = options?.maxLines ?? 250;
  const collapseRepeats = options?.collapseRepeats ?? true;

  const $ = load(html, { xmlMode: false });
  const lines: string[] = [];

  function attrSummary(el: ReturnType<typeof $>): string {
    const attrs: string[] = [];
    const id = el.attr("id");
    const cls = el.attr("class");
    if (id) attrs.push(`#${id}`);
    if (cls) {
      attrs.push(`.${cls.trim().replace(/\s+/g, ".")}`);
    }
    return attrs.join("");
  }

  function walk(el: ReturnType<typeof $>, depth: number): void {
    if (lines.length >= maxLines || el.length === 0) return;
    const indent = "  ".repeat(depth);
    const tag = el.prop("tagName")?.toLowerCase() ?? "?";
    lines.push(`${indent}<${tag}${attrSummary(el)}>`);

    const children = el.children().toArray();
    if (!collapseRepeats) {
      for (const child of children) {
        if (lines.length >= maxLines) break;
        walk($(child), depth + 1);
      }
      return;
    }

    let i = 0;
    while (i < children.length && lines.length < maxLines) {
      const child = children[i];
      if (!child) {
        i++;
        continue;
      }
      const childEl = $(child);
      const childTag = childEl.prop("tagName")?.toLowerCase() ?? "?";
      let runLength = 1;
      while (
        i + runLength < children.length &&
        $(children[i + runLength])
          .prop("tagName")
          ?.toLowerCase() === childTag
      ) {
        runLength++;
      }
      if (runLength > 2) {
        walk(childEl, depth + 1);
        lines.push(`${indent}  … ×${runLength - 1} more <${childTag}>`);
        i += runLength;
      } else {
        walk(childEl, depth + 1);
        i++;
      }
    }
  }

  const root = $("body");
  walk(root.length > 0 ? root : $.root(), 0);

  if (lines.length >= maxLines) {
    lines.push(`… (truncated at ${maxLines} lines)`);
  }

  return {
    skeleton: lines.join("\n"),
    lineCount: lines.length,
  };
}
