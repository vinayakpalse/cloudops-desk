import { it, expect, afterAll, beforeAll, describe } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { build } from "./app.js";
import { seed } from "./seed.js";
import { models, User, Incident } from "./models.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
let db;
it("rejects inconsistent resolution data on document validation", async () => {
  const ref = new mongoose.Types.ObjectId();
  const fields = {
    code: "INC-1", title: "Latency", description: "Slow reads",
    service: ref, reporter: ref, notes: "Fixed",
  };
  for (const invalid of [
    { status: "Resolved" },
    { status: "Resolved", resolvedAt: new Date(), notes: "  " },
    { status: "Open", resolvedAt: new Date() },
  ]) {
    await expect(new Incident({ ...fields, ...invalid }).validate())
      .rejects.toBeInstanceOf(mongoose.Error.ValidationError);
  }
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri());
  await Promise.all(models.map((m) => m.init()));
}, 300000);

it("protects roles, references, revisions, resolution and sessions", async () => {
  const secret = "x".repeat(40),
    app = build(secret),
    a = request.agent(app),
    b = request.agent(app);
  await a.get("/api/me").expect(401);
  await a.post("/api/login").type("json").send("{").expect(400);
  await a.post("/api/login").send({ email: "x".repeat(33000) })
    .expect(413, { error: "JSON body exceeds 32 KB" });
  const password = "a-test-password",
    info = { email: "test@example.org", name: "Test", password };
  await b
    .post("/api/register")
    .send({ ...info, role: "Admin" })
    .expect(400);
  for (const invalid of [
    { password: " ".repeat(10) },
    { password: "é".repeat(37) },
    { password: "short" },
    { name: " " },
    { email: "invalid" },
  ])
    await b.post("/api/register").send({ ...info, ...invalid }).expect(400);
  const registration = await b.post("/api/register").send(info).expect(201);
  expect(registration.body.role).toBe("Engineer");
  expect(registration.body).not.toHaveProperty("hash");
  const cookie = registration.headers["set-cookie"][0].split(";")[0];
  const sub = registration.body._id;
  const stored = await User.findById(sub).select("+hash");
  expect(bcrypt.getRounds(stored.hash)).toBe(12);
  expect(await bcrypt.compare(password, stored.hash)).toBe(true);
  await b.get("/api/me").expect(200);
  const claims = { sub, role: "Engineer", v: 0 };
  for (const overrides of [
    {}, { exp: 1 }, { sub: "bad" }, { v: "0" }, { role: "Admin" },
  ]) {
    const token = jwt.sign({ ...claims, ...overrides }, secret,
      Object.keys(overrides).length && !overrides.exp ? { expiresIn: "1h" } : {});
    await request(app).get("/api/me").set("Cookie", "session=" + token).expect(401);
  }
  const existing = await Incident.countDocuments();
  await seed(password);
  await seed(password);
  const fixtures = await User.find({ email: /@desk\.test$/ }).select("+hash");
  expect(new Set(fixtures.map((user) => user.hash)).size).toBe(4);
  await a
    .post("/api/login")
    .send({ email: "admin@desk.test", password })
    .expect(200);
  const { body: list } = await a.get("/api/incidents").expect(200);
  expect(list.items.length).toBe(10);
  expect(list.total).toBe(existing + 12);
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
  await b.patch(url).send({ __v: 0, service: sub }).expect(400);
  await b.patch(url).send({ __v: 0, assignee: fixtures.find(
    (user) => user.role === "Admin",
  ).id }).expect(400);
  await b.delete(svc).send({ __v: 0 }).expect(403);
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
  await a.delete(svc).send({ __v: 0 }).expect(409);
  await b.patch(url).send({ __v: 2, status: "In Progress" }).expect(409);
  const edited = await b.patch(url).send({ __v: 2, notes: "verified" }).expect(200);
  expect(edited.body.resolvedAt).toBe(r.resolvedAt);
  const reopened = await b.patch(url).send({ __v: 3, status: "Open" }).expect(200);
  expect(reopened.body).toMatchObject({ resolvedAt: null, notes: "verified" });
  await User.updateOne({ _id: sub }, { role: "Admin" });
  await b.delete(url).send({ __v: 2 }).expect(401);
  const login = await b.post("/api/login").send({ email: info.email, password }).expect(200);
  const adminCookie = login.headers["set-cookie"][0].split(";")[0];
  await b.delete(url).send({ __v: 4 }).expect(204);
  await b.post("/api/logout").send({}).expect(204);
  await request(app).get("/api/me").set("Cookie", adminCookie).expect(401);
  await User.updateOne({ _id: sub }, { $set: { role: "Engineer" }, $inc: { version: 1 } });
  await request(app).get("/api/me").set("Cookie", cookie).expect(401);
  await a.delete(svc).send({ __v: 0 }).expect(204);
  await a.post("/api/logout").send({}).expect(204);
  await a.get("/api/me").expect(401);
}, 300000);

