# Auto-PR Architecture Diagram

## System Overview

```mermaid
graph TB
    subgraph "Azure DevOps"
        WI[📋 Work Item<br/>State → Active]
        SH[🔗 Service Hook<br/>workitem.updated]
        ADO_API[📡 ADO REST API<br/>Work Items]
        REPO[📦 Git Repository]
    end

    subgraph "Auto-PR Service (Node.js / Docker)"
        subgraph "HTTP Layer"
            EXPRESS[🌐 Express Server<br/>POST /webhook<br/>GET /health]
            AUTH[🔒 Webhook Auth<br/>Timing-safe secret<br/>comparison]
            VALIDATE[✅ Webhook Validator<br/>Event type check<br/>State change check<br/>Work item type filter]
        end

        subgraph "Processing Layer"
            QUEUE[📥 Job Queue<br/>In-memory FIFO<br/>Sequential processing<br/>Dedup tracking]
            PROCESSOR[⚙️ Job Processor<br/>Pipeline orchestrator]
        end

        subgraph "Integration Layer"
            ADO_CLIENT[📡 ADO Client<br/>Fetch work item details]
            GIT_OPS[🔀 Git Operations<br/>Clone / Branch / Push]
            CLAUDE_CLI[🤖 Claude Code CLI<br/>--print<br/>--dangerously-skip-permissions]
        end

        CONFIG[⚙️ Config Manager<br/>Environment variables]
        LOGGER[📝 Pino Logger<br/>Structured JSON]
    end

    subgraph "External"
        CLAUDE_API[☁️ Claude API<br/>Anthropic]
    end

    WI -->|state change| SH
    SH -->|POST /webhook?secret=...| EXPRESS
    EXPRESS --> AUTH
    AUTH --> VALIDATE
    VALIDATE -->|enqueue| QUEUE
    QUEUE -->|dequeue| PROCESSOR

    PROCESSOR -->|1. fetch details| ADO_CLIENT
    ADO_CLIENT -->|REST API call| ADO_API

    PROCESSOR -->|2. clone & branch| GIT_OPS
    GIT_OPS -->|clone with PAT| REPO

    PROCESSOR -->|3. invoke| CLAUDE_CLI
    CLAUDE_CLI -->|API calls| CLAUDE_API

    PROCESSOR -->|4. push branch| GIT_OPS
    GIT_OPS -->|push feature branch| REPO

    CONFIG -.->|configures| EXPRESS
    CONFIG -.->|configures| ADO_CLIENT
    CONFIG -.->|configures| GIT_OPS
    CONFIG -.->|configures| CLAUDE_CLI
    LOGGER -.->|logs all steps| PROCESSOR

    style WI fill:#0078d4,color:#fff
    style CLAUDE_CLI fill:#d97706,color:#fff
    style CLAUDE_API fill:#d97706,color:#fff
    style QUEUE fill:#059669,color:#fff
    style PROCESSOR fill:#059669,color:#fff
    style AUTH fill:#dc2626,color:#fff
```

## Request Lifecycle

```mermaid
sequenceDiagram
    participant ADO as Azure DevOps
    participant WH as Webhook Endpoint
    participant Q as Job Queue
    participant JP as Job Processor
    participant API as ADO REST API
    participant Git as Git Operations
    participant Claude as Claude Code CLI
    participant Repo as Git Repository

    ADO->>WH: POST /webhook?secret=xxx<br/>(work item state → Active)
    WH->>WH: Validate secret (timing-safe)
    WH->>WH: Validate event type & state change
    WH->>WH: Check work item type allow-list
    WH->>WH: Check dedup (not already processing)
    WH-->>ADO: 200 OK (immediate response)

    WH->>Q: Enqueue job (work item ID)

    Note over Q: Sequential processing<br/>One job at a time

    Q->>JP: Dequeue & process

    JP->>API: GET /workitems/{id}
    API-->>JP: Title, description,<br/>acceptance criteria, repro steps

    JP->>Git: Clone repository
    Git->>Repo: git clone (with PAT auth)
    Repo-->>Git: Repository contents

    JP->>Git: Create feature branch
    Note over Git: feature/AB#{id}-{title-slug}

    JP->>Claude: Spawn CLI with prompt
    Note over Claude: Working dir = cloned repo<br/>Timeout: 10 min (configurable)
    Claude->>Claude: Implement changes & commit

    JP->>Git: Check for new commits
    alt No commits but file changes
        JP->>Git: Fallback commit
    end

    alt Commits exist
        JP->>Git: Push feature branch
        Git->>Repo: git push origin feature/AB#...
    else No changes
        Note over JP: Skip push (log warning)
    end

    JP->>Git: Cleanup temp directory
    Q->>Q: Clear dedup, process next job
```

