import type { Cheerio, CheerioAPI } from "cheerio";

export type DomNode = Parameters<CheerioAPI["contains"]>[0];
export interface DomElement {
  type: "tag";
  tagName: string;
}

function isElementNode(node: unknown): node is DomElement {
  return (
    typeof node === "object" &&
    node !== null &&
    (node as { type?: string }).type === "tag" &&
    typeof (node as { tagName?: string }).tagName === "string"
  );
}

const MAX_XPATH_LENGTH = 300;
const MAX_XPATH_STEPS = 20;

interface ParsedStep {
  axis:
    | "descendant"
    | "child"
    | "following-sibling"
    | "preceding-sibling"
    | "parent";
  nodeTest: string;
  predicates: string[];
}

export interface XPathResult {
  values: string[];
  elements: DomNode[];
}

function splitXPathSteps(expr: string): ParsedStep[] {
  const trimmed = expr.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_XPATH_LENGTH) {
    throw new Error(`Invalid XPath expression length: ${trimmed.length}`);
  }

  let input = trimmed;
  if (input.startsWith(".")) {
    input = input.slice(1);
  }

  const steps: ParsedStep[] = [];
  let i = 0;

  while (i < input.length) {
    if (steps.length >= MAX_XPATH_STEPS) {
      throw new Error(`XPath expression exceeds ${MAX_XPATH_STEPS} steps`);
    }

    let axis: ParsedStep["axis"] = "child";
    if (input.startsWith("//", i)) {
      axis = "descendant";
      i += 2;
    } else if (input.startsWith("/", i)) {
      axis = "child";
      i += 1;
    } else if (i === 0) {
      axis = "child";
    }

    let segment = "";
    let bracketDepth = 0;
    let quote: string | null = null;
    while (i < input.length) {
      const ch = input[i] ?? "";
      if (quote) {
        segment += ch;
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        segment += ch;
        i++;
        continue;
      }
      if (ch === "[") {
        bracketDepth++;
        segment += ch;
        i++;
        continue;
      }
      if (ch === "]") {
        bracketDepth--;
        segment += ch;
        i++;
        continue;
      }
      if (ch === "/" && bracketDepth === 0) break;
      segment += ch;
      i++;
    }

    if (!segment) continue;

    const axisMatch =
      /^(following-sibling|preceding-sibling|parent|child|descendant)::(.+)$/.exec(
        segment,
      );
    let body = segment;
    if (axisMatch) {
      axis = axisMatch[1] as ParsedStep["axis"];
      body = axisMatch[2] ?? "*";
    }

    const predicates: string[] = [];
    let nodeTest = body;
    const firstBracket = body.indexOf("[");
    if (firstBracket !== -1) {
      nodeTest = body.slice(0, firstBracket).trim() || "*";
      let rest = body.slice(firstBracket);
      while (rest.startsWith("[")) {
        const end = rest.indexOf("]");
        if (end === -1) {
          throw new Error(`Unterminated XPath predicate in "${expr}"`);
        }
        predicates.push(rest.slice(1, end).trim());
        rest = rest.slice(end + 1).trim();
      }
    }

    steps.push({ axis, nodeTest, predicates });
  }

  return steps;
}

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function matchesTag(el: DomElement, nodeTest: string): boolean {
  if (nodeTest === "*") return true;
  return el.tagName.toLowerCase() === nodeTest.toLowerCase();
}

