import { createApp } from './app.js';
import { initDb } from './db.js';

const PORT = Number(process.env.PORT || 3000);

async function start() {
  await initDb();
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hearthbound Diary server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
