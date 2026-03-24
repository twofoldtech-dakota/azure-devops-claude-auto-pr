import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Config } from "../src/config.js";

describe("loadConfig", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  function setRequiredEnv() {
    process.env.ADO_ORG_URL = "https://dev.azure.com/testorg";
    process.env.ADO_PAT = "test-pat";
    process.env.ADO_PROJECT = "TestProject";
    process.env.REPO_URL = "https://dev.azure.com/testorg/proj/_git/repo";
    process.env.TRIGGER_STATE = "Active";
    process.env.WEBHOOK_SECRET = "test-secret";
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
  }

  it("loads all required env vars", async () => {
    setRequiredEnv();
    const { loadConfig } = await import("../src/config.js");
    const config = loadConfig();
    expect(config.adoOrgUrl).toBe("https://dev.azure.com/testorg");
    expect(config.adoPat).toBe("test-pat");
    expect(config.adoProject).toBe("TestProject");
    expect(config.repoUrl).toBe("https://dev.azure.com/testorg/proj/_git/repo");
    expect(config.triggerState).toBe("Active");
    expect(config.webhookSecret).toBe("test-secret");
    expect(config.anthropicApiKey).toBe("sk-ant-test");
  });

  it("throws if a required env var is missing", async () => {
    // ADO_ORG_URL is missing
    process.env.ADO_PAT = "test-pat";
    const { loadConfig } = await import("../src/config.js");
    expect(() => loadConfig()).toThrow("ADO_ORG_URL");
  });

  it("uses defaults for optional vars", async () => {
    setRequiredEnv();
    const { loadConfig } = await import("../src/config.js");
    const config = loadConfig();
    expect(config.port).toBe(3000);
    expect(config.workItemTypes).toEqual(["User Story", "Bug"]);
    expect(config.claudeTimeoutMs).toBe(600000);
    expect(config.baseBranch).toBe("main");
  });

  it("parses WORK_ITEM_TYPES as comma-separated list", async () => {
    setRequiredEnv();
    process.env.WORK_ITEM_TYPES = "Bug,Task,Epic";
    const { loadConfig } = await import("../src/config.js");
    const config = loadConfig();
    expect(config.workItemTypes).toEqual(["Bug", "Task", "Epic"]);
  });

  it("allows ANTHROPIC_API_KEY to be omitted", async () => {
    setRequiredEnv();
    delete process.env.ANTHROPIC_API_KEY;
    const { loadConfig } = await import("../src/config.js");
    const config = loadConfig();
    expect(config.anthropicApiKey).toBeUndefined();
  });
});
