import React from "react";
import { PieChart, Pie, Cell } from "recharts";
import {
  Layers,
  TriangleAlert,
  Clock3,
  Server,
  ArrowUpRight,
} from "lucide-react";
export const levels = ["Critical", "High", "Medium", "Low"],
  states = ["Open", "In Progress", "Resolved"],
  health = ["Operational", "Degraded", "Outage"];
export const date = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function Badge({ value }) {
  return <span className={"badge " + value.split(" ")[0]}>{value}</span>;
}
export function Feed({ logs }) {
  return (
    <section>
      <h2>Recent activity</h2>
      {!logs.length && "No activity yet"}
      {logs.map((l) => (
        <div className="entry" key={l._id}>
          <b>{l.label}</b>
          <div>{l.action}</div>
          <small>
            {l.user.name} · {date(l.createdAt)}
          </small>
        </div>
      ))}
    </section>
  );
}
function Distribution({ title, values, counts, colors }) {
  const data = values.map((name, i) => ({
    name,
    value: counts[name] || 0,
    fill: colors[i],
  }));
  return (
    <section>
      <h2>{title}</h2>
      <div className="chart">
        <PieChart width={144} height={144}>
          <Pie
            data={data}
            dataKey="value"
            innerRadius={49}
            outerRadius={69}
            paddingAngle={2}
            isAnimationActive={false}
          />
        </PieChart>
        <div>
          {data.map((d) => (
            <div className="legend" key={d.name}>
              <i style={{ background: d.fill }} />
              {d.name}
              <b>{d.value}</b>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);
export function Dashboard({
  metrics: { status, severity, services, averageMs },
  logs,
}) {
  return (
    <>
      <div className="cards">
        {[
          [Layers, "Total incidents", sum(status), "All statuses", "incidents"],
          [
            TriangleAlert,
            "Critical",
            severity.Critical || 0,
            "All critical incidents",
            "incidents?severity=Critical",
          ],
          [
            Server,
            "Services",
            sum(services),
            (services.Operational || 0) +
              " operational · " +
              (sum(services) - (services.Operational || 0)) +
              " affected",
            "services",
          ],
          [
            Clock3,
            "Avg. resolution",
            averageMs === null ? "—" : Math.round(averageMs / 60000) + " min",
            "Resolved incidents",
            "incidents?status=Resolved",
          ],
        ].map(([Icon, label, value, hint, path]) => (
          <a className="card" key={label} href={"#" + path}>
            <div>
              <Icon size={18} />
              {label}
              <ArrowUpRight size={15} />
            </div>
            <strong>{value}</strong>
            <small>{hint}</small>
          </a>
        ))}
      </div>
      <div className="pair">
        <Distribution
          title="Incidents by severity"
          values={levels}
          counts={severity}
          colors={["#db4055", "#ed883c", "#e8b537", "#5396db"]}
        />
        <Distribution
          title="Incidents by status"
          values={states}
          counts={status}
          colors={["#4664dc", "#e8a337", "#139e88"]}
        />
      </div>
      <Feed logs={logs} />
    </>
  );
}
export function Field({
  name,
  label,
  options,
  value,
  area,
  type = "text",
  optional = false,
  onChange,
}) {
  const props = {
    name,
    required: !optional,
    defaultValue: value ?? "",
    onChange,
  };
  return (
    <label>
      {label}
      {options ? (
        <select {...props}>
          {options.map((o) => (
            <option key={o._id ?? o} value={o._id ?? o}>
              {o.name ?? o}
            </option>
          ))}
        </select>
      ) : area ? (
        <textarea {...props} maxLength={3000} />
      ) : (
        <input
          {...props}
          type={type}
          maxLength={
            name === "email"
              ? 254
              : name === "name" && label === "Full name"
                ? 70
                : 120
          }
          minLength={type === "password" ? 10 : 1}
        />
      )}
    </label>
  );
}
export const choices = (list, label) => [{ _id: "", name: label }, ...list];
export function Editor({
  ticket,
  item = {},
  services,
  engineers,
  submit,
  busy,
}) {
  const current = item.status;
  const next = {
    Open: ["In Progress"],
    "In Progress": ["Resolved", "Open"],
    Resolved: ["Open"],
  };
  return (
    <form onSubmit={submit}>
      <Field
        name={ticket ? "title" : "name"}
        label={ticket ? "Incident title" : "Service name"}
        value={ticket ? item.title : item.name}
      />
      <Field
        name="description"
        label="Description"
        area
        value={item.description}
      />
      {ticket ? (
        <>
          <Field
            name="service"
            label="Affected service"
            options={services}
            value={item.service}
          />
          <Field
            name="severity"
            label="Severity"
            options={levels}
            value={item.severity || "Medium"}
          />
          <Field
            name="assignee"
            label="Assigned engineer"
            optional
            options={choices(engineers, "Unassigned")}
            value={item.assignee}
          />
          {current && (
            <>
              <Field
                name="status"
                label="Status"
                options={[current, ...next[current]]}
              />
              <Field
                name="notes"
                label="Resolution notes (required to resolve)"
                area
                optional
                value={item.notes}
              />
            </>
          )}
        </>
      ) : (
        <>
          <Field name="category" label="Category" value={item.category} />
          <Field
            name="environment"
            label="Environment"
            options={["Production", "Staging", "Development"]}
            value={item.environment}
          />
          <Field
            name="status"
            label="Manual status"
            options={health}
            value={current}
          />
        </>
      )}
      <button disabled={busy}>Save {ticket ? "incident" : "service"}</button>
      <a
        href={
          item._id
            ? "#" + (ticket ? "incidents" : "services") + "/" + item._id
            : ticket
              ? "#incidents"
              : "#services"
        }
      >
        Cancel
      </a>
    </form>
  );
}
