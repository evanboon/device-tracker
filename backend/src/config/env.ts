// Read and validate the backend environment settings.

/**
 * Read a required environment variable and reject missing or blank values.
 */
function required(name: string): string {
    const value = process.env[name];

    if (value === undefined || value.trim() === "") {
        throw new Error(`Missing environment variable: ${name}`);
    }

    return value;
}

/**
 * Read an optional environment variable. Missing or blank values become undefined.
 */
function optional(name: string): string | undefined {
    const value = process.env[name];
    return value === undefined || value.trim() === "" ? undefined : value;
}

/**
 * Read an environment variable as a valid TCP port number.
 */
function readPort(name: string): number {
    const value = Number(required(name));

    if (!Number.isInteger(value) || value < 1 || value > 65535) {
        throw new Error(`Invalid port: ${name}`);
    }

    return value;
}

export const env = {
    nodeEnv: required("NODE_ENV"),

    server: {
        host: required("HOST"),
        port: readPort("PORT")
    },

    database: {
        host: required("DB_HOST"),
        port: readPort("DB_PORT"),
        name: required("DB_NAME"),
        user: required("DB_USER"),
        password: required("DB_PASSWORD")
    },

    // Ask is optional (S5). It is switched on only when both the read-only
    // database login and an OpenRouter API key are set.
    ask: {
        dbUser: optional("ASK_DB_USER"),
        dbPassword: optional("ASK_DB_PASSWORD"),
        apiKey: optional("OPENROUTER_API_KEY"),
        model: optional("ASK_MODEL") ?? "openai/gpt-6-luna",
        effort: optional("ASK_REASONING_EFFORT") ?? "low",
        // Optional faster first attempt (for example "none"). If its query fails
        // or comes back empty, Ask retries once at the normal effort.
        fastEffort: optional("ASK_FAST_EFFORT")
    }
} as const;