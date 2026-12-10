import 'dotenv/config';
import { createApp } from './app.js';
import { initDatabase } from './db/index.js';
import { seedIfEmpty } from './db/seed.js';

const PORT = Number(process.env.PORT || 4000);

async function bootstrap() {
  const db = await initDatabase();
  await seedIfEmpty();
  // Ensure Super Admin accounts can never stay deactivated
  await db.execute(`UPDATE users SET status = 'ACTIVE' WHERE role_id = 1 AND status != 'ACTIVE'`);
  console.log(`Database initialized (${db.engine})`);

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`ReviewPulse AI API listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
