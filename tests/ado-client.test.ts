import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchWorkItem, type WorkItemDetails } from "../src/ado-client.js";

describe("fetchWorkItem", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches and extracts work item fields", async () => {
    const mockResponse = {
      id: 12345,
      fields: {
        "System.Title": "Fix login button",
        "System.Description": "<p>The button is broken</p>",
        "System.WorkItemType": "Bug",
        "Microsoft.VSTS.TCM.ReproSteps": "<p>Click login</p>",
        "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>Button works</p>",
      },
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    });

    const result = await fetchWorkItem(
      "https://dev.azure.com/testorg",
      "TestProject",
      "test-pat",
      12345
    );

    expect(result.id).toBe(12345);
    expect(result.title).toBe("Fix login button");
    expect(result.description).toBe("<p>The button is broken</p>");
    expect(result.workItemType).toBe("Bug");
    expect(result.reproSteps).toBe("<p>Click login</p>");
    expect(result.acceptanceCriteria).toBe("<p>Button works</p>");

    expect(global.fetch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/TestProject/_apis/wit/workitems/12345?api-version=7.1",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringContaining("Basic"),
        }),
      })
    );
  });

  it("throws on non-OK response", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
    });

    await expect(
      fetchWorkItem("https://dev.azure.com/testorg", "TestProject", "test-pat", 99999)
    ).rejects.toThrow("404");
  });
});
