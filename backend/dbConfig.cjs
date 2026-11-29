require('dotenv').config({ quiet: true });

function databaseUrl({ direct = false } = {}) {
    const url = (direct && process.env.DIRECT_URL?.trim())
        || process.env.DATABASE_URL?.trim();
    if (url) return url;

    const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
    if (!DB_HOST || !DB_USER || !DB_NAME) return undefined;

    const port = Number(DB_PORT || 5432);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('DB_PORT deve ser um inteiro entre 1 e 65535.');
    }

    const host = DB_HOST.includes(':') && !DB_HOST.startsWith('[')
        ? `[${DB_HOST}]` : DB_HOST;
    const user = encodeURIComponent(DB_USER);
    const password = encodeURIComponent(DB_PASSWORD || '');
    return `postgresql://${user}:${password}@${host}:${port}/${encodeURIComponent(DB_NAME)}`;
}

module.exports = { databaseUrl };