describe("REST API regression cases", () => {
  const app = build("test-only-secret".repeat(3));
  const admin = request.agent(app);
  const engineer = request.agent(app);
  const password = "test-only-password";
  const account = { name: "Lee", email: "lee@example.org", password };
  let reporter;

  beforeAll(async () => {
    // Use dedicated accounts so these cases can also run without the seed test.
    await User.create({
      name: "Manager", email: "manager@example.org", role: "Admin",
      hash: await bcrypt.hash(password, 12),
    });
    await admin.post("/api/login")
      .send({ email: "manager@example.org", password }).expect(200);
    const registration = await engineer.post("/api/register").send(account).expect(201);
    reporter = registration.body._id;
  }, 30000);

  async function service(name) {
    const { body } = await admin.post("/api/services").send({
      name, category: "API", description: "Test service",
      environment: "Staging", status: "Operational",
    }).expect(201);
    return body._id;
  }

  const draft = (service) => ({
    service, title: "Slow uploads", description: "Timeout", severity: "High",
  });
  async function create(service) {
    const { body } = await engineer.post("/api/incidents").send(draft(service)).expect(201);
    return "/api/incidents/" + body._id;
  }

  it("rejects wrong passwords and unknown accounts without issuing a session", async () => {
    const guest = request.agent(app);
    for (const email of [account.email, "unknown@example.org"]) {
      const response = await guest.post("/api/login")
        .send({ email, password: "incorrect-password" })
        .expect(401, { error: "Invalid credentials" });
      expect(response.headers["set-cookie"]).toBeUndefined();
    }
    await guest.get("/api/incidents").expect(401);
    await guest.post("/api/incidents").send({}).expect(401);
  });

  it("prevents duplicate registration regardless of email case", async () => {
    const guest = request.agent(app);
    await guest.post("/api/register")
      .send({ ...account, email: account.email.toUpperCase() }).expect(409);
    await guest.get("/api/me").expect(401);
    expect(await User.countDocuments({ email: account.email })).toBe(1);
  });

  it("persists incident edits, rejects stale deletes and retains deletion history", async () => {
    const id = await service("Upload API");
    const url = await create(id);
    const { body: original } = await admin.get(url).expect(200);
    expect(original).toMatchObject({
      ...draft(id), status: "Open", reporter: { _id: reporter, name: account.name },
      __v: 0, code: expect.stringMatching(/^INC-[A-F0-9]{8}$/),
    });
    const changes = { title: "Uploads failing", severity: "Critical", assignee: reporter };
    await engineer.patch(url).send({ ...changes, __v: 0 }).expect(200);
    await admin.delete(url).send({ __v: 0 }).expect(409);
    const { body } = await engineer.get(url).expect(200);
    expect(body).toMatchObject({ ...changes, __v: 1, code: original.code });
    await admin.delete(url).send({ __v: 1 }).expect(204);
    await engineer.get(url).expect(404);
    const list = await engineer.get("/api/incidents?service=" + id).expect(200);
    expect(list.body).toMatchObject({ items: [], total: 0 });
    const logs = await admin.get("/api/activity?resource=" + original._id).expect(200);
    expect(logs.body).toHaveLength(3);
    expect(logs.body).toContainEqual(expect.objectContaining({ action: "Deleted" }));
  });

  it.each(["In Progress", "Resolved"])("rejects creation in %s", async (status) => {
    const id = await service("Initial " + status);
    await engineer.post("/api/incidents")
      .send({ ...draft(id), status, notes: "Fixed" }).expect(400, { error: "Start in Open" });
    expect(await Incident.countDocuments({ service: id })).toBe(0);
  });

  it("rolls back a service change and history when a transition is invalid", async () => {
    const source = await service("Source");
    const target = await service("Target");
    const url = await create(source);
    await engineer.patch(url).send({
      __v: 0, service: target, status: "Resolved", notes: "Fixed",
    }).expect(409, { error: "Invalid status transition" });
    const { body } = await engineer.get(url).expect(200);
    expect(body).toMatchObject({ service: source, status: "Open", notes: "", __v: 0 });
    expect(body.resolvedAt).toBeFalsy();
    const logs = await admin.get("/api/activity?resource=" + body._id).expect(200);
    expect(logs.body).toHaveLength(1);
    const destination = await admin.get("/api/services/" + target).expect(200);
    expect(destination.body.links).toBe(0);
  });

  it("protects the current service after reassignment and releases the old one", async () => {
    const old = await service("Previous service");
    const current = await service("Current service");
    const url = await create(old);
    await engineer.patch(url).send({ __v: 0, service: current }).expect(200);
    await engineer.delete("/api/services/" + old).send({ __v: 0 }).expect(403);
    await admin.delete("/api/services/" + old).send({ __v: 0 }).expect(204);
    await admin.get("/api/services/" + old).expect(404);
    await admin.delete("/api/services/" + current).send({ __v: 0 })
      .expect(409, { error: "Service has incident history" });
    await engineer.get("/api/services/" + current).expect(200);
  });
});
