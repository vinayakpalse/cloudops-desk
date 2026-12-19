import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { models } from "./models.js";
import { build } from "./app.js";
import { seed } from "./seed.js";
const mode = process.argv[2];
let uri = process.env.MONGODB_URI,
  secret = process.env.JWT_SECRET,
  password = process.env.DEMO_PASSWORD;
if (mode === "demo") {
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  uri = db.getUri("demo");
  secret = randomBytes(32).toString("hex");
  password = "CloudDesk!42";
}
await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
await Promise.all(models.map((m) => m.init()));
if (mode === "demo" || mode === "seed") await seed(password);
if (mode === "seed") await mongoose.disconnect();
else {
  const port = Number(process.env.PORT || 4000);
  build(secret).listen(port, mode === "demo" ? "127.0.0.1" : undefined, () =>
    console.log("CloudOps Desk http://127.0.0.1:" + port),
  );
}
