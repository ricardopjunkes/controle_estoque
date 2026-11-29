import { PrismaPg } from '@prisma/adapter-pg';
import config from './dbConfig.cjs';
import { PrismaClient } from './generated/prisma/client.ts';

const connectionString = config.databaseUrl();
if (!connectionString) {
    throw new Error('Configure DATABASE_URL ou as variáveis DB_* conforme .env.example.');
}

export const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 })
});
