import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock all dependencies before importing
vi.mock("../src/ado-client.js", () => ({
  fetchWorkItem: vi.fn(),
}));
vi.mock("../src/git.js", () => ({
  cloneAndBranch: vi.fn(),
  hasNewCommits: vi.fn(),
  commitAll: vi.fn(),
  push: vi.fn(),
  cleanup: vi.fn(),
  buildBranchName: vi.fn(),
}));
vi.mock("../src/claude.js", () => ({
  buildPrompt: vi.fn(),
  invokeClaude: vi.fn(),
}));

import { processWorkItem } from "../src/job-processor.js";
import { fetchWorkItem } from "../src/ado-client.js";
import { cloneAndBranch, hasNewCommits, commitAll, push, cleanup, buildBranchName } from "../src/git.js";
import { buildPrompt, invokeClaude } from "../src/claude.js";
import type { Config } from "../src/config.js";

const mockConfig: Config = {
  adoOrgUrl: "https://dev.azure.com/testorg",
  adoPat: "test-pat",
  adoProject: "TestProject",
  repoUrl: "https://dev.azure.com/testorg/proj/_git/repo",
  triggerState: "Active",
  webhookSecret: "test-secret",
  anthropicApiKey: "sk-ant-test",
  port: 3000,
  workItemTypes: ["User Story", "Bug"],
  claudeTimeoutMs: 600000,
  baseBranch: "main",
};

describe("processWorkItem", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(fetchWorkItem).mockResolvedValue({
      id: 12345,
      title: "Fix login",
      description: "Fix it",
      workItemType: "Bug",
      acceptanceCriteria: "",
      reproSteps: "Click login",
    });
    vi.mocked(buildBranchName).mockReturnValue("feature/AB#12345-fix-login");
    vi.mocked(cloneAndBranch).mockResolvedValue("/tmp/auto-pr-abc123");
    vi.mocked(buildPrompt).mockReturnValue("implement this");
    vi.mocked(invokeClaude).mockResolvedValue({ stdout: "done", stderr: "" });
    vi.mocked(hasNewCommits).mockResolvedValue(true);
    vi.mocked(push).mockResolvedValue(undefined);
    vi.mocked(cleanup).mockResolvedValue(undefined);
  });

  it("runs the full pipeline: fetch → clone → claude → push → cleanup", async () => {
    await processWorkItem(12345, mockConfig);

    expect(fetchWorkItem).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg", "TestProject", "test-pat", 12345
    );
    expect(cloneAndBranch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/proj/_git/repo", "test-pat", "main", "feature/AB#12345-fix-login"
    );
    expect(invokeClaude).toHaveBeenCalledWith("/tmp/auto-pr-abc123", "implement this", 600000);
    expect(push).toHaveBeenCalledWith("/tmp/auto-pr-abc123", "feature/AB#12345-fix-login");
    expect(cleanup).toHaveBeenCalledWith("/tmp/auto-pr-abc123");
  });

  it("falls back to commitAll when Claude makes changes but no commits", async () => {
    vi.mocked(hasNewCommits).mockResolvedValueOnce(false);
    // After commitAll, there are commits
    vi.mocked(hasNewCommits).mockResolvedValueOnce(true);

    await processWorkItem(12345, mockConfig);

    expect(commitAll).toHaveBeenCalledWith("/tmp/auto-pr-abc123", "AB#12345: Fix login");
    expect(push).toHaveBeenCalled();
  });

  it("skips push when there are no changes at all", async () => {
    vi.mocked(hasNewCommits).mockResolvedValue(false);

    await processWorkItem(12345, mockConfig);

    expect(push).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalled();
  });

  it("cleans up even when pipeline fails", async () => {
    vi.mocked(invokeClaude).mockRejectedValue(new Error("Claude failed"));

    await expect(processWorkItem(12345, mockConfig)).rejects.toThrow("Claude failed");
    expect(cleanup).toHaveBeenCalledWith("/tmp/auto-pr-abc123");
  });
});
