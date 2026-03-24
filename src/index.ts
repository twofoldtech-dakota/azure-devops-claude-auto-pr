import { timingSafeEqual } from "node:crypto";
import express from "express";
import { loadConfig } from "./config.js";
import { validateWebhookEvent } from "./webhook.js";
import { processWorkItem } from "./job-processor.js";
import { JobQueue } from "./queue.js";
import { logger } from "./logger.js";

const config = loadConfig();
const queue = new JobQueue();
const app = express();

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/webhook", (req, res) => {
  // Authenticate using timing-safe comparison
  const secret = req.query.secret as string;
  const secretBuffer = Buffer.from(secret || "");
  const expectedBuffer = Buffer.from(config.webhookSecret);
  if (secretBuffer.length !== expectedBuffer.length || !timingSafeEqual(secretBuffer, expectedBuffer)) {
    logger.warn("Webhook received with invalid secret");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  // Validate
  const result = validateWebhookEvent(req.body, config.triggerState, config.workItemTypes);

  if (!result.valid) {
    logger.info({ reason: result.reason }, "Webhook event rejected");
    res.status(200).json({ accepted: false, reason: result.reason });
    return;
  }

  const workItemId = result.workItemId!;

  // Dedup check
  if (queue.isProcessing(workItemId)) {
    logger.info({ workItemId }, "Work item already being processed, skipping");
    res.status(200).json({ accepted: false, reason: "Already processing" });
    return;
  }

  // Enqueue
  queue.enqueue(async () => {
    await processWorkItem(workItemId, config);
  }, workItemId);

  logger.info({ workItemId }, "Work item enqueued for processing");
  res.status(200).json({ accepted: true, workItemId });
});

app.listen(config.port, () => {
  logger.info({ port: config.port }, "Auto-PR server listening");
});
