export class ParseFailureError extends Error {
  readonly code: string;
  readonly failedFields: string[];

  constructor(
    message: string,
    failedFields: string[] = [],
    code = "PARSE_FAILED",
  ) {
    super(message);
    this.name = "ParseFailureError";
    this.code = code;
    this.failedFields = failedFields;
  }
}
