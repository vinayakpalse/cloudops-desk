import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Cloud,
  LayoutDashboard,
  TriangleAlert,
  Server,
  User,
  LogOut,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  Badge,
  Dashboard,
  Feed,
  Field,
  Editor,
  incidentQuery,
  choices,
  levels,
  states,
  date,
} from "./ui";
import "./style.css";
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (r.status === 204) return;
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) {
    const message = typeof body?.error === "string"
      ? body.error
      : r.ok ? "Unexpected response from the server." : `Request failed (${r.status}).`;
    throw Object.assign(Error(message), { status: r.status });
  }
  return body;
}
const nav = {
  dashboard: ["Dashboard", LayoutDashboard],
  incidents: ["Incidents", TriangleAlert],
  services: ["Services", Server],
  profile: ["Profile", User],
};
const brand = (
  <div className="brand">
    <Cloud />
    CloudOps Desk
  </div>
);
function App() {
  const [user, setUser] = useState(),
    [route, setRoute] = useState(location.hash),
    [refresh, reload] = useState(0),
    [data, setData] = useState(),
    [error, fail] = useState(""),
    [notice, notify] = useState(""),
    [busy, setBusy] = useState(false);
  const [path, query = ""] = route.slice(1).split("?"),
    [page = "dashboard", id, edit] = path.split("/"),
    ticket = page === "incidents",
    register = page === "register",
    creating = id === "new",
    editing = creating || edit === "edit";
  const params = Object.fromEntries(new URLSearchParams(query));
  useEffect(() => {
    const change = () => {
      setRoute(location.hash);
      fail("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    api("me")
      .then(setUser)
      .catch((e) => {
        setUser(null);
        if (e.status !== 401) fail(e.message);
      });
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  function handle(e) {
    if (e.status === 401) setUser(null);
    fail(e.message);
  }
  useEffect(() => {
    if (!user) return;
    if (!Object.hasOwn(nav, page) || !page) {
      location.hash = "dashboard";
      return;
    }
    let active = true;
    setData(null);
    fail("");
    async function load() {
      if (page === "dashboard")
        return Promise.all([api("dashboard"), api("activity")])
          .then(([metrics, logs]) => ({ metrics, logs }));
      if (page === "profile") return {};
      const [services, engineers] = await Promise.all([
        api("services"), ticket ? api("engineers") : [],
      ]);
      if (id && !creating)
        return {
          services,
          engineers,
          item: await api(page + "/" + id),
          logs: editing ? [] : await api("activity?resource=" + id),
        };
      return {
        services,
        engineers,
        ...(ticket && !creating ? await api("incidents?" + query) : {}),
      };
    }
    load()
      .then((d) => {
        if (active) setData({ ...d, route });
      })
      .catch((e) => {
        if (active) handle(e);
      });
    return () => {
      active = false;
    };
  }, [route, user, refresh]);
  async function action(e, op) {
    e.preventDefault();
    const values =
      e.target.tagName === "FORM"
        ? Object.fromEntries(new FormData(e.target))
        : {};
    if (op === "delete" && !confirm("Permanently delete this record?")) return;
    setBusy(true);
    fail("");
    try {
      if (op === "auth") {
        setUser(await api(register ? "register" : "login", "POST", values));
        location.hash = "dashboard";
      } else if (op === "logout") {
        await api("logout", "POST", {});
        setUser(null);
        location.hash = "login";
      } else {
        if (!creating) values.__v = data.item.__v;
        if (values.assignee === "") values.assignee = null;
        const saved = await api(
          creating ? page : page + "/" + id,
          creating ? "POST" : op === "delete" ? "DELETE" : "PATCH",
          values,
        );
        location.hash = page + (saved ? "/" + saved._id : "");
        notify(saved ? "Changes saved" : "Record deleted");
      }
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  }
  const message = error ? (
    <p role="alert">{error}</p>
  ) : notice ? (
    <p role="status">{notice}</p>
  ) : null;
  if (user === undefined) return <main role="status">Loading…</main>;
  if (!user)
    return (
      <div className="auth">
        <form key={page} onSubmit={(e) => action(e, "auth")}>
          {brand}
          <h1>{register ? "Create an account" : "Sign in"}</h1>
          {message}
          {register && <Field name="name" label="Full name" />}
          <Field name="email" type="email" label="Email" />
          <Field
            name="password"
            type="password"
            label="Password (10+ characters)"
          />
          <button disabled={busy}>{busy ? "Please wait…" : register ? "Register" : "Sign in"}</button>
          <a href={register ? "#login" : "#register"}>
            {register ? "Sign in" : "Create account"}
          </a>
        </form>
      </div>
    );
  if (!Object.hasOwn(nav, page)) return null;
  const noun = ticket ? "incident" : "service";
  function content() {
    if (data?.route !== route) return error ? (
      <div className="row">
        <button onClick={() => reload(refresh + 1)}>Retry</button>
        {ticket && !id && query && <a href="#incidents">Reset filters</a>}
      </div>
    ) : <p role="status" className="loading">Loading {nav[page][0]}…</p>;
    const { services, engineers, item, logs, items, total } = data;
    const lookup = (list, key) =>
      list.find((x) => x._id === key)?.name ||
      (list === services ? "Unknown service" : key ? "Unknown engineer" : "Unassigned");
    if (page === "dashboard") return <Dashboard {...data} />;
    if (page === "profile")
      return (
        <section>
          <h2>{user.name}</h2>
          {user.email} · {user.role}
        </section>
      );
    if (editing)
      return ticket && !services.length ? (
        <a href="#services/new">Register a service first</a>
      ) : (
        <Editor
          {...data}
          ticket={ticket}
          busy={busy}
          submit={(e) => action(e, "save")}
        />
      );
    if (item)
      return (
        <>
          <section>
            <div className="row">
              <Badge value={item.status} />
              {ticket && <Badge value={item.severity} />}
              <a href={"#" + path + "/edit"}>Edit</a>
              {user.role === "Admin" && (
                <button
                  className="danger"
                  disabled={busy}
                  onClick={(e) => action(e, "delete")}
                >
                  Delete
                </button>
              )}
            </div>
            <h2>{item.title || item.name}</h2>
            <p>{item.description}</p>
            {ticket ? (
              <>
                <p>
                  Service ·{" "}
                  <a href={"#services/" + item.service}>
                    {lookup(services, item.service)}
                  </a>
                </p>
                <p>
                  Reported by {item.reporter?.name ?? "Unknown user"} · Assigned to{" "}
                  {lookup(engineers, item.assignee)}
                </p>
                <p>Resolution notes · {item.notes || "None"}</p>
                {item.resolvedAt && <p>Resolved {date(item.resolvedAt)}</p>}
              </>
            ) : (
              <p>
                {item.category} · {item.environment} · Manual status ·{" "}
                <a href={"#incidents?service=" + id}>View incidents</a>
              </p>
            )}
            <small>
              Created {date(item.createdAt)} · Updated {date(item.updatedAt)}
            </small>
          </section>
          <Feed logs={logs} />
        </>
      );
    if (!ticket)
      return (
        <>
          <p>Service status is updated manually by the team.</p>
          <div className="pair">
            {services.map((s) => (
              <section key={s._id}>
                <Badge value={s.status} />
                <h2>
                  <a href={"#services/" + s._id}>{s.name}</a>
                </h2>
                {s.category} · {s.environment}
                <p>{s.description}</p>
                <a href={"#incidents?service=" + s._id}>View incidents →</a>
              </section>
            ))}
          </div>
          {!services.length && "No services registered."}
        </>
      );
    const link = (n) =>
      "#incidents?" + new URLSearchParams({ ...params, page: n });
    return (
      <>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            location.hash = "incidents?" + incidentQuery(e.currentTarget);
          }}
        >
          <Field name="q" label="Search" optional value={params.q} />
          {[
            ["severity", "Severity", levels],
            ["status", "Status", states],
            ["service", "Service", services],
            ["assignee", "Engineer", engineers],
            [
              "sort",
              "Sort",
              ["-createdAt", "createdAt", "title", "-updatedAt"].map(
                (_id, i) => ({
                  _id,
                  name: ["Newest", "Oldest", "Title", "Updated"][i],
                }),
              ),
            ],
          ].map(([name, label, list]) => (
            <Field
              key={name}
              name={name}
              label={label}
              optional
              options={name === "sort" ? list : choices(list, "All")}
              value={params[name]}
            />
          ))}
          <button>Apply</button>
          <a href="#incidents" onClick={(e) => e.currentTarget.closest("form").reset()}>
            Reset
          </a>
        </form>
        <section className="table" aria-label="Incident results" tabIndex={0}>
          {items.length ? (
            <table aria-label="Incidents">
              <thead>
                <tr>
                  {[
                    "Incident",
                    "Service",
                    "Severity",
                    "Status",
                    "Engineer",
                    "Updated",
                  ].map((h) => (
                    <th scope="col" key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x._id}>
                    <td>
                      <small>{x.code}</small>
                      <br />
                      <a href={"#incidents/" + x._id}>{x.title}</a>
                    </td>
                    <td>{lookup(services, x.service)}</td>
                    <td>
                      <Badge value={x.severity} />
                    </td>
                    <td>
                      <Badge value={x.status} />
                    </td>
                    <td>{lookup(engineers, x.assignee)}</td>
                    <td>{date(x.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            "No matching incidents."
          )}
          <div className="row">
            {total} results · Page {data.page}
            {data.page > 1 && <a href={link(data.page - 1)}>Previous</a>}
            {total > 10 * data.page && <a href={link(data.page + 1)}>Next</a>}
          </div>
        </section>
      </>
    );
  }
  return (
    <>
      <aside role="navigation" aria-label="Workspace">
        {brand}
        {Object.entries(nav).map(([key, [label, Icon]]) => (
          <a
            key={key}
            className={page === key ? "active" : ""}
            aria-current={page === key ? "page" : undefined}
            href={"#" + key}
          >
            <Icon size={18} />
            {label}
          </a>
        ))}
        <button disabled={busy} onClick={(e) => action(e, "logout")}>
          <LogOut size={18} />
          Sign out
        </button>
      </aside>
      <main>
        <header>
          <small>Workspace / {nav[page][0]}</small>
          <a href="#profile">
            {user.name} · {user.role}
          </a>
        </header>
        <div className="row">
          <h1>
            {editing
              ? (creating ? "New " : "Edit ") + noun
              : id
                ? ticket ? data?.item?.code || "Incident details" : "Service details"
                : nav[page][0]}
          </h1>
          <button
            className="light"
            aria-label="Refresh"
            disabled={busy || (!error && data?.route !== route)}
            onClick={() => reload(refresh + 1)}
          >
            <RefreshCw size={17} />
          </button>
          {!id && page !== "profile" && (
            <a
              className="button"
              href={page === "services" ? "#services/new" : "#incidents/new"}
            >
              <Plus size={18} />
              New {page === "services" ? "service" : "incident"}
            </a>
          )}
        </div>
        {message}
        {content()}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
