import { initDb } from './db.js';
import app from './app.js';

const PORT = process.env.PORT || 3000;
await initDb();
app.listen(PORT, () => console.log(`Secret Clause running at http://localhost:${PORT}`));
