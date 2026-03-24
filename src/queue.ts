import { logger } from "./logger.js";

type Job = () => Promise<void>;

export class JobQueue {
  private queue: Array<{ job: Job; workItemId?: number }> = [];
  private activeWorkItemIds = new Set<number>();
  private processing = false;

  enqueue(job: Job, workItemId?: number): void {
    if (workItemId !== undefined) {
      this.activeWorkItemIds.add(workItemId);
    }
    this.queue.push({ job, workItemId });
    this.processNext();
  }

  isProcessing(workItemId: number): boolean {
    return this.activeWorkItemIds.has(workItemId);
  }

  private async processNext(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;

    this.processing = true;
    const { job, workItemId } = this.queue.shift()!;

    try {
      await job();
    } catch (error) {
      logger.error({ error, workItemId }, "Job failed");
    } finally {
      if (workItemId !== undefined) {
        this.activeWorkItemIds.delete(workItemId);
      }
      this.processing = false;
      this.processNext();
    }
  }
}
