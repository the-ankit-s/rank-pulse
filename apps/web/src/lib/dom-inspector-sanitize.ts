import {
  type PickedElementMessage,
  pickedElementMessageSchema,
} from "@repo/shared";

/**
 * Strips executable elements and inline event handlers before rendering inside
 * `<iframe srcdoc="..." sandbox="allow-scripts">` (NO `allow-same-origin`).
 */
export function stripUntrustedHtmlForInspector(rawHtml: string): string {
  let clean = rawHtml;
  // Remove script, noscript, iframe, object, embed, and base tags (with bodies where applicable).
  clean = clean.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  clean = clean.replace(/<script\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, "");
  clean = clean.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "");
  clean = clean.replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, "");
  clean = clean.replace(/<embed\b[^>]*\/?>/gi, "");
  clean = clean.replace(/<base\b[^>]*\/?>/gi, "");
  clean = clean.replace(
    /<meta\b[^>]*http-equiv\s*=\s*(['"]?)refresh\1[^>]*\/?>/gi,
    "",
  );
  // Strip inline event handlers (onclick=..., onerror=..., onload=..., etc.)
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  // Neutralize javascript: URLs in href/src/action attributes
  clean = clean.replace(
    /(\s+(?:href|src|action)\s*=\s*["']?)\s*javascript:[^"'\s>]*/gi,
    "$1#",
  );
  return clean;
}

const INSPECTOR_HELPER_SCRIPT = `<style id="__rm-inspector-style">
  .__rm-hover { outline: 2px solid #2563EB !important; outline-offset: -1px !important; background-color: rgba(37, 99, 235, 0.08) !important; cursor: crosshair !important; }
  .__rm-selected { outline: 2px solid #10B981 !important; outline-offset: -1px !important; background-color: rgba(16, 185, 129, 0.14) !important; }
</style>
<script>
(function() {
  var hovered = null;
  var selected = null;
  function escAttr(s) { return String(s).replace(/\\\\/g, "\\\\\\\\").replace(/'/g, "\\\\'"); }
  function shortText(el) { return (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 140); }
  function buildCssCandidates(el) {
    var out = [];
    var tag = el.tagName.toLowerCase();
    if (el.id) out.push("#" + el.id);
    if (el.getAttribute("data-field")) out.push(tag + "[data-field='" + el.getAttribute("data-field") + "']");
    var bg = el.getAttribute("bgcolor");
    if (bg) out.push(tag + "[bgcolor='" + bg + "']");
    if (el.classList && el.classList.length > 0) {
      var cls = Array.prototype.slice.call(el.classList).filter(function(c) { return c.indexOf("__rm-") !== 0; }).slice(0, 3);
      if (cls.length > 0) out.push(tag + "." + cls.join("."));
    }
    var parent = el.parentElement;
    if (parent && parent.id) {
      var idx = Array.prototype.indexOf.call(parent.children, el) + 1;
      out.push("#" + parent.id + " > " + tag + ":nth-child(" + idx + ")");
    }
    if (out.indexOf(tag) === -1) out.push(tag);
    return out.slice(0, 8);
  }
  function buildXPathCandidates(el) {
    var out = [];
    var tag = el.tagName.toLowerCase();
    if (el.id) out.push("//" + tag + "[@id='" + escAttr(el.id) + "']");
    if (el.getAttribute("data-field")) out.push("//" + tag + "[@data-field='" + escAttr(el.getAttribute("data-field")) + "']");
    var txt = shortText(el);
    if (tag === "td" && el.parentElement && el.parentElement.tagName.toLowerCase() === "tr") {
      var cells = Array.prototype.slice.call(el.parentElement.children);
      var ci = cells.indexOf(el);
      if (ci > 0) {
        var prevTxt = shortText(cells[ci - 1]).slice(0, 32);
        if (prevTxt) out.push("//tr[contains(.,'" + escAttr(prevTxt) + "')]/td[" + (ci + 1) + "]");
      }
    }
    if (txt && txt.length <= 40) out.push("//" + tag + "[contains(.,'" + escAttr(txt) + "')]");
    if (el.getAttribute("bgcolor")) out.push("//" + tag + "[@bgcolor='" + escAttr(el.getAttribute("bgcolor")) + "']");
    if (out.length === 0) out.push("//" + tag);
    return out.slice(0, 8);
  }
  document.addEventListener("mouseover", function(e) {
    var t = e.target;
    if (!t || !t.classList || t === document.body || t === document.documentElement) return;
    if (hovered && hovered !== selected) hovered.classList.remove("__rm-hover");
    hovered = t;
    if (hovered !== selected) hovered.classList.add("__rm-hover");
  }, true);
  document.addEventListener("mouseout", function(e) {
    var t = e.target;
    if (t && t.classList) t.classList.remove("__rm-hover");
  }, true);
  document.addEventListener("click", function(e) {
    e.preventDefault();
    e.stopPropagation();
    var t = e.target;
    if (!t || !t.tagName) return;
    if (selected) selected.classList.remove("__rm-selected");
    selected = t;
    selected.classList.remove("__rm-hover");
    selected.classList.add("__rm-selected");
    var img = t.tagName.toLowerCase() === "img" ? t.getAttribute("src") : (t.querySelector ? (t.querySelector("img") && t.querySelector("img").getAttribute("src")) : "");
    window.parent.postMessage({
      type: "RANKMITRA_ELEMENT_PICKED",
      tag: t.tagName.toLowerCase(),
      textPreview: shortText(t),
      cssCandidates: buildCssCandidates(t),
      xpathCandidates: buildXPathCandidates(t),
      hasBgColor: t.getAttribute("bgcolor") || undefined,
      imageSrc: img || undefined
    }, "*");
  }, true);
})();
</script>`;

/**
 * Produces the complete sandboxed `srcdoc` HTML string for the DOM Inspector iframe.
 */
export function buildInspectorSrcDoc(rawHtml: string): string {
  const sanitized = stripUntrustedHtmlForInspector(rawHtml);
  if (/<\/body>/i.test(sanitized)) {
    return sanitized.replace(/<\/body>/i, `${INSPECTOR_HELPER_SCRIPT}</body>`);
  }
  return `${sanitized}${INSPECTOR_HELPER_SCRIPT}`;
}

/**
 * Validates an incoming `postMessage` event from the sandboxed iframe using both
 * strict `event.source` identity check and Zod schema parsing.
 */
export function parsePickedElementEvent(
  event: { source: unknown; data: unknown },
  expectedWindow: unknown,
): PickedElementMessage | null {
  if (!expectedWindow || event.source !== expectedWindow) return null;
  const parsed = pickedElementMessageSchema.safeParse(event.data);
  if (!parsed.success) return null;
  return parsed.data;
}
