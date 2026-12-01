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
    }
} as const;