// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./axios", () => ({ default: {} }));

import { preparedToken, rememberDraft } from "./documentDrafts";
import { savePendingTurn, takePendingTurn, useResumePendingTurn } from "./pendingTurn";

const paper = (token?: string) => {
  const file = new File(["%PDF"], "paper.pdf", { type: "application/pdf" });
  if (token) rememberDraft(file, token);
  return file;
};
const turn = (file: File) => ({ query: "the last table?", settings: { k: 7 }, documentFiles: [file] });

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe("a question waiting for its documents", () => {
  it("is sent once after a reload, with the same drafts", () => {
    savePendingTurn("c1", turn(paper("t1")));
    const send = vi.fn();
    const { rerender } = renderHook(({ ready }) => useResumePendingTurn("c1", ready, send), {
      initialProps: { ready: false },
    });
    expect(send).not.toHaveBeenCalled(); // the conversation is still loading
    rerender({ ready: true });
    rerender({ ready: false });
    rerender({ ready: true });

    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0][0];
    expect(sent).toMatchObject({ query: "the last table?", settings: { k: 7 } });
    expect([sent.documentFiles[0].name, sent.documentFiles[0].size]).toEqual(["paper.pdf", 4]);
    expect(preparedToken(sent.documentFiles[0])).toBe("t1");
  });

  it("stays with its own conversation", () => {
    savePendingTurn("c1", turn(paper("t1")));
    expect(takePendingTurn("c2")).toBeUndefined();
    expect(takePendingTurn("c1")).toBeDefined();
  });

  it("is not kept when a file was never uploaded as a draft", () => {
    savePendingTurn("c1", turn(paper()));
    expect(takePendingTurn("c1")).toBeUndefined();
  });

  // The resend after a reload runs its clock and its document wait from the first Send.
  it("keeps the time of the first Send", () => {
    const sentAt = Date.now() - 170_000;
    savePendingTurn("c1", { ...turn(paper("t1")), sentAt });
    expect(takePendingTurn("c1")?.sentAt).toBe(sentAt);
  });

  it.each([
    ["in the future", Date.now() + 60_000],
    ["older than the parse wait", Date.now() - 66 * 60 * 1000],
    ["not a number", "yesterday"],
  ])("drops a Send time %s, so the resend counts from now", (_, sentAt) => {
    savePendingTurn("c1", { ...turn(paper("t1")), sentAt: sentAt as number });
    expect(takePendingTurn("c1")?.sentAt).toBeUndefined();
  });
});
