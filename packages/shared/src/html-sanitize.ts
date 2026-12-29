/**
 * Pure string HTML sanitizer for read-only preview/inspector iframes.
 * Removes executable elements, embedded active content, form targets, inline
 * event handlers, and dangerous URL schemes while keeping static tables/styles intact.
 *
 * NOTE: Never use this to overwrite or redact stored student `.html` captures.
 * Only invoke in memory when serving preview responses or iframe `srcDoc`.
 */
export function stripUntrustedHtmlForPreview(rawHtml: string): string {
  let clean = rawHtml;
  clean = clean.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  clean = clean.replace(/<script\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, "");
  clean = clean.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "");
  clean = clean.replace(/<iframe\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, "");
  clean = clean.replace(/<object\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<embed\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<base\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<form\b[^>]*>/gi, "<div>");
  clean = clean.replace(/<\/form\s*>/gi, "</div>");
  clean = clean.replace(/<link\b[^>]*rel\s*=\s*(['"]?)import\1[^>]*\/?>/gi, "");
  clean = clean.replace(
    /<meta\b[^>]*http-equiv\s*=\s*(['"]?)refresh\1[^>]*\/?>/gi,
    "",
  );
  // Strip inline event handlers (onclick=..., onerror=..., onload=..., etc.)
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  // Strip nested srcdoc attributes
  clean = clean.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  // Neutralize javascript:, vbscript:, and data:text/html URLs in href/src/action/formaction
  clean = clean.replace(
    /(\s+(?:href|src|action|formaction)\s*=\s*["']?)\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"'\s>]*/gi,
    "$1#",
  );
  return clean;
}
