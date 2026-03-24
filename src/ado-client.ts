export interface WorkItemDetails {
  id: number;
  title: string;
  description: string;
  workItemType: string;
  acceptanceCriteria: string;
  reproSteps: string;
}

export async function fetchWorkItem(
  orgUrl: string,
  project: string,
  pat: string,
  workItemId: number
): Promise<WorkItemDetails> {
  const url = `${orgUrl}/${project}/_apis/wit/workitems/${workItemId}?api-version=7.1`;
  const auth = Buffer.from(`:${pat}`).toString("base64");

  const response = await fetch(url, {
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch work item ${workItemId}: ${response.status} ${response.statusText}`
    );
  }

  const data = await response.json();
  const fields = data.fields;

  return {
    id: data.id,
    title: fields["System.Title"] || "",
    description: fields["System.Description"] || "",
    workItemType: fields["System.WorkItemType"] || "",
    acceptanceCriteria: fields["Microsoft.VSTS.Common.AcceptanceCriteria"] || "",
    reproSteps: fields["Microsoft.VSTS.TCM.ReproSteps"] || "",
  };
}
