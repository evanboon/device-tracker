/* Shared request validation and field-specific errors for Express routes. */

// Validation errors carry the request field all the way to the JSON response.
// Throwing here lets the same field readers serve POST bodies, URL paths,
// and query strings without each route having to build its own error response.
export class InvalidField extends Error {
    /**
     * Create a validation error tied to a specific request field.
     */
    constructor(readonly field: string, message: string) {
        super(message);
    }
}

// Optional text uses null for missing, blank, or whitespace-only input.
// Count Unicode code points to match PostgreSQL's character-length limits.
// Reject NUL here because PostgreSQL cannot store it in a text value.
/**
 * Normalize optional text and enforce its database length limit when supplied.
 */
export function readText(value: unknown, field: string, max?: number): string | null {
    if (value == null) return null;
    if (typeof value !== "string" || value.includes("\0")) {
        throw new InvalidField(field, "Enter valid text.");
    }
    const cleaned = value.trim();
    if (max !== undefined && Array.from(cleaned).length > max) {
        throw new InvalidField(field, `Use at most ${max} characters.`);
    }
    return cleaned || null;
}

// The reference columns are PostgreSQL integers. Check their range before
// querying. PostgreSQL's foreign keys check whether an ID actually exists.
/**
 * Validate a numeric site or department ID before it reaches PostgreSQL.
 */
export function readId(value: unknown, field: string): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2147483647) {
        throw new InvalidField(field, "Enter a positive integer ID.");
    }
    return value;
}

/**
 * Read the fields of a JSON object or report a body validation error.
 */
export function readBodyObject(body: unknown): Record<string, unknown> {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new InvalidField("body", "Send a JSON object.");
    }
    return body as Record<string, unknown>;
}

/**
 * Validate a service tag for workstation and warranty records while preserving case.
 */
export function readTag(value: unknown): string {
    const tag = readText(value, "serviceTag", 50);
    if (tag === null) throw new InvalidField("serviceTag", "Enter a service tag.");
    // URL clients normalize these two path segments before making a request.
    if (tag === "." || tag === "..") {
        throw new InvalidField("serviceTag", "Enter a service tag other than . or ..");
    }
    return tag;
}
