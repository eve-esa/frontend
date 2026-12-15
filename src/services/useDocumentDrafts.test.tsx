// @vitest-environment jsdom
/** Parsing starts when a file is staged: one upload, then the draft's stages until ready. */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankBuildTimeEnv } from "@/test-utils/runtimeConfigStub";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("./axios", () => ({ default: mocks }));

const load = async (drafts: string) => {
  blankBuildTimeEnv();
  (window as unknown as { __EVE_CONFIG__: unknown }).__EVE_CONFIG__ = {
    FEATURE_ATTACHMENTS: "true",
    FEATURE_CONVERSATION_DOCUMENTS: "true",
    FEATURE_DOCUMENT_DRAFTS: drafts,
  };
  return (await import("./useDocumentDrafts")).useDocumentDrafts;
};

const paper = () => new File(["%PDF"], "paper.pdf", { type: "application/pdf" });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.delete.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  delete (window as unknown as { __EVE_CONFIG__?: unknown }).__EVE_CONFIG__;
});

describe("useDocumentDrafts", () => {
  it("parses a staged file before Send and follows its pages", async () => {
    const useDocumentDrafts = await load("true");
    mocks.post.mockResolvedValue({ data: { token: "t1" } });
    mocks.get
      .mockResolvedValueOnce({ data: { stage: "extract", done: 12, total: 75 } })
      .mockResolvedValue({ data: { stage: "ready", total: 75, parse_seconds: 32 } });
    const file = paper();
    const files = [file];
    const { result } = renderHook(() => useDocumentDrafts(files));
    await wait(10);

    expect(mocks.post.mock.calls[0][0]).toBe("/document-drafts");
    expect(mocks.get).toHaveBeenCalledWith("/document-drafts/t1", expect.anything());
    expect(result.current.statuses.get(file)).toEqual({ stage: "extract", done: 12, total: 75 });
    expect(result.current.blocked).toBe(false);

    await wait(1000);
    expect(result.current.statuses.get(file)).toMatchObject({ stage: "ready", parse_seconds: 32 });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it("removes the draft of a file taken out of the composer", async () => {
    const useDocumentDrafts = await load("true");
    mocks.post.mockResolvedValue({ data: { token: "t1" } });
    mocks.get.mockResolvedValue({ data: { stage: "queued" } });
    const { rerender } = renderHook(({ files }) => useDocumentDrafts(files), {
      initialProps: { files: [paper()] },
    });
    await wait(10);
    rerender({ files: [] });
    await wait(10);
    expect(mocks.delete).toHaveBeenCalledWith("/document-drafts/t1");
  });

  it("shows the backend's reason when a file is refused, and blocks Send", async () => {
    const useDocumentDrafts = await load("true");
    const { AxiosError } = await import("axios");
    const refused = new AxiosError("refused");
    refused.response = { status: 403, data: { detail: { code: "storage_quota_exceeded", message: "Storage is full." } } } as never;
    mocks.post.mockRejectedValue(refused);
    const file = paper();
    const files = [file];
    const { result } = renderHook(() => useDocumentDrafts(files));
    await wait(10);
    expect(result.current.statuses.get(file)).toEqual({ stage: "failed", message: "Storage is full." });
    expect(result.current.blocked).toBe(true);
  });

  it("uploads nothing before Send with the flag off", async () => {
    const useDocumentDrafts = await load("false");
    const files = [paper()];
    const { result } = renderHook(() => useDocumentDrafts(files));
    await wait(10);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(result.current.blocked).toBe(false);
  });
});
