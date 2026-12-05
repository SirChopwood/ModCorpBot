import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` writes SQL migrations; wrangler applies them to D1.
export default defineConfig({
  dialect: 'sqlite',
  schema: './server/database/schema.ts',
  out: './server/database/migrations',
});
