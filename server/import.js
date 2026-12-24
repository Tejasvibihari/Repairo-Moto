
import { MongoClient } from "mongodb";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_URI = process.env.MONGO_URI;
const DB_NAME = "repairomoto";

async function importData() {
  if (!LOCAL_URI) {
    throw new Error("MONGO_URI missing in .env");
  }

  const client = new MongoClient(LOCAL_URI);

  try {
    await client.connect();

    const db = client.db(DB_NAME);

    const folder = path.join(__dirname, "repairomoto-test-data");

    const files = fs.readdirSync(folder)
      .filter(file => file.endsWith(".json"));

    let total = 0;

    for (const file of files) {
      const collectionName = file.replace(".json", "");

      const documents = JSON.parse(
        fs.readFileSync(path.join(folder, file), "utf8")
      );

      if (!documents.length) {
        console.log(`${collectionName}: empty, skipped`);
        continue;
      }

      const collection = db.collection(collectionName);

      // Replace local collection data
      await collection.deleteMany({});

      await collection.insertMany(documents);

      total += documents.length;

      console.log(`${collectionName}: ${documents.length} imported`);
    }

    console.log("\n========== IMPORT COMPLETED ==========");
    console.log(`Total documents imported: ${total}`);

  } finally {
    await client.close();
  }
}

importData().catch(console.error);
