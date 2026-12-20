import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { User, Incident, Service, ActivityLog } from "./models.js";
import { check } from "./auth.js";
const id = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid ID");
const short = z.string().trim().min(1).max(120),
  long = z.string().trim().min(1).max(3000);
const service = z.strictObject({
  name: short,
  category: short,
  environment: z.enum(["Production", "Staging", "Development"]),
  description: long,
  status: z.enum(["Operational", "Degraded", "Outage"]),
});
const incident = z.strictObject({
  title: short,
  description: long,
  severity: z.enum(["Low", "Medium", "High", "Critical"]),
  service: id,
  assignee: id.nullable().optional(),
  status: z.enum(["Open", "In Progress", "Resolved"]).optional(),
  notes: z.string().trim().max(3000).optional(),
});
const filters = incident
  .pick({ severity: true, status: true, service: true, assignee: true })
  .partial()
  .extend({
    q: short.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    sort: z
      .enum(["createdAt", "-createdAt", "title", "-updatedAt"])
      .default("-createdAt"),
  });
export function resources(api) {
  api.get("/incidents", async (req, res) => {
    const { page, q, sort, ...where } = filters.parse(req.query);
    if (q) {
      const re = new RegExp(
        q.replace(/[^a-z0-9 ]/gi, (c) => "\\" + c),
        "i",
      );
      where.$or = [{ title: re }, { code: re }, { description: re }];
    }
    const [items, total] = await Promise.all([
      Incident.find(where)
        .sort(sort + " _id")
        .skip((page - 1) * 10)
        .limit(10),
      Incident.countDocuments(where),
    ]);
    res.json({ items, total, page });
  });
  api.get("/services", async (req, res) =>
    res.json(await Service.find().sort("name")),
  );
  api.get("/activity", async (req, res) => {
    const filter = z.strictObject({ resource: id.optional() }).parse(req.query);
    const query = ActivityLog.find(filter)
      .sort("-createdAt")
      .populate("user", "name");
    res.json(await (filter.resource ? query : query.limit(12)));
  });
  for (const [path, Model, schema] of [
    ["/incidents", Incident, incident],
    ["/services", Service, service],
  ]) {
    const ticket = Model === Incident;
    api.get(path + "/:id", async (req, res) => {
      const query = Model.findById(id.parse(req.params.id));
      const item = await (ticket ? query.populate("reporter", "name") : query);
      check(item, 404, "Record not found");
      res.json(item);
    });
    for (const method of ["post", "patch", "delete"])
      api[method](
        path + (method === "post" ? "" : "/:id"),
        async (req, res) => {
          const creating = method === "post",
            deleting = method === "delete";
          if (deleting)
            check(req.user.role === "Admin", 403, "Administrator required");
          const version = { __v: z.number().int().nonnegative() };
          const { __v, ...data } = (
            creating
              ? schema
              : deleting
                ? z.strictObject(version)
                : schema.partial().extend(version)
          ).parse(req.body);
          if (!deleting)
            check(Object.keys(data).length, 400, "Provide changes");
          const key = creating ? null : id.parse(req.params.id);
          const result = await mongoose.connection.transaction(
            async (session) => {
              const item = creating
                ? new Model()
                : await Model.findById(key).session(session);
              check(item, 404, "Record not found");
              check(
                creating || item.__v === __v,
                409,
                "Record changed. Refresh and retry.",
              );
              const actions = [];
              if (deleting) {
                if (!ticket)
                  check(
                    !(await Incident.exists({ service: key }).session(session)),
                    409,
                    "Service has incident history",
                  );
                await item.deleteOne({ session });
                actions.push("Deleted");
              } else {
                if (creating) actions.push("Created");
                if (ticket) {
                  if (creating) {
                    item.reporter = req.user.id;
                    item.code = "INC-" + randomUUID().slice(0, 8).toUpperCase();
                    check(
                      !data.status || data.status === "Open",
                      400,
                      "Start in Open",
                    );
                  }
                  if (data.service && String(item.service) !== data.service) {
                    const target = await Service.findByIdAndUpdate(
                      data.service,
                      { $inc: { links: 1 } },
                      { session },
                    );
                    check(target, 400, "Unknown service");
                    actions.push("Service: " + target.name);
                  }
                  if (
                    "assignee" in data &&
                    String(data.assignee) !== String(item.assignee)
                  ) {
                    const engineer =
                      data.assignee &&
                      (await User.findOne({
                        _id: data.assignee,
                        role: "Engineer",
                      }).session(session));
                    check(!data.assignee || engineer, 400, "Unknown engineer");
                    actions.push(
                      engineer ? "Assigned to " + engineer.name : "Unassigned",
                    );
                  }
                  if (data.status && data.status !== item.status) {
                    const next = {
                      Open: ["In Progress"],
                      "In Progress": ["Resolved", "Open"],
                      Resolved: ["Open"],
                    };
                    check(
                      next[item.status].includes(data.status),
                      409,
                      "Invalid status transition",
                    );
                    item.resolvedAt =
                      data.status === "Resolved" ? new Date() : null;
                  }
                  if ((data.status || item.status) === "Resolved")
                    check(
                      (data.notes ?? item.notes)?.trim(),
                      400,
                      "Add resolution notes",
                    );
                }
                for (const field of ["status", "severity"])
                  if (data[field] && (creating || item[field] !== data[field]))
                    actions.push(
                      field +
                        ": " +
                        (creating ? "" : item[field] + " → ") +
                        data[field],
                    );
                item.set(data);
                await item.save({ session });
              }
              await ActivityLog.create(
                [
                  {
                    kind: Model.modelName,
                    label: ticket ? item.code + " · " + item.title : item.name,
                    resource: item._id,
                    user: req.user.id,
                    action: actions.join(", ") || "Updated details",
                  },
                ],
                { session },
              );
              return item;
            },
          );
          res.status(creating ? 201 : deleting ? 204 : 200).json(result);
        },
      );
  }
}
