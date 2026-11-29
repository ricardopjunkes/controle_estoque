import { defineConfig } from 'prisma/config';
import { databaseUrl } from './backend/dbConfig.cjs';

export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: {
        path: 'prisma/migrations',
        seed: 'node backend/commands/seed.ts',
    },
    datasource: { url: databaseUrl({ direct: true }) },
});
