// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MessageType } from "@/types";
import { blankBuildTimeEnv } from "@/test-utils/runtimeConfigStub";

/**
 * The line under a partial answer that a time limit cut (frontend#240): it
 * names the limit, shows only once the stream is over, and is announced only
 * for the turn that streamed here, not for every cut turn read back at load.
 */

vi.mock("./MessageFooter", () => ({ MessageFooter: () => null }));
vi.mock("@/services/axios", () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const PARTIAL = "Sentinel-2 carries a multispectral imager with thirteen bands";

const turn = (overrides: Partial<MessageType> = {}): MessageType =>
  ({
    id: "6b0e795ea13dc64813fc9130",
    conversation_id: "conv-1",
    input: "write a long essay",
    output: PARTIAL,
    feedback: null,
    timestamp: new Date(),
    documents: [],
    request_input: { llm_type: "main" },
    ...overrides,
  }) as MessageType;

const cut = (error: Record<string, unknown>, overrides: Partial<MessageType> = {}) =>
  turn({ metadata: { error } as unknown as MessageType["metadata"], ...overrides });

const loadMessage = async () => {
  blankBuildTimeEnv();
  return (await import("./Message")).Message;
};

describe("the notice under a partial answer", () => {
  it("names the turn deadline under a partial answer", async () => {
    const Message = await loadMessage();
    render(<Message message={cut({ code: "turn_deadline", limit_s: 1800 })} isSending={false} isLastMessage />);

    const notice = screen.getByTestId("message-incomplete");
    expect(notice.textContent).toBe(
      "Stopped after 30 minutes, the time limit for one turn: the answer above is incomplete. Retry, or ask a narrower question.",
    );
    expect(screen.getByTestId("message-answer").textContent).toContain("thirteen bands");
  });

  it("names the model's limit for a timeout after text", async () => {
    const Message = await loadMessage();
    render(<Message message={cut({ code: "timeout", limit_s: 120 })} isSending={false} isLastMessage />);

    expect(screen.getByTestId("message-incomplete").textContent).toContain("no reply within 2 minutes");
  });

  it("shows nothing for a stopped turn, while streaming, or for another failure", async () => {
    const Message = await loadMessage();
    const { rerender } = render(
      <Message message={cut({ code: "turn_deadline", limit_s: 30 }, { stopped: true })} isSending={false} isLastMessage />,
    );
    expect(screen.queryByTestId("message-incomplete")).toBeNull();

    rerender(<Message message={cut({ code: "turn_deadline", limit_s: 30 })} isSending isLastMessage />);
    expect(screen.queryByTestId("message-incomplete")).toBeNull();

    rerender(<Message message={cut({ code: "upstream_error" })} isSending={false} isLastMessage />);
    expect(screen.queryByTestId("message-incomplete")).toBeNull();
  });

  it("is a plain line on a turn read back with the conversation", async () => {
    const Message = await loadMessage();
    render(<Message message={cut({ code: "turn_deadline", limit_s: 30 })} isSending={false} isLastMessage />);

    expect(screen.getByTestId("message-incomplete").getAttribute("role")).toBeNull();
  });

  it("is announced on the turn that streamed here once the stream ends", async () => {
    const Message = await loadMessage();
    const { rerender } = render(<Message message={turn({ id: "temp-1" })} isSending isLastMessage />);
    rerender(
      <Message message={cut({ code: "turn_deadline", limit_s: 30 }, { id: "temp-1" })} isSending={false} isLastMessage />,
    );

    expect(screen.getByTestId("message-incomplete").getAttribute("role")).toBe("status");
  });
});
