import React from "react";
import { PieChart, Pie } from "recharts";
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
            {l.user?.name ?? "Unknown user"} · {date(l.createdAt)}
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
        <PieChart width={144} height={144} accessibilityLayer={false} aria-hidden="true">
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
function duration(ms) {
  if (ms == null) return "—";
  if (ms > 0 && ms < 60000) return "<1 min";
  return Math.round(ms / 60000) + " min";
}

export function incidentQuery(form) {
  const params = new URLSearchParams();
  for (const [name, value] of new FormData(form)) {
    if (value.trim()) params.set(name, value.trim());
  }
  return params.toString();
}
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
            duration(averageMs),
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
  const [status, setStatus] = React.useState(current);
  const next = {
    Open: ["In Progress"],
    "In Progress": ["Resolved", "Open"],
    Resolved: ["Open"],
  };
  return (
    <form
      aria-busy={busy}
      onInput={(event) => event.target.setCustomValidity("")}
      onSubmit={(event) => {
        for (const field of event.currentTarget.elements) {
          if (field.required && !field.value.trim()) {
            event.preventDefault();
            field.setCustomValidity("Enter a value other than spaces.");
            field.reportValidity();
            return;
          }
        }
        submit(event);
      }}
    >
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
            options={choices(services, "Select a service")}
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
                value={current}
                onChange={(event) => {
                  event.target.form.elements.notes.setCustomValidity("");
                  setStatus(event.target.value);
                }}
              />
              <Field
                name="notes"
                label="Resolution notes (required to resolve)"
                area
                optional={status !== "Resolved"}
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
      <button disabled={busy}>
        {busy ? "Saving…" : ticket ? "Save incident" : "Save service"}
      </button>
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
