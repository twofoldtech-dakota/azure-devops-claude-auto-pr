import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import slugify from "slugify";
import { logger } from "./logger.js";

const execFileAsync = promisify(execFile);

export function buildCloneUrl(repoUrl: string, pat: string): string {
  const url = new URL(repoUrl);
  url.username = pat;
  return url.toString();
}

export function buildBranchName(workItemId: number, title: string): string {
  const slug = slugify(title, { lower: true, strict: true })
    .slice(0, 50)
    .replace(/-+$/, "");
  return `feature/AB#${workItemId}-${slug}`;
}

export async function cloneAndBranch(
  repoUrl: string,
  pat: string,
  baseBranch: string,
  branchName: string
): Promise<string> {
  const workDir = await mkdtemp(join(tmpdir(), "auto-pr-"));
  const cloneUrl = buildCloneUrl(repoUrl, pat);

  logger.info({ branchName, workDir }, "Cloning repo and creating branch");

  await execFileAsync("git", ["clone", "--branch", baseBranch, "--single-branch", cloneUrl, workDir]);
  await execFileAsync("git", ["config", "user.name", "Auto-PR Bot"], { cwd: workDir });
  await execFileAsync("git", ["config", "user.email", "auto-pr-bot@noreply.dev"], { cwd: workDir });
  await execFileAsync("git", ["checkout", "-b", branchName], { cwd: workDir });

  return workDir;
}

export async function hasNewCommits(workDir: string, baseBranch: string): Promise<boolean> {
  const { stdout } = await execFileAsync(
    "git", ["log", `${baseBranch}..HEAD`, "--oneline"],
    { cwd: workDir }
  );
  return stdout.trim().length > 0;
}

export async function commitAll(workDir: string, message: string): Promise<void> {
  await execFileAsync("git", ["add", "-A"], { cwd: workDir });
  const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd: workDir });
  if (stdout.trim().length === 0) {
    logger.warn("No changes to commit");
    return;
  }
  await execFileAsync("git", ["commit", "-m", message], { cwd: workDir });
}

export async function push(workDir: string, branchName: string): Promise<void> {
  logger.info({ branchName }, "Pushing branch to remote");
  await execFileAsync("git", ["push", "origin", branchName], { cwd: workDir });
}

export async function cleanup(workDir: string): Promise<void> {
  logger.info({ workDir }, "Cleaning up temp directory");
  await rm(workDir, { recursive: true, force: true });
}
