import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './api/_schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['talabatna'],
  migrations: {
    table: '__drizzle_migrations',
    schema: 'talabatna',
  },
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
