import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sonner is mocked: what is asserted is the contract the page depends on —
 * which toast fires, and what its action does when the reader clicks it.
 */
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));

import { announceExecution, executionHref } from "./execution-toast";

const router = { push: vi.fn() };

function lastAction(kind: "success" | "error" | "info") {
  const call = toast[kind].mock.calls.at(-1);
  expect(call, `no ${kind} toast`).toBeTruthy();

  return (call![1] as { action?: { label: string; onClick: () => void }; description?: string })?.action;
}

describe("announceExecution", () => {
  beforeEach(() => {
    toast.success.mockClear();
    toast.error.mockClear();
    toast.info.mockClear();
    router.push.mockClear();
  });

  it("points at the execution it is talking about", () => {
    announceExecution(router, 42);

    expect(toast.success).toHaveBeenCalledOnce();
    const action = lastAction("success");
    expect(action?.label).toBe("Voir le détail");

    action?.onClick();
    expect(router.push).toHaveBeenCalledWith("/dashboard/executions/42");
  });

  it("turns a failure into a way in, not just a status", () => {
    announceExecution(router, 7, "failed");

    expect(toast.error).toHaveBeenCalledOnce();
    const call = toast.error.mock.calls[0][1] as { description?: string };
    expect(call.description).toContain("cassé");

    lastAction("error")?.onClick();
    expect(router.push).toHaveBeenCalledWith("/dashboard/executions/7");
  });

  it("keeps completed and cancelled apart, both reachable", () => {
    announceExecution(router, 8, "completed");
    expect(toast.success).toHaveBeenCalledOnce();

    announceExecution(router, 9, "cancelled");
    expect(toast.info).toHaveBeenCalledOnce();

    lastAction("info")?.onClick();
    expect(router.push).toHaveBeenCalledWith("/dashboard/executions/9");
  });

  it("accepts the id as a string, which is what the API may send", () => {
    expect(executionHref("31")).toBe("/dashboard/executions/31");
  });
});
