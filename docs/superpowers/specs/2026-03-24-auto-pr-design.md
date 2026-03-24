# Auto-PR: Automated Azure DevOps Work Item Implementation

## Overview

A Node.js/TypeScript Express server running in a Docker container on Azure Container Instance (ACI). When a work item in Azure DevOps changes to a configured state, the system clones a repository, invokes Claude Code CLI to implement the change, and pushes a feature branch for human review.

## Architecture

Single-container architecture with three responsibilities:

1. **Webhook endpoint** — Receives ADO Service Hook POST requests on work item state changes
2. **Job processor** — Clones repo, invokes Claude Code CLI, commits and pushes a branch
3. **Configuration** — Reads settings from environment variables

### Flow

```
ADO Work Item state change
  → ADO Service Hook POST to /webhook
  → Server validates event (correct state, correct work item type)
  → Returns 200 immediately
  → Background: fetches full work item details from ADO API
  → Clones repo into temp directory
  → Creates branch: feature/AB#<id>-<title-slug>
  → Invokes Claude Code CLI with work item context as prompt
  → Pushes branch to remote
  → Cleans up temp directory
```

## Webhook Handling & Event Validation

The Express server exposes a single `POST /webhook` endpoint.

**Validation rules:**
1. Event type is `workitem.updated` (from `eventType` field in payload)
2. State change matches the configured trigger state — compare `resource.fields["System.State"].newValue` to `TRIGGER_STATE`
3. Work item type is one we handle — check `resource.revision.fields["System.WorkItemType"]` against `WORK_ITEM_TYPES`
4. Work item isn't already being processed (dedup by work item ID from `resource.workItemId`, in-memory set)

**ADO webhook payload structure** (key paths for `workitem.updated`):
- `resource.fields` contains **only changed fields** with `oldValue`/`newValue` structure
- `resource.revision.fields` contains the full current field values as flat strings
```json
{
  "eventType": "workitem.updated",
  "resource": {
    "id": 1,
    "workItemId": 12345,
    "fields": {
      "System.State": {
        "oldValue": "New",
        "newValue": "Active"
      }
    },
    "revision": {
      "fields": {
        "System.State": "Active",
        "System.WorkItemType": "User Story",
        "System.Title": "Add login button"
      }
    }
  }
}
```

**Async processing pattern:**
- Returns `200 OK` immediately after validation (ADO has a 20-second webhook timeout)
- Actual work runs asynchronously in the background
- Invalid events also return `200` to prevent ADO retries

**Authentication:**
- ADO Service Hooks support basic auth (username/password) on the webhook URL
- The webhook URL includes the secret as a query parameter: `http://<host>:3000/webhook?secret=<WEBHOOK_SECRET>`
- The server validates the `secret` query parameter against the configured `WEBHOOK_SECRET`
- Requests without a valid secret are rejected with `401`

**Error handling:**
- Failed jobs log the error with work item ID
- Dedup set clears the work item ID on completion (success or failure) for retry eligibility

## Job Processing Pipeline

### Step 1: Fetch full work item details
- Call ADO REST API: `GET /_apis/wit/workitems/{workItemId}` (using `resource.workItemId` from the webhook payload)
- Extract: title, description, acceptance criteria, repro steps (bugs), work item type, ID

### Step 2: Clone & branch
- Clone configured repo into temp directory (`os.tmpdir()` + unique suffix)
- Git auth via PAT embedded in clone URL: `https://{PAT}@dev.azure.com/...`
- Set local git config in the cloned repo:
  - `git config user.name "Auto-PR Bot"`
  - `git config user.email "auto-pr-bot@noreply.dev"`
- Create and checkout branch: `feature/AB#<id>-<title-slug>`
- Title slug: lowercase, special chars → hyphens, truncated to ~50 chars

### Step 3: Invoke Claude Code CLI
- Spawn `claude` as child process with:
  - `--print` flag (non-interactive mode)
  - `--dangerously-skip-permissions` (unattended execution)
  - Working directory: cloned repo
  - Prompt constructed from work item details:
    ```
    You are implementing [Bug/User Story] AB#<id>: "<title>"

    Description: <description>
    Acceptance Criteria: <acceptance criteria>

    Implement this change in the codebase. Make the necessary code
    changes and commit them with a clear commit message referencing
    AB#<id>.
    ```
