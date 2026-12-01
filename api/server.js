import serverless from 'serverless-http';
import { initDb } from '../src/db.js';
import app from '../src/app.js';

let ready = false;

const handler = async (event, context) => {
  if (!ready) {
    await initDb();
    ready = true;
  }
  return serverless(app)(event, context);
};

export { handler };
