import { describe, it, expect, vi, beforeEach } from "vitest";
import { JobQueue } from "../src/queue.js";

describe("JobQueue", () => {
  let queue: JobQueue;

  beforeEach(() => {
    queue = new JobQueue();
  });

  it("processes jobs sequentially", async () => {
    const order: number[] = [];

    queue.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 50));
      order.push(1);
    });
    queue.enqueue(async () => {
      order.push(2);
    });

    // Wait for both jobs to complete
    await new Promise((r) => setTimeout(r, 200));

    expect(order).toEqual([1, 2]);
  });

  it("reports if a work item ID is in progress", () => {
    expect(queue.isProcessing(12345)).toBe(false);

    queue.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 100));
    }, 12345);

    expect(queue.isProcessing(12345)).toBe(true);
  });

  it("clears work item ID after job completes", async () => {
    queue.enqueue(async () => {}, 12345);

    await new Promise((r) => setTimeout(r, 50));

    expect(queue.isProcessing(12345)).toBe(false);
  });

  it("clears work item ID after job fails", async () => {
    queue.enqueue(async () => {
      throw new Error("job failed");
    }, 99999);

    await new Promise((r) => setTimeout(r, 50));

    expect(queue.isProcessing(99999)).toBe(false);
  });
});
