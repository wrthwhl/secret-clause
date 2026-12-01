import { initDb } from '../src/db.js';
import app from '../src/app.js';

await initDb();

export default app;
