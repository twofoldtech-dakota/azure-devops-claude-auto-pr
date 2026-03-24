import type { Config } from "./config.js";
import { fetchWorkItem } from "./ado-client.js";
import { buildBranchName, cloneAndBranch, hasNewCommits, commitAll, push, cleanup } from "./git.js";
import { buildPrompt, invokeClaude } from "./claude.js";
import { logger } from "./logger.js";

export async function processWorkItem(workItemId: number, config: Config): Promise<void> {
  logger.info({ workItemId }, "Starting work item processing");

  const workItem = await fetchWorkItem(
    config.adoOrgUrl,
    config.adoProject,
    config.adoPat,
    workItemId
  );

  const branchName = buildBranchName(workItem.id, workItem.title);
  const workDir = await cloneAndBranch(config.repoUrl, config.adoPat, config.baseBranch, branchName);

  try {
    const prompt = buildPrompt(workItem);
    await invokeClaude(workDir, prompt, config.claudeTimeoutMs);

    // Verify commits exist
    let hasCommits = await hasNewCommits(workDir, config.baseBranch);

    if (!hasCommits) {
      // Fallback: commit any staged/unstaged changes Claude made
      logger.info({ workItemId }, "No commits found, attempting fallback commit");
      await commitAll(workDir, `AB#${workItem.id}: ${workItem.title}`);
      hasCommits = await hasNewCommits(workDir, config.baseBranch);
    }

    if (hasCommits) {
      await push(workDir, branchName);
      logger.info({ workItemId, branchName }, "Branch pushed successfully");
    } else {
      logger.warn({ workItemId }, "No changes produced by Claude, skipping push");
    }
  } finally {
    await cleanup(workDir);
  }
}
