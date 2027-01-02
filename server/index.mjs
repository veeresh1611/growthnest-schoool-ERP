import "dotenv/config";
import { createApp } from "./app.mjs";
import { createDb } from "./db.mjs";
import { seedDemoData } from "./seed.mjs";

const PORT = Number(process.env.PORT || 3001);
const db = createDb();
const seeded = seedDemoData(db);

if (seeded) {
  console.log("Seeded initial demo data (Platform Owner + Greenfield Academy + Oakridge Prep).");
}

const app = createApp(db);

app.listen(PORT, () => {
  console.log(`School ERP by GrowthNest server running at http://localhost:${PORT}`);
});
