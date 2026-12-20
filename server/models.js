import mongoose from "mongoose";
const { Schema, model } = mongoose;
const required = { type: String, required: true, trim: true, maxlength: 3000 };
const choice = (values) => ({
  type: String,
  enum: values,
  default: values[0],
  required: true,
});
const ref = (ref, required = true) => ({
  type: Schema.Types.ObjectId,
  ref,
  required,
  index: true,
});
function define(name, fields) {
  return model(
    name,
    new Schema(fields, { timestamps: true, optimisticConcurrency: true }),
  );
}
export const User = define("User", {
  name: required,
  email: { ...required, unique: true, lowercase: true },
  hash: { ...required, select: false },
  role: choice(["Engineer", "Admin"]),
  version: { type: Number, default: 0 },
});
export const Service = define("Service", {
  name: { ...required, unique: true, lowercase: false },
  description: required,
  category: required,
  environment: choice(["Production", "Staging", "Development"]),
  status: choice(["Operational", "Degraded", "Outage"]),
  links: { type: Number, default: 0 },
});
function isResolved() {
  return this.status === "Resolved";
}
export const Incident = define("Incident", {
  code: { ...required, unique: true },
  title: required,
  description: required,
  severity: { ...choice(["Low", "Medium", "High", "Critical"]), index: true },
  status: { ...choice(["Open", "In Progress", "Resolved"]), index: true },
  service: ref("Service"),
  reporter: ref("User"),
  assignee: ref("User", false),
  notes: {
    type: String,
    default: "",
    trim: true,
    maxlength: 3000,
    required: isResolved,
  },
  resolvedAt: {
    type: Date,
    required: isResolved,
    validate(value) {
      return value == null || isResolved.call(this);
    },
  },
});
export const ActivityLog = define("ActivityLog", {
  resource: { type: Schema.Types.ObjectId, index: true, required: true },
  kind: choice(["Incident", "Service"]),
  label: required,
  action: required,
  user: ref("User"),
});
for (const Model of [Incident, ActivityLog])
  Model.schema.index({ createdAt: -1 });
export const models = [User, Service, Incident, ActivityLog];