## Module Dependency Map

```mermaid
graph LR
    subgraph "Entry Point"
        INDEX[index.ts<br/>Express server]
    end

    subgraph "Validation"
        WEBHOOK[webhook.ts<br/>Payload validation]
    end

    subgraph "Processing"
        QUEUE_MOD[queue.ts<br/>Job queue]
        JOB_PROC[job-processor.ts<br/>Pipeline orchestrator]
    end

    subgraph "Integrations"
        ADO[ado-client.ts<br/>ADO API client]
        GIT_MOD[git.ts<br/>Git operations]
        CLAUDE_MOD[claude.ts<br/>Claude CLI wrapper]
    end

    subgraph "Infrastructure"
        CONFIG_MOD[config.ts<br/>Env var loading]
        LOGGER_MOD[logger.ts<br/>Pino logger]
    end

    INDEX --> WEBHOOK
    INDEX --> QUEUE_MOD
    INDEX --> CONFIG_MOD
    INDEX --> LOGGER_MOD

    QUEUE_MOD --> JOB_PROC

    JOB_PROC --> ADO
    JOB_PROC --> GIT_MOD
    JOB_PROC --> CLAUDE_MOD
    JOB_PROC --> LOGGER_MOD

    ADO --> CONFIG_MOD
    GIT_MOD --> CONFIG_MOD
    CLAUDE_MOD --> CONFIG_MOD

    style INDEX fill:#3b82f6,color:#fff
    style JOB_PROC fill:#059669,color:#fff
    style CLAUDE_MOD fill:#d97706,color:#fff
```

## Configuration

```mermaid
graph LR
    subgraph "Required"
        R1[ADO_ORG_URL]
        R2[ADO_PAT]
        R3[ADO_PROJECT]
        R4[REPO_URL]
        R5[TRIGGER_STATE]
        R6[WEBHOOK_SECRET]
    end

    subgraph "Optional"
        O1["ANTHROPIC_API_KEY"]
        O2["PORT (3000)"]
        O3["WORK_ITEM_TYPES<br/>(User Story,Bug)"]
        O4["CLAUDE_TIMEOUT_MS<br/>(600000)"]
        O5["BASE_BRANCH (main)"]
        O6["LOG_LEVEL (info)"]
    end

    subgraph "Used By"
        C1[ADO Client]
        C2[Git Operations]
        C3[Claude CLI]
        C4[Express Server]
        C5[Webhook Validator]
    end

    R1 & R2 & R3 --> C1
    R2 & R4 & O5 --> C2
    O1 & O4 --> C3
    O2 --> C4
    R5 & R6 & O3 --> C5
```

## Deployment Architecture

```mermaid
graph TB
    subgraph "Azure Cloud"
        ACI[Azure Container Instance<br/>CPU: 2 / RAM: 4GB]
        subgraph "Docker Container (node:20-slim)"
            APP[Auto-PR Service<br/>node dist/index.js]
            CLAUDE_INSTALLED[Claude Code CLI<br/>npm -g @anthropic-ai/claude-code]
            GIT_INSTALLED[Git client]
        end
        ACI --> APP
    end

    subgraph "Azure DevOps"
        SERVICE_HOOK[Service Hook<br/>Work Item Updated]
        ADO_GIT[Azure DevOps Git]
        ADO_WIT[Work Item Tracking API]
    end

    subgraph "Anthropic"
        CLAUDE_SVC[Claude API]
    end

    SERVICE_HOOK -->|"HTTP POST<br/>:3000/webhook"| ACI
    APP -->|"REST API"| ADO_WIT
    APP -->|"git clone/push"| ADO_GIT
    APP -->|"claude CLI → API"| CLAUDE_SVC

    style ACI fill:#0078d4,color:#fff
    style APP fill:#059669,color:#fff
    style CLAUDE_SVC fill:#d97706,color:#fff
```
