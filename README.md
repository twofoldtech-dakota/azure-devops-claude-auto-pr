# Auto-PR

Automatically implements Azure DevOps work items using Claude Code. When a work item moves to a configured state (e.g., "Active"), this service clones your repo, lets Claude implement the change, and pushes a feature branch for you to review.

## How It Works

```
Work item moves to "Active" in Azure DevOps
  -> ADO sends a webhook to this service
  -> Service fetches the full work item details (title, description, acceptance criteria)
  -> Clones your repo into a temp directory
  -> Creates a branch: feature/AB#12345-fix-login-button
  -> Runs Claude Code CLI to implement the work item
  -> Pushes the branch
  -> You pull the branch and review the changes
```

## Prerequisites

- [Node.js 20+](https://nodejs.org/)
- [Docker](https://docs.docker.com/get-docker/) (for deployment)
- **Claude Code authentication** -- either an [Anthropic API key](https://console.anthropic.com/) or a Claude Pro/Max subscription (see [Authentication](#authentication) below)
- An Azure DevOps [Personal Access Token (PAT)](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate) with **Code (Read & Write)** and **Work Items (Read)** permissions

## Quick Start

### 1. Clone and install

```bash
git clone <repo-url> auto-pr
cd auto-pr
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
# Your Azure DevOps org URL
ADO_ORG_URL=https://dev.azure.com/myorg

# PAT with Code (Read & Write) and Work Items (Read) scopes
ADO_PAT=your-personal-access-token

# The ADO project containing your work items
ADO_PROJECT=MyProject

# The repo to clone and push branches to
REPO_URL=https://dev.azure.com/myorg/MyProject/_git/MyRepo

# Which work item state triggers implementation (e.g., Active, Ready for Dev)
TRIGGER_STATE=Active

# A secret string to authenticate incoming webhooks
WEBHOOK_SECRET=pick-a-random-string-here

# Anthropic API key (optional if using Claude subscription -- see Authentication section)
ANTHROPIC_API_KEY=sk-ant-...
```

### 3. Run locally

```bash
npm run dev
```

The server starts on `http://localhost:3000`. You can test the health endpoint:

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

### 4. Deploy with Docker

```bash
npm run build
docker build -t auto-pr .
docker run -p 3000:3000 --env-file .env auto-pr
```

Or use Docker Compose:

```bash
npm run build
docker compose up -d
```

### 5. Set up the Azure DevOps webhook

1. Go to your ADO project **Project Settings** > **Service Hooks**
2. Click **Create subscription**
3. Choose **Web Hooks** as the service
4. Set the trigger:
   - Event: **Work item updated**
   - (Optional) Filter by area path, work item type, etc.
5. Set the action:
   - URL: `http://<your-server-ip>:3000/webhook?secret=<your-webhook-secret>`
   - Leave other settings as default
6. Click **Finish**

Now when you move a User Story or Bug to the configured state, the service will automatically create an implementation branch.

## Configuration Reference

### Required

| Variable | Description |
|---|---|
| `ADO_ORG_URL` | Azure DevOps organization URL (e.g., `https://dev.azure.com/myorg`) |
| `ADO_PAT` | Personal Access Token for API access and git operations |
| `ADO_PROJECT` | Name of the ADO project |
| `REPO_URL` | HTTPS clone URL of the target repository |
| `TRIGGER_STATE` | Work item state that triggers processing |
| `WEBHOOK_SECRET` | Shared secret for webhook authentication |

### Optional

| Variable | Default | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | -- | Anthropic API key. Not needed if using Claude subscription auth. |
| `PORT` | `3000` | Server listen port |
| `WORK_ITEM_TYPES` | `User Story,Bug` | Comma-separated list of work item types to handle |
| `CLAUDE_TIMEOUT_MS` | `600000` | Max time (ms) for Claude to work (default: 10 min) |
| `BASE_BRANCH` | `main` | Branch to create feature branches from |
| `LOG_LEVEL` | `info` | Log verbosity (`debug`, `info`, `warn`, `error`) |

## Authentication

Claude Code CLI supports two ways to authenticate. You can use either one.

### Option 1: Anthropic API Key (pay per use)

Set the `ANTHROPIC_API_KEY` environment variable. Claude Code will use the Anthropic API directly and you pay per token.

```env
ANTHROPIC_API_KEY=sk-ant-...
```

This is the simplest option -- just set the env var and it works.

### Option 2: Claude Subscription (Pro/Max)

If you have a Claude Pro or Max subscription, you can use that instead of an API key. Claude Code CLI is already installed in the Docker container, so you just need to log in.

**For local development:**

```bash
# Log in interactively (opens browser)
claude login
```

Once logged in, Claude Code stores your credentials locally. Just omit `ANTHROPIC_API_KEY` from your `.env` file and Claude Code will use your subscription.

**For Docker deployment:**

Since the Docker container can't open a browser, you need to pass your session credentials. After logging in locally, you can find your credentials and pass them as environment variables:

```bash
# After running 'claude login' locally, your auth is stored in ~/.claude/
# You can mount it into the container:
docker run -p 3000:3000 --env-file .env \
  -v ~/.claude:/root/.claude:ro \
  auto-pr
```

Or in `docker-compose.yml`:

```yaml
services:
  auto-pr:
    build: .
    ports:
      - "3000:3000"
    env_file:
      - .env
    volumes:
      - ~/.claude:/root/.claude:ro
    restart: always
```

**For ACI deployment with subscription auth**, you would need to build a custom image that includes your Claude credentials, or use a volume mount from Azure File Share.

### Which should I use?

| | API Key | Subscription |
|---|---|---|
| **Setup** | Set one env var | Login + mount credentials |
| **Billing** | Pay per token used | Included in your subscription |
| **Docker** | Just works | Needs credential mount |
| **Best for** | Production / teams | Personal use / cost savings |

## Branch Naming

Branches are created with the format:

```
feature/AB#<work-item-id>-<title-slug>
```

For example, work item #12345 titled "Fix login button" becomes:

```
feature/AB#12345-fix-login-button
```

## Project Structure

```
src/
  index.ts           - Express server and webhook endpoint
  config.ts          - Environment variable loading
  webhook.ts         - Webhook payload validation
  ado-client.ts      - Azure DevOps REST API client
  git.ts             - Git clone, branch, push operations
  claude.ts          - Claude Code CLI invocation
  queue.ts           - Sequential job queue
  job-processor.ts   - Orchestrates the full pipeline
  logger.ts          - Pino structured logging
```

## Development

```bash
# Run in dev mode (auto-reload)
npm run dev

# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Build TypeScript
npm run build
```

## How the Pipeline Works

When a valid webhook arrives, the service:

1. **Validates** the event (correct state, correct work item type, not already processing)
2. **Fetches** the full work item from the ADO API (title, description, acceptance criteria, repro steps)
3. **Clones** the repo and creates a feature branch
4. **Invokes Claude Code CLI** with the work item details as a prompt
5. **Verifies** Claude created commits; if not, commits any file changes as a fallback
6. **Pushes** the branch to the remote
7. **Cleans up** the temporary directory

Jobs are processed one at a time. If a webhook arrives while a job is running, it queues up and runs when the current job finishes.

## Deployment to Azure Container Instance

Example ACI deployment using the Azure CLI:

```bash
az container create \
  --resource-group myResourceGroup \
  --name auto-pr \
  --image <your-registry>/auto-pr:latest \
  --ports 3000 \
  --cpu 2 \
  --memory 4 \
  --restart-policy Always \
  --environment-variables \
    ADO_ORG_URL=https://dev.azure.com/myorg \
    ADO_PROJECT=MyProject \
    REPO_URL=https://dev.azure.com/myorg/MyProject/_git/MyRepo \
    TRIGGER_STATE=Active \
    WORK_ITEM_TYPES="User Story,Bug" \
  --secure-environment-variables \
    ADO_PAT=<your-pat> \
    WEBHOOK_SECRET=<your-secret> \
    ANTHROPIC_API_KEY=<your-key>   # optional, omit if using subscription auth
```

Use `--secure-environment-variables` for secrets so they don't appear in Azure portal or CLI output.

## Known Limitations

- **Single repo only** -- all work items map to one configured repository
- **In-memory queue** -- queued and in-flight jobs are lost if the container restarts
- **No PR creation** -- only pushes branches; you review and create PRs manually
- **Sequential processing** -- one work item at a time to avoid resource contention
