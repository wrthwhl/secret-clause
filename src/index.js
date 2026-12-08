import { initDb } from './db.js';
import app from './app.js';

const PORT = process.env.PORT || 3000;
// Only this computer by default. HOST=0.0.0.0 lets other devices on the same network (your phone) open it too.
const HOST = process.env.HOST || '127.0.0.1';
await initDb();
app.listen(PORT, HOST, () => console.log(`Secret Clause running at http://localhost:${PORT}${HOST === '0.0.0.0' ? ' (and on this network)' : ''}`));
