import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { WorkItemDetails } from "./ado-client.js";
import { logger } from "./logger.js";

const execFileAsync = promisify(execFile);

export function buildPrompt(workItem: WorkItemDetails): string {
  const sections = [
    `You are implementing ${workItem.workItemType} AB#${workItem.id}: "${workItem.title}"`,
    "",
    `Description: ${workItem.description}`,
  ];

  if (workItem.acceptanceCriteria) {
    sections.push("", `Acceptance Criteria: ${workItem.acceptanceCriteria}`);
  }

  if (workItem.reproSteps) {
    sections.push("", `Repro Steps: ${workItem.reproSteps}`);
  }

  sections.push(
    "",
    `Implement this change in the codebase. Make the necessary code changes and commit them with a clear commit message referencing AB#${workItem.id}.`
  );

  return sections.join("\n");
}

export async function invokeClaude(
  workDir: string,
  prompt: string,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string }> {
  logger.info({ workDir, timeoutMs }, "Invoking Claude Code CLI");

  const { stdout, stderr } = await execFileAsync(
    "claude",
    ["--print", "--dangerously-skip-permissions", prompt],
    {
      cwd: workDir,
      timeout: timeoutMs,
      env: { ...process.env },
      maxBuffer: 10 * 1024 * 1024,
    }
  );

  logger.info({ stdoutLength: stdout.length }, "Claude Code CLI completed");
  if (stderr) {
    logger.warn({ stderr: stderr.slice(0, 500) }, "Claude Code CLI stderr");
  }

  return { stdout, stderr };
}
