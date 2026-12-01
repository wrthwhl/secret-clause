import serverless from 'serverless-http';
import { initDb } from '../src/db.js';
import app from '../src/app.js';

await initDb();

export const handler = serverless(app);
