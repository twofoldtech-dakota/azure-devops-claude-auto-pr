import { describe, it, expect } from "vitest";
import { buildCloneUrl, buildBranchName } from "../src/git.js";

describe("buildCloneUrl", () => {
  it("embeds PAT into HTTPS clone URL", () => {
    const url = buildCloneUrl(
      "https://dev.azure.com/myorg/proj/_git/repo",
      "my-pat-token"
    );
    expect(url).toBe("https://my-pat-token@dev.azure.com/myorg/proj/_git/repo");
  });
});

describe("buildBranchName", () => {
  it("creates branch name from work item ID and title", () => {
    const branch = buildBranchName(12345, "Fix login button");
    expect(branch).toBe("feature/AB#12345-fix-login-button");
  });

  it("truncates long titles", () => {
    const longTitle = "This is a very long title that should be truncated to keep branch names reasonable";
    const branch = buildBranchName(12345, longTitle);
    expect(branch.length).toBeLessThanOrEqual(80);
    expect(branch).toMatch(/^feature\/AB#12345-/);
  });

  it("strips special characters", () => {
    const branch = buildBranchName(12345, "Fix: the [login] (button) & form!");
    expect(branch).toBe("feature/AB#12345-fix-the-login-button-and-form");
  });
});
