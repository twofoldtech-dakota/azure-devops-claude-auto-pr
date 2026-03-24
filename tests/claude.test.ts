import { describe, it, expect } from "vitest";
import { buildPrompt } from "../src/claude.js";
import type { WorkItemDetails } from "../src/ado-client.js";

describe("buildPrompt", () => {
  it("constructs prompt for a User Story", () => {
    const workItem: WorkItemDetails = {
      id: 12345,
      title: "Add login button",
      description: "We need a login button on the homepage",
      workItemType: "User Story",
      acceptanceCriteria: "Button is visible and functional",
      reproSteps: "",
    };

    const prompt = buildPrompt(workItem);
    expect(prompt).toContain("User Story");
    expect(prompt).toContain("AB#12345");
    expect(prompt).toContain("Add login button");
    expect(prompt).toContain("We need a login button");
    expect(prompt).toContain("Button is visible and functional");
    expect(prompt).not.toContain("Repro Steps");
  });

  it("includes repro steps for Bugs", () => {
    const workItem: WorkItemDetails = {
      id: 67890,
      title: "Login crashes on submit",
      description: "App crashes when submitting login form",
      workItemType: "Bug",
      acceptanceCriteria: "",
      reproSteps: "1. Open login page\n2. Click submit",
    };

    const prompt = buildPrompt(workItem);
    expect(prompt).toContain("Bug");
    expect(prompt).toContain("AB#67890");
    expect(prompt).toContain("Repro Steps");
    expect(prompt).toContain("1. Open login page");
  });
});
