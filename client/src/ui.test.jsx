// @vitest-environment jsdom
import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dashboard, Editor, incidentQuery } from "./ui";
afterEach(cleanup);
it("requires a service and rejects blank titles until corrected", () => {
  const submit = vi.fn((event) => event.preventDefault());
  render(
    <Editor ticket services={[{ _id: "s", name: "Storage" }]}
      engineers={[]} submit={submit} />,
  );
  const title = screen.getByLabelText("Incident title");
  const service = screen.getByLabelText("Affected service");
  const save = screen.getByRole("button", { name: "Save incident" });
  fireEvent.input(title, { target: { value: "   " } });
  fireEvent.input(screen.getByLabelText("Description"), { target: { value: "Timeout" } });
  fireEvent.click(save);
  expect(service.validity.valueMissing).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(service, { target: { value: "s" } });
  fireEvent.click(save);
  expect(title.validity.customError).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.input(title, { target: { value: "Slow uploads" } });
  fireEvent.click(save);
  expect(submit).toHaveBeenCalledOnce();
});

it("keeps notes required on resolved incidents and allows only reopening", () => {
  const submit = vi.fn((event) => event.preventDefault());
  render(
    <Editor ticket services={[{ _id: "s", name: "Storage" }]} engineers={[]}
      item={{ status: "Resolved", title: "Slow", description: "Uploads",
        service: "s", notes: "Restored" }} submit={submit} />,
  );
  const status = screen.getByLabelText("Status");
  expect([...status.options].map((option) => option.value)).toEqual(["Resolved", "Open"]);
  const notes = screen.getByLabelText(/Resolution notes/);
  const save = screen.getByRole("button", { name: "Save incident" });
  fireEvent.input(notes, { target: { value: "" } });
  fireEvent.click(save);
  expect(notes.validity.valueMissing).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(status, { target: { value: "Open" } });
  fireEvent.click(save);
  expect(submit).toHaveBeenCalledOnce();
});

it("limits open incident transitions and labels assignment", () => {
  render(
    <Editor ticket item={{ status: "Open" }} services={[]} engineers={[]} />,
  );
  expect(screen.getByLabelText("Assigned engineer").value).toBe("");
  expect(
    [...screen.getByLabelText("Status").options].map((o) => o.value),
  ).toEqual(["Open", "In Progress"]);
});

it("requires meaningful notes to resolve and allows reopening without notes", () => {
  const submit = vi.fn((event) => event.preventDefault());
  render(<Editor ticket item={{
    status: "In Progress", title: "Slow", description: "Uploads", service: "s",
  }} services={[{ _id: "s", name: "Storage" }]} engineers={[]} submit={submit} />);
  const status = screen.getByLabelText("Status");
  const notes = screen.getByLabelText(/Resolution notes/);
  const save = screen.getByRole("button", { name: "Save incident" });
  fireEvent.change(status, { target: { value: "Resolved" } });
  expect(notes.required).toBe(true);
  fireEvent.input(notes, { target: { value: "   " } });
  fireEvent.click(save);
  expect(submit).not.toHaveBeenCalled();
  expect(notes.validity.customError).toBe(true);
  fireEvent.change(status, { target: { value: "Open" } });
  expect(notes.required).toBe(false);
  fireEvent.click(save);
  expect(submit).toHaveBeenCalledOnce();
});

it("trims search, encodes special characters and omits empty filters", () => {
  const { container } = render(<form>
    <input name="q" defaultValue="  A&B  " />
    <input name="status" defaultValue="In Progress" />
    <input name="service" defaultValue="" />
  </form>);
  expect(incidentQuery(container.firstChild)).toBe("q=A%26B&status=In+Progress");
});

it("counts all incidents and affected services and distinguishes short and missing averages", () => {
  const metrics = {
    status: { Open: 3, Resolved: 2 }, severity: { Critical: 2, Low: 3 },
    services: { Operational: 4, Degraded: 2, Outage: 1 }, averageMs: 10000,
  };
  const { rerender } = render(<Dashboard metrics={metrics} logs={[]} />);
  expect(screen.getByRole("link", { name: /Total incidents/ }).textContent).toContain("5");
  expect(screen.getByText("4 operational · 3 affected")).toBeTruthy();
  expect(screen.getByText("<1 min")).toBeTruthy();
  rerender(<Dashboard metrics={{ ...metrics, averageMs: null }} logs={[]} />);
  expect(screen.getByText("—")).toBeTruthy();
});
