import { it, expect, afterAll } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { build } from "./app.js";
import { seed } from "./seed.js";
import { models } from "./models.js";
let db;
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
it("protects roles, references, revisions, resolution and sessions", async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  await Promise.all(models.map((m) => m.init()));
  const app = build("x".repeat(40)),
    a = request.agent(app),
    b = request.agent(app);
  await a.get("/api/me").expect(401);
  const password = "a-test-password",
    info = { email: "test@example.org", name: "Test", password };
  await b
    .post("/api/register")
    .send({ ...info, role: "Admin" })
    .expect(400);
  await b.post("/api/register").send(info).expect(201);
  await seed(password);
  await seed(password);
  await a
    .post("/api/login")
    .send({ email: "admin@desk.test", password })
    .expect(200);
  const { body: list } = await a.get("/api/incidents").expect(200);
  expect(list.items.length).toBe(10);
  expect(list.total).toBe(12);
  const { body: s } = await a
    .post("/api/services")
    .send({
      name: "Billing",
      description: "Test",
      category: "API",
      environment: "Production",
      status: "Operational",
    })
    .expect(201);
  const { body: x } = await b
    .post("/api/incidents")
    .send({
      title: "Test",
      description: "slow",
      severity: "High",
      service: s._id,
    })
    .expect(201);
  const url = "/api/incidents/" + x._id,
    svc = "/api/services/" + s._id;
  await a.delete(svc).send({ __v: 0 }).expect(409);
  await b.delete(url).send({ __v: 0 }).expect(403);
  await b.patch(url).send({ __v: 0, status: "Resolved" }).expect(409);
  await b.patch(url).send({ __v: 0, status: "In Progress" }).expect(200);
  await b.patch(url).send({ __v: 0, status: "Open" }).expect(409);
  await b.patch(url).send({ __v: 1, status: "Resolved" }).expect(400);
  const { body: r } = await b
    .patch(url)
    .send({ __v: 1, status: "Resolved", notes: "fixed" })
    .expect(200);
  expect(r.resolvedAt).toBeTruthy();
  expect((await a.get("/api/dashboard")).body.averageMs).toBeGreaterThan(0);
  expect((await a.get("/api/activity?resource=" + x._id)).body.length).toBe(3);
  await a.delete(url).send({ __v: 2 }).expect(204);
  await a.delete(svc).send({ __v: 0 }).expect(204);
  await a.post("/api/logout").send({}).expect(204);
  await a.get("/api/me").expect(401);
}, 300000);
