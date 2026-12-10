import { describe, expect, it, vi } from "vitest";
import { backoffDelay, withRetry } from "./retry";

describe("withRetry (D-3)", () => {
  it("returns at once when the first try works", async () => {
    const fn = vi.fn().mockResolvedValue(7);
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect(await withRetry(fn, { sleep })).toBe(7);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries with exponential backoff and reports each failed try", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("a")).mockRejectedValueOnce(new Error("b")).mockResolvedValue("ok");
    const delays: number[] = [];
    const failed: number[] = [];
    const out = await withRetry(fn, { sleep: async (ms) => void delays.push(ms), onRetry: (n) => void failed.push(n) });
    expect(out).toBe("ok");
    expect(delays).toEqual([800, 1600]);
    expect(failed).toEqual([1, 2]);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("gives up after the attempts and rejects with the last error", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("down"));
    await expect(withRetry(fn, { attempts: 3, sleep: async () => {} })).rejects.toThrow("down");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("caps the delay", () => {
    expect(backoffDelay(1)).toBe(800);
    expect(backoffDelay(5)).toBe(8000);
    expect(backoffDelay(20)).toBe(8000);
  });
});