function applyPredicates(
  $: CheerioAPI,
  elements: DomNode[],
  predicates: string[],
): DomNode[] {
  let current = elements;
  for (const predicate of predicates) {
    if (/^\d+$/.test(predicate)) {
      const idx = Number(predicate) - 1;
      const item = current[idx];
      current = item ? [item] : [];
      continue;
    }

    const attrEqMatch = /^@([a-zA-Z0-9_-]+)\s*=\s*(['"].*['"])$/.exec(
      predicate,
    );
    if (attrEqMatch) {
      const attr = attrEqMatch[1] ?? "";
      const expected = unquote(attrEqMatch[2] ?? "");
      current = current.filter((el) => $(el).attr(attr) === expected);
      continue;
    }

    const containsAttrMatch =
      /^contains\(\s*@([a-zA-Z0-9_-]+)\s*,\s*(['"].*['"])\s*\)$/.exec(
        predicate,
      );
    if (containsAttrMatch) {
      const attr = containsAttrMatch[1] ?? "";
      const needle = unquote(containsAttrMatch[2] ?? "");
      current = current.filter((el) =>
        ($(el).attr(attr) ?? "").includes(needle),
      );
      continue;
    }

    const containsTextMatch =
      /^contains\(\s*(?:\.|text\(\)|normalize-space\(\.?\))\s*,\s*(['"].*['"])\s*\)$/.exec(
        predicate,
      );
    if (containsTextMatch) {
      const needle = unquote(containsTextMatch[1] ?? "");
      current = current.filter((el) =>
        $(el).text().replace(/\s+/g, " ").includes(needle),
      );
      continue;
    }

    const textEqMatch =
      /^(?:\.|text\(\)|normalize-space\(\.?\))\s*=\s*(['"].*['"])$/.exec(
        predicate,
      );
    if (textEqMatch) {
      const expected = unquote(textEqMatch[1] ?? "");
      current = current.filter(
        (el) => $(el).text().replace(/\s+/g, " ").trim() === expected,
      );
      continue;
    }

    const attrExistsMatch = /^@([a-zA-Z0-9_-]+)$/.exec(predicate);
    if (attrExistsMatch) {
      const attr = attrExistsMatch[1] ?? "";
      current = current.filter((el) => $(el).attr(attr) !== undefined);
      continue;
    }

    throw new Error(`Unsupported XPath predicate: "[${predicate}]"`);
  }
  return current;
}

/**
 * Evaluates a safe, bounded XPath-1.0 subset against a Cheerio document or scope element.
 * Supports descendant/child/sibling/parent axes, tag wildcards, positional predicates,
 * attribute/text equality & contains(), and trailing /text() or /@attr extraction.
 */
export function evaluateXPath(
  $: CheerioAPI,
  expr: string,
  scope?: Cheerio<DomNode>,
): XPathResult {
  const steps = splitXPathSteps(expr);
  let elements: DomNode[] = scope
    ? scope.toArray().filter((node) => isElementNode(node))
    : [];
  let isRootSeed = !scope;

  for (let sIdx = 0; sIdx < steps.length; sIdx++) {
    const step = steps[sIdx];
    if (!step) continue;

    if (step.nodeTest === "text()" && sIdx === steps.length - 1) {
      return {
        elements,
        values: elements.map((el) => $(el).text()),
      };
    }
    if (step.nodeTest.startsWith("@") && sIdx === steps.length - 1) {
      const attr = step.nodeTest.slice(1);
      return {
        elements,
        values: elements
          .map((el) => $(el).attr(attr))
          .filter((v): v is string => v !== undefined),
      };
    }

    const next: DomNode[] = [];
    const seen = new Set<DomNode>();
    const pushUnique = (node: DomNode) => {
      if (!seen.has(node)) {
        seen.add(node);
        next.push(node);
      }
    };

    if (isRootSeed) {
      isRootSeed = false;
      const rootNodes =
        step.axis === "descendant"
          ? $("*").toArray()
          : $.root().children().toArray();
      for (const node of rootNodes) {
        if (isElementNode(node) && matchesTag(node, step.nodeTest)) {
          pushUnique(node);
        }
      }
    } else {
      for (const el of elements) {
        const $el = $(el);
        let candidates: DomNode[] = [];
        switch (step.axis) {
          case "descendant":
            candidates = $el.find("*").toArray();
            break;
          case "child":
            candidates = $el.children().toArray();
            break;
          case "following-sibling":
            candidates = $el.nextAll().toArray();
            break;
          case "preceding-sibling":
            candidates = $el.prevAll().toArray();
            break;
          case "parent":
            candidates = $el.parent().toArray();
            break;
        }
        for (const node of candidates) {
          if (isElementNode(node) && matchesTag(node, step.nodeTest)) {
            pushUnique(node);
          }
        }
      }
    }

    elements = applyPredicates($, next, step.predicates);
  }

  return {
    elements,
    values: elements.map((el) => $(el).text()),
  };
}
