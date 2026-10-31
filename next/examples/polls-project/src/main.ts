import { createProject } from './project';

const databaseUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.LYVELY_JWT_SECRET;
if (!databaseUrl || !jwtSecret) throw new Error('Set DATABASE_URL and LYVELY_JWT_SECRET');

const app = await createProject({
  database: databaseUrl,
  config: {
    auth: { jwtSecret },
    registrationMode: 'public',
    allowedOrigins: ['http://localhost:3000'],
    modules: { polls: { allowRevote: true } },
  },
}).start({ port: Number(process.env.PORT ?? 8080) });

console.log(`Polls project listening on http://localhost:${app.address.port}`);
