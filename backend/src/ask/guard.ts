/* Check generated SQL before it runs. The read-only role is the real safety net. */

const FORBIDDEN = /\b(insert|update|delete|merge|drop|alter|create|grant|revoke|truncate|copy|call|do|set|reset|lock|vacuum|analyze|cluster|reindex|refresh|listen|notify|prepare|execute|into|pg_sleep|pg_read_file|pg_ls_dir|lo_import|lo_export|dblink)\b/i;

export class UnsafeSql extends Error {}

/**
 * Accept one SELECT (or WITH ... SELECT) and return it without a trailing semicolon.
 * Throw UnsafeSql for anything else.
 *
 * This is the first of three layers. The query also runs inside a READ ONLY
 * transaction, as a role that can only SELECT from the ask.* views.
 */
export function checkSelect(sql: string): string {
    const trimmed = sql.trim().replace(/;\s*$/, "");
    if (trimmed === "") throw new UnsafeSql("The generated query was empty.");
    if (trimmed.length > 4000) throw new UnsafeSql("The generated query was too long.");

    // Blank out string literals and quoted identifiers so words inside them
    // (a model named 'Update Pro', say) don't trip the keyword check.
    const code = trimmed.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""');

    if (code.includes(";")) throw new UnsafeSql("Only one statement is allowed.");
    if (code.includes("--") || code.includes("/*")) throw new UnsafeSql("Comments are not allowed.");
    if (code.includes("$")) throw new UnsafeSql("Dollar quoting and parameters are not allowed.");
    if (!/^(select|with)\b/i.test(code)) throw new UnsafeSql("Only SELECT queries are allowed.");
    const bad = code.match(FORBIDDEN);
    if (bad) throw new UnsafeSql(`The query used a word Ask does not allow: ${bad[0].toUpperCase()}.`);
    return trimmed;
}
