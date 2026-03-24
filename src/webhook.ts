export interface ValidationResult {
  valid: boolean;
  workItemId?: number;
  reason?: string;
}

export function validateWebhookEvent(
  payload: any,
  triggerState: string,
  workItemTypes: string[]
): ValidationResult {
  if (payload.eventType !== "workitem.updated") {
    return { valid: false, reason: `Unexpected event type: ${payload.eventType}` };
  }

  const stateChange = payload.resource?.fields?.["System.State"];
  if (!stateChange || stateChange.newValue !== triggerState) {
    return {
      valid: false,
      reason: `State change does not match trigger state "${triggerState}". Got: ${stateChange?.newValue ?? "none"}`,
    };
  }

  const workItemType = payload.resource?.revision?.fields?.["System.WorkItemType"];
  if (!workItemTypes.includes(workItemType)) {
    return {
      valid: false,
      reason: `Unhandled work item type: "${workItemType}". Expected one of: ${workItemTypes.join(", ")}`,
    };
  }

  const workItemId = payload.resource?.workItemId;
  if (!workItemId) {
    return { valid: false, reason: "Missing workItemId in payload" };
  }

  return { valid: true, workItemId };
}
