import express from "express";
import helmet from "helmet";
import cookies from "cookie-parser";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { auth } from "./auth.js";
import { resources } from "./resources.js";
import { Incident, Service } from "./models.js";
export function build(secret) {
  const app = express(),
    api = express.Router();
  app.use(helmet(), cookies(), express.json({ limit: "32kb" }));
  app.use("/api", api);
  api.get("/health", (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      (!req.is("application/json") ||
        req.get("Sec-Fetch-Site") === "cross-site")
    )
      return res.status(403).json({ error: "Use same-origin JSON" });
    next();
  });
  auth(api, secret);
  resources(api);
  api.get("/dashboard", async (req, res) => {
    const counts = async (Model, key) =>
      Object.fromEntries(
        (
          await Model.aggregate([
            { $group: { _id: "$" + key, count: { $sum: 1 } } },
          ])
        ).map((x) => [x._id, x.count]),
      );
    const [status, severity, services, [avg]] = await Promise.all([
      counts(Incident, "status"),
      counts(Incident, "severity"),
      counts(Service, "status"),
      Incident.aggregate([
        { $match: { status: "Resolved" } },
        {
          $group: {
            _id: null,
            time: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } },
          },
        },
      ]),
    ]);
    res.json({ status, severity, services, averageMs: avg?.time ?? null });
  });
  api.use((req, res) => res.status(404).json({ error: "Unknown endpoint" }));
  app.use(express.static("client/dist"));
  app.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    if (e.type === "entity.too.large")
      return res.status(413).json({ error: "JSON body exceeds 32 KB" });
    if (e.status === 415)
      return res.status(415).json({ error: "Unsupported request encoding" });
    if (e instanceof ZodError) {
      const issue = e.issues[0];
      return res
        .status(400)
        .json({ error: issue.path.join(".") + " " + issue.message });
    }
    if (e.code === 11000)
      return res.status(409).json({
        error: e.keyPattern?.code
          ? "Incident code already exists. Retry creation."
          : "Email or name already exists",
      });
    if (e instanceof mongoose.Error.VersionError)
      return res.status(409).json({ error: "Record changed. Refresh and retry." });
    if (e.name === "ValidationError" || e.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid input" });
    res.status(e.status || 500).json({ error: e.publicMessage || "Request failed" });
  });
  return app;
}
