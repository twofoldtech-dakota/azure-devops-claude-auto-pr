import { describe, it, expect } from "vitest";
import { validateWebhookEvent } from "../src/webhook.js";

const validPayload = {
  eventType: "workitem.updated",
  resource: {
    id: 1,
    workItemId: 12345,
    fields: {
      "System.State": {
        oldValue: "New",
        newValue: "Active",
      },
    },
    revision: {
      fields: {
        "System.State": "Active",
        "System.WorkItemType": "User Story",
        "System.Title": "Add login button",
      },
    },
  },
};

describe("validateWebhookEvent", () => {
  const triggerState = "Active";
  const workItemTypes = ["User Story", "Bug"];

  it("accepts a valid workitem.updated event", () => {
    const result = validateWebhookEvent(validPayload, triggerState, workItemTypes);
    expect(result.valid).toBe(true);
    expect(result.workItemId).toBe(12345);
  });

  it("rejects wrong event type", () => {
    const payload = { ...validPayload, eventType: "workitem.created" };
    const result = validateWebhookEvent(payload, triggerState, workItemTypes);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("event type");
  });

  it("rejects wrong state", () => {
    const payload = {
      ...validPayload,
      resource: {
        ...validPayload.resource,
        fields: {
          "System.State": { oldValue: "New", newValue: "Resolved" },
        },
      },
    };
    const result = validateWebhookEvent(payload, triggerState, workItemTypes);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("state");
  });

  it("rejects unhandled work item type", () => {
    const payload = {
      ...validPayload,
      resource: {
        ...validPayload.resource,
        revision: {
          fields: {
            ...validPayload.resource.revision.fields,
            "System.WorkItemType": "Epic",
          },
        },
      },
    };
    const result = validateWebhookEvent(payload, triggerState, workItemTypes);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("work item type");
  });

  it("rejects payload without System.State in changed fields", () => {
    const payload = {
      ...validPayload,
      resource: {
        ...validPayload.resource,
        fields: {},
      },
    };
    const result = validateWebhookEvent(payload, triggerState, workItemTypes);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("state");
  });
});
