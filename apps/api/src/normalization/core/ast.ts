import {
  NORMALIZATION_FUNCTIONS,
  NORMALIZATION_VARIABLES,
  type NormalizationVariable,
} from "@repo/shared";

const MAX_EXPRESSION_LENGTH = 500;
const MAX_AST_DEPTH = 24;

const ALLOWED_VARIABLES = new Set<string>(NORMALIZATION_VARIABLES);
const ALLOWED_FUNCTIONS = new Set<string>(NORMALIZATION_FUNCTIONS);

export type NormalizationFunctionName =
  (typeof NORMALIZATION_FUNCTIONS)[number];

export type AstNode =
  | { type: "number"; raw: string }
  | { type: "variable"; name: NormalizationVariable }
  | { type: "unary"; op: "+" | "-"; operand: AstNode }
  | {
      type: "binary";
      op: "+" | "-" | "*" | "/" | "^";
      left: AstNode;
      right: AstNode;
    }
  | { type: "call"; name: NormalizationFunctionName; args: AstNode[] };

type Token =
  | { type: "number"; value: string }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" }
  | { type: "eof" };

export class AstValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AstValidationError";
  }
}

function tokenize(input: string): Token[] {
  if (input.length === 0 || input.length > MAX_EXPRESSION_LENGTH) {
    throw new AstValidationError(
      `Expression length must be between 1 and ${MAX_EXPRESSION_LENGTH}`,
    );
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i] ?? "";
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(input[i + 1] ?? ""))) {
      let raw = "";
      let dotCount = 0;
      while (i < input.length) {
        const c = input[i] ?? "";
        if (c === ".") {
          dotCount++;
          if (dotCount > 1) {
            throw new AstValidationError(
              `Invalid number literal at index ${i}`,
            );
          }
          raw += c;
          i++;
        } else if (/[0-9]/.test(c)) {
          raw += c;
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: "number", value: raw });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = "";
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i] ?? "")) {
        ident += input[i] ?? "";
        i++;
      }
      tokens.push({ type: "ident", value: ident });
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }

    throw new AstValidationError(`Disallowed character "${ch}" at index ${i}`);
  }

  tokens.push({ type: "eof" });
  return tokens;
}

function validateFunctionArity(
  name: NormalizationFunctionName,
  argCount: number,
): void {
  switch (name) {
    case "abs":
    case "sqrt":
      if (argCount !== 1) {
        throw new AstValidationError(`${name}() expects exactly 1 argument`);
      }
      break;
    case "round":
      if (argCount !== 1 && argCount !== 2) {
        throw new AstValidationError(`${name}() expects 1 or 2 arguments`);
      }
      break;
    case "clamp":
      if (argCount !== 3) {
        throw new AstValidationError(`${name}() expects exactly 3 arguments`);
      }
      break;
    case "min":
    case "max":
      if (argCount < 2) {
        throw new AstValidationError(`${name}() expects at least 2 arguments`);
      }
      break;
  }
}

/**
 * Parses a normalization formula into a strictly whitelisted AST.
 * Precedence: `^` (right-assoc) > unary `+`/`-` > `*`/`/` > `+`/`-`.
 */
export function parseNormalizationAst(expression: string): AstNode {
  const tokens = tokenize(expression.trim());
  let pos = 0;

  const peek = (): Token => tokens[pos] ?? { type: "eof" };
  const consume = (): Token => {
    const tok = tokens[pos] ?? { type: "eof" };
    pos++;
    return tok;
  };

  function parseExpression(depth: number): AstNode {
    if (depth > MAX_AST_DEPTH) {
      throw new AstValidationError(
        `Expression exceeds max nesting depth (${MAX_AST_DEPTH})`,
      );
    }
    return parseAdditive(depth);
  }

  function parseAdditive(depth: number): AstNode {
    let left = parseMultiplicative(depth);
    while (true) {
      const tok = peek();
      if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
        consume();
        const right = parseMultiplicative(depth);
        left = { type: "binary", op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseMultiplicative(depth: number): AstNode {
    let left = parseUnary(depth);
    while (true) {
      const tok = peek();
      if (tok.type === "op" && (tok.value === "*" || tok.value === "/")) {
        consume();
        const right = parseUnary(depth);
        left = { type: "binary", op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(depth: number): AstNode {
    const tok = peek();
    if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      const operand = parseUnary(depth + 1);
      return { type: "unary", op: tok.value, operand };
    }
    return parsePower(depth);
  }

  function parsePower(depth: number): AstNode {
    const base = parsePrimary(depth);
    const tok = peek();
    if (tok.type === "op" && tok.value === "^") {
      consume();
      const exponent = parseUnary(depth + 1); // right-associative
      return { type: "binary", op: "^", left: base, right: exponent };
    }
    return base;
  }

  function parsePrimary(depth: number): AstNode {
    const tok = consume();
    if (tok.type === "number") {
      return { type: "number", raw: tok.value };
    }

    if (tok.type === "ident") {
      const next = peek();
      if (next.type === "lparen") {
        if (!ALLOWED_FUNCTIONS.has(tok.value)) {
          throw new AstValidationError(`Disallowed function: "${tok.value}"`);
        }
        const fnName = tok.value as NormalizationFunctionName;
        consume(); // '('
        const args: AstNode[] = [];
        if (peek().type !== "rparen") {
          while (true) {
            args.push(parseExpression(depth + 1));
            if (peek().type === "comma") {
              consume();
              continue;
            }
            break;
          }
        }
        if (consume().type !== "rparen") {
          throw new AstValidationError(`Expected ')' closing ${fnName}()`);
        }
        validateFunctionArity(fnName, args.length);
        return { type: "call", name: fnName, args };
      }

      if (!ALLOWED_VARIABLES.has(tok.value)) {
        throw new AstValidationError(`Disallowed variable: "${tok.value}"`);
      }
      return { type: "variable", name: tok.value as NormalizationVariable };
    }

    if (tok.type === "lparen") {
      const inner = parseExpression(depth + 1);
      if (consume().type !== "rparen") {
        throw new AstValidationError("Expected closing ')'");
      }
      return inner;
    }

    throw new AstValidationError(`Unexpected token: ${JSON.stringify(tok)}`);
  }

  const root = parseExpression(0);
  if (peek().type !== "eof") {
    throw new AstValidationError(
      `Unexpected trailing token: ${JSON.stringify(peek())}`,
    );
  }
  return root;
}
