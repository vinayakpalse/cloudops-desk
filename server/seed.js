import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { User, Service, Incident, ActivityLog } from "./models.js";
export async function seed(password) {
  if (!password?.trim() || password.length < 10 || Buffer.byteLength(password) > 72)
    throw Error("Set DEMO_PASSWORD (10 characters to 72 bytes)");
  const names = ["Alex Morgan", "Maya Patel", "Noah Kim", "Sara Chen"];
  const hashes = await Promise.all(names.map(() => bcrypt.hash(password, 12)));
  await mongoose.connection.transaction(async (session) => {
    if (await User.exists({ email: "admin@desk.test" }).session(session))
      return;
    const users = await User.create(
      names.map((name, i) => ({
        name,
        email: ["admin", "maya", "noah", "sara"][i] + "@desk.test",
        role: i ? "Engineer" : "Admin",
        hash: hashes[i],
      })),
      { session, ordered: true },
    );
    const services = await Service.create(
      [
        "API Gateway",
        "Cloud Storage",
        "Identity",
        "Payments",
        "Event Stream",
        "Search",
      ].map((name, i) => ({
        name,
        description: name + " production cluster",
        category: i % 2 ? "Platform" : "Infrastructure",
        status: i === 0 ? "Degraded" : i === 3 ? "Outage" : "Operational",
      })),
      { session, ordered: true },
    );
    const titles = [
      "Elevated gateway latency",
      "Slow object uploads",
      "Session renewal failed",
      "Checkout unavailable",
      "Consumer lag increasing",
      "Stale product results",
      "Intermittent 502 responses",
      "Archive job delayed",
      "Sign-in timeout",
      "Payment retries exhausted",
      "Duplicate events",
      "Index refresh slow",
    ];
    for (const [i, title] of titles.entries()) {
      const createdAt = new Date(Date.now() - (i + 1) * 7200000);
      const status = [
        "In Progress",
        "Open",
        "Resolved",
        "Open",
        "Resolved",
        "Resolved",
        "In Progress",
      ][i % 7];
      const resolvedAt =
        status === "Resolved"
          ? new Date(+createdAt + (20 + i * 6) * 60000)
          : null;
      const assignee = users[1 + (i % 3)];
      const [item] = await Incident.create(
        [
          {
            title,
            createdAt,
            updatedAt: resolvedAt || createdAt,
            code: "INC-" + (1042 - i),
            status,
            resolvedAt,
            notes: resolvedAt
              ? "Rolled back deployment and verified recovery."
              : "",
            reporter: users[0],
            assignee,
            service: services[i % 6],
            severity: ["High", "Medium", "Low", "Critical", "Medium"][i % 5],
            description:
              title + " reported by the support team during peak traffic.",
          },
        ],
        { session },
      );
      await ActivityLog.create(
        [
          {
            resource: item.id,
            label: item.code + " · " + title,
            user: assignee,
            createdAt: resolvedAt || createdAt,
            action: status + " · Assigned to " + assignee.name,
          },
        ],
        { session },
      );
    }
  });
}
