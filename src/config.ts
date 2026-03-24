export interface Config {
  adoOrgUrl: string;
  adoPat: string;
  adoProject: string;
  repoUrl: string;
  triggerState: string;
  webhookSecret: string;
  anthropicApiKey: string | undefined;
  port: number;
  workItemTypes: string[];
  claudeTimeoutMs: number;
  baseBranch: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): Config {
  return {
    adoOrgUrl: requireEnv("ADO_ORG_URL"),
    adoPat: requireEnv("ADO_PAT"),
    adoProject: requireEnv("ADO_PROJECT"),
    repoUrl: requireEnv("REPO_URL"),
    triggerState: requireEnv("TRIGGER_STATE"),
    webhookSecret: requireEnv("WEBHOOK_SECRET"),
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    port: parseInt(process.env.PORT || "3000", 10),
    workItemTypes: (process.env.WORK_ITEM_TYPES || "User Story,Bug")
      .split(",")
      .map((t) => t.trim()),
    claudeTimeoutMs: parseInt(process.env.CLAUDE_TIMEOUT_MS || "600000", 10),
    baseBranch: process.env.BASE_BRANCH || "main",
  };
}
