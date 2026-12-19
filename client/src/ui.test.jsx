// @vitest-environment jsdom
import React from "react";
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Editor } from "./ui";
it("limits open incident transitions and labels assignment", () => {
  render(
    <Editor ticket item={{ status: "Open" }} services={[]} engineers={[]} />,
  );
  expect(screen.getByLabelText("Assigned engineer").value).toBe("");
  expect(
    [...screen.getByLabelText("Status").options].map((o) => o.value),
  ).toEqual(["Open", "In Progress"]);
});