- Capture stdout/stderr for logging
- Timeout: configurable, default 10 minutes

### Step 3.5: Verify commits
- After Claude Code CLI completes, check if new commits exist on the branch (`git log BASE_BRANCH..HEAD --oneline`)
- If Claude made file changes but did not commit, run `git add -A && git commit -m "AB#<id>: <title>"` as a fallback
- If no file changes exist at all, log a warning with the work item ID and skip push — this is a no-op

### Step 4: Push
- Only runs if Step 3.5 confirmed new commits exist
- `git push origin feature/AB#<id>-<title-slug>`
- Log branch name and work item ID on success

### Step 5: Cleanup
- Remove temp directory regardless of outcome

### Concurrency
- Jobs run sequentially (one at a time)
- New webhooks queue in memory (simple array + processing flag)
- Prevents resource contention on the container
- **Known limitation:** In-flight jobs and queued jobs are lost on container restart. This is an accepted trade-off for simplicity. ADO can re-trigger via another state change if needed.

## Configuration

All configuration via environment variables.

### Required

| Variable | Purpose | Example |
|---|---|---|
| `ADO_ORG_URL` | ADO organization URL | `https://dev.azure.com/myorg` |
| `ADO_PAT` | Personal Access Token for ADO API + git clone | `xxxxxxxxxxxx` |
| `ADO_PROJECT` | ADO project name | `MyProject` |
| `REPO_URL` | Git repo clone URL (HTTPS) | `https://dev.azure.com/myorg/proj/_git/repo` |
| `TRIGGER_STATE` | Work item state that triggers processing | `Active` |
| `WEBHOOK_SECRET` | Shared secret for webhook authentication | `my-secret-123` |
| `ANTHROPIC_API_KEY` | API key for Claude Code | `sk-ant-...` |

### Optional

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Server listen port | `3000` |
| `WORK_ITEM_TYPES` | Comma-separated types to handle | `User Story,Bug` |
| `CLAUDE_TIMEOUT_MS` | Max time for Claude CLI execution | `600000` (10 min) |
| `BASE_BRANCH` | Branch to clone/branch from | `main` |
| `LOG_LEVEL` | Logging verbosity | `info` |

## Docker & Deployment

### Dockerfile
- Base image: `node:20-slim`
- Install `git` via apt
- Install Claude Code CLI globally: `npm install -g @anthropic-ai/claude-code`
- Copy app, `npm install --production`, expose port 3000
- Entrypoint: `node dist/index.js`

### ACI Configuration
- Single container group, one container
- Exposed on port 3000 (public IP or internal via VNet)
- Environment variables set via ACI config (secrets for PAT, API key, webhook secret)
- Resources: 2 vCPU, 4 GB RAM (Express server + git clone + Claude CLI subprocess)
- Restart policy: `Always`

### ADO Service Hook Setup (manual, documented)
1. ADO Project Settings → Service Hooks → Create subscription
2. Event: "Work item updated"
3. Filter: state changes to configured trigger state
4. Action: Web Hook → URL: `http://<ACI-IP>:3000/webhook?secret=<your-secret>`

## Project Structure

```
auto-pr/
├── src/
│   ├── index.ts              # Express server setup, starts listening
│   ├── webhook.ts            # POST /webhook handler, validation logic
│   ├── job-processor.ts      # Clone, invoke Claude, push pipeline
│   ├── ado-client.ts         # ADO REST API calls (fetch work item details)
│   ├── git.ts                # Git operations (clone, branch, push, cleanup)
│   ├── claude.ts             # Claude Code CLI subprocess invocation
│   ├── config.ts             # Environment variable loading & validation
│   ├── queue.ts              # Simple in-memory job queue (sequential processing)
│   └── logger.ts             # Structured logging (pino)
├── Dockerfile
├── docker-compose.yml        # Local dev with env vars
├── package.json
├── tsconfig.json
├── .env.example              # Documented env vars (no real values)
└── .gitignore
```

### Dependencies
- `express` — HTTP server
- `pino` — structured JSON logging
- `slugify` — title-to-branch-name conversion
- `typescript` + `tsx` — build and dev tooling
