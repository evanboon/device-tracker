/* Ask API: answer a plain-English question with one read-only SQL query (T13, R12). */

import { Router } from "express";
import pg, { DatabaseError } from "pg";
import { z } from "zod";
import { env } from "../config/env.js";
import { checkSelect, UnsafeSql } from "./guard.js";
import { SYSTEM_PROMPT } from "./schema.js";

const MAX_ROWS = 200;

export const askRouter = Router();

const enabled = Boolean(env.ask.apiKey && env.ask.dbUser && env.ask.dbPassword);

// A separate pool that logs in as itdt_ai_reader. That role can only SELECT
// from the ask.* views, so a bad query cannot change or reach other data.
const readerPool = enabled
    ? new pg.Pool({
        host: env.database.host,
        port: env.database.port,
        database: env.database.name,
        user: env.ask.dbUser,
        password: env.ask.dbPassword,
        max: 3,
        types: {
            // Keep DATE and TIMESTAMP as text so time zones can't shift them.
            getTypeParser: ((oid: number, format?: string) =>
                oid === pg.types.builtins.DATE || oid === pg.types.builtins.TIMESTAMP
                    ? (v: string) => v
                    : pg.types.getTypeParser(oid, format as "text")) as typeof pg.types.getTypeParser
        },
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000
    })
    : null;
readerPool?.on("error", (err) => console.error("Unexpected Ask pool error:", err));

// Earlier turns sent by the client so follow-up questions keep their context.
// They are only shown to the LLM as conversation; nothing in them is run.
const History = z.array(z.object({
    question: z.string().max(500),
    explanation: z.string().max(2000),
    sql: z.string().max(8000).optional()
})).max(6);
type History = z.infer<typeof History>;

const Answer = z.object({
    kind: z.enum(["query", "refuse"]),
    sql: z.string(),
    explanation: z.string()
});

// JSON schema for the model's reply, enforced by OpenRouter structured outputs.
const ANSWER_SCHEMA = {
    name: "ask_answer",
    strict: true,
    schema: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "sql", "explanation"],
        properties: {
            kind: { type: "string", enum: ["query", "refuse"] },
            sql: { type: "string", description: "One SELECT statement, or an empty string when refusing." },
            explanation: { type: "string" }
        }
    }
} as const;

/**
 * Ask the LLM (through OpenRouter) for one SELECT that answers the question, or a refusal.
 */
async function writeQuery(question: string, history: History, effort: string) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${env.ask.apiKey}`,
            "Content-Type": "application/json",
            "X-Title": "IT Device Tracker"
        },
        body: JSON.stringify({
            model: env.ask.model,
            reasoning: { effort },
            response_format: { type: "json_schema", json_schema: ANSWER_SCHEMA },
            messages: [
                { role: "system", content: SYSTEM_PROMPT },
                ...history.flatMap((turn) => [
                    { role: "user", content: turn.question },
                    { role: "assistant", content: JSON.stringify({ kind: turn.sql ? "query" : "refuse", sql: turn.sql ?? "", explanation: turn.explanation }) }
                ]),
                { role: "user", content: question }
            ]
        }),
        signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) {
        throw new Error(`OpenRouter returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const body = await response.json() as { choices?: { message?: { content?: string | null } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new Error("The AI model returned an empty reply.");
    return Answer.parse(JSON.parse(content));
}

/**
 * Run a checked SELECT as the read-only role, in a READ ONLY transaction
 * with a time limit, and cap the number of rows returned.
 */
async function runQuery(sql: string) {
    const conn = await readerPool!.connect();
    try {
        await conn.query("BEGIN READ ONLY");
        await conn.query("SET LOCAL statement_timeout = '5s'");
        await conn.query("SET LOCAL search_path = ask");
        // Wrapping the query as a subquery also rules out a second statement.
        const result = await conn.query({
            text: `SELECT * FROM (${sql}) AS ask_result LIMIT ${MAX_ROWS + 1}`,
            values: [],
            rowMode: "array"
        });
        return {
            columns: result.fields.map((f) => f.name),
            rows: result.rows.slice(0, MAX_ROWS) as unknown[][],
            truncated: result.rows.length > MAX_ROWS
        };
    } finally {
        await conn.query("ROLLBACK").catch(() => undefined);
        conn.release();
    }
}

/**
 * GET /api/ask
 * Report whether Ask is configured on this server.
 */
askRouter.get("/ask", (_req, res) => {
    res.json({ enabled });
});

/**
 * POST /api/ask  { "question": "How many spares are in Calgary?" }
 * Return the generated SQL, a one-line explanation and the result table,
 * or a refusal message for questions that would change data.
 */
askRouter.post("/ask", async (req, res) => {
    if (!enabled) {
        res.status(503).json({ error: "Ask is not set up on this server. Set OPENROUTER_API_KEY, ASK_DB_USER and ASK_DB_PASSWORD." });
        return;
    }
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (question === "" || question.length > 500) {
        res.status(400).json({ error: "Enter a question of up to 500 characters.", field: "question" });
        return;
    }

    const parsedHistory = History.safeParse(req.body?.history ?? []);
    if (!parsedHistory.success) {
        res.status(400).json({ error: "The conversation history is not valid.", field: "history" });
        return;
    }

    // With ASK_FAST_EFFORT set, try a quick answer first and fall back to the
    // normal effort when that query is blocked, fails or finds nothing.
    const efforts = env.ask.fastEffort && env.ask.fastEffort !== env.ask.effort
        ? [env.ask.fastEffort, env.ask.effort]
        : [env.ask.effort];
    for (const [attempt, effort] of efforts.entries()) {
        const last = attempt === efforts.length - 1;
        let answer;
        try {
            answer = await writeQuery(question, parsedHistory.data, effort);
        } catch (err) {
            if (!last) continue;
            console.error("Ask LLM call failed:", err);
            res.status(502).json({ error: "The AI service could not be reached. Try again in a moment." });
            return;
        }
        if (answer.kind === "refuse") {
            res.json({ kind: "refuse", explanation: answer.explanation });
            return;
        }

        let sql: string;
        try {
            sql = checkSelect(answer.sql);
        } catch (err) {
            if (!(err instanceof UnsafeSql)) throw err;
            if (!last) continue;
            res.status(422).json({ error: `The generated query was blocked. ${err.message}`, sql: answer.sql });
            return;
        }

        try {
            const table = await runQuery(sql);
            if (!last && looksEmpty(table.rows)) continue;
            res.json({ kind: "answer", explanation: answer.explanation, sql, ...table });
            return;
        } catch (err) {
            if (!(err instanceof DatabaseError)) throw err;
            if (!last) continue;
            const message = err.code === "57014" ? "The query took too long and was stopped." : `The database rejected the query: ${err.message}`;
            res.status(422).json({ error: message, sql });
            return;
        }
    }
});

/**
 * True when a result has no rows, or a column that is empty in every row.
 * Used to decide whether a quick first answer is worth a second try.
 */
function looksEmpty(rows: unknown[][]) {
    if (rows.length === 0) return true;
    return rows[0]!.some((_, c) => rows.every((row) => row[c] === null));
}
