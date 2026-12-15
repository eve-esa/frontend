import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";

// The wait polls GET /document-ingest-jobs/{id} through the shared axios
// instance: replaced here, with fake timers so the polling delays are exact.
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./axios", () => ({ default: { get: mocks.get } }));

import {
  DocumentWaitCanceled,
  MAX_BACKOFF_MS,
  POLL_MS,
  cancelDocumentWait,
  isDocumentWaitActive,
  waitForIngestJob,
} from "./documentWait";
import { documentOutcomes } from "./useConversationDocuments";

const job = (status: string, extra: Record<string, unknown> = {}) => ({
  data: { job_id: "j1", status, error_code: null, ...extra },
});

const httpError = (status: number) =>
  new AxiosError("failed", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

beforeEach(() => {
  vi.useFakeTimers();
  mocks.get.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("waitForIngestJob", () => {
  it("checks prepared uploads early before resuming the normal interval", async () => {
    mocks.get.mockResolvedValueOnce(job("queued")).mockResolvedValueOnce(job("running"))
      .mockResolvedValueOnce(job("parsing")).mockResolvedValueOnce(job("done"));
    const run = waitForIngestJob("c1", "j1");
    await vi.advanceTimersByTimeAsync(600);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000 + POLL_MS - 1);
    expect(mocks.get).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    await expect(run).resolves.toMatchObject({ status: "done" });
  });

  it("polls until the job is done", async () => {
    mocks.get.mockResolvedValueOnce(job("parsing")).mockResolvedValueOnce(job("done"));
    const run = waitForIngestJob("c1", "j1");
    await vi.advanceTimersByTimeAsync(POLL_MS);
    await expect(run).resolves.toMatchObject({ status: "done" });
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(mocks.get).toHaveBeenCalledWith("/document-ingest-jobs/j1");
    expect(isDocumentWaitActive("c1")).toBe(false);
  });

  it("stops at once on a 4xx: the job is gone, the documents count as failed", async () => {
    mocks.get.mockRejectedValue(httpError(404));
    await expect(waitForIngestJob("c1", "j1")).resolves.toMatchObject({
      status: "failed",
      error_code: "document_ingest_failed",
    });
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("backs off on 5xx and network errors, then resets after a good poll", async () => {
    mocks.get
      .mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockResolvedValueOnce(job("done"));
    const run = waitForIngestJob("c1", "j1");
    await vi.advanceTimersByTimeAsync(POLL_MS * 2 - 1);
    expect(mocks.get).toHaveBeenCalledTimes(1); // first retry waits 2 x POLL_MS
    await vi.advanceTimersByTimeAsync(1 + POLL_MS * 4);
    await expect(run).resolves.toMatchObject({ status: "done" });
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });

  it("caps the backoff", async () => {
    mocks.get.mockRejectedValue(httpError(502));
    const run = waitForIngestJob("c1", "j1").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10 * MAX_BACKOFF_MS);
    // 6 + 12 + 24 + 30 + 30 ... s: far fewer than one call every 3 s.
    expect(mocks.get.mock.calls.length).toBeLessThan(15);
    cancelDocumentWait("c1");
    await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS);
    expect(await run).toBeInstanceOf(DocumentWaitCanceled);
  });

  it("throws DocumentWaitCanceled when Stop cancels it", async () => {
    mocks.get.mockResolvedValue(job("parsing"));
    const run = waitForIngestJob("c1", "j1").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(isDocumentWaitActive("c1")).toBe(true);
    cancelDocumentWait("c1");
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(await run).toBeInstanceOf(DocumentWaitCanceled);
    expect(isDocumentWaitActive("c1")).toBe(false);
  });
});

describe("documentOutcomes", () => {
  const ids = ["d1", "d2"];

  it("fails every document of a failed job with its code", () => {
    expect(
      documentOutcomes({ status: "failed", error_code: "document_parser_unavailable" }, ids),
    ).toEqual({
      ready: [],
      failed: [
        { id: "d1", code: "document_parser_unavailable" },
        { id: "d2", code: "document_parser_unavailable" },
      ],
    });
  });

  it("reads a partial done job from its per-document states", () => {
    const out = documentOutcomes(
      {
        status: "done",
        error_code: null,
        documents: [
          { document_id: "d1", status: "ready", error_code: null },
          { document_id: "d2", status: "failed", error_code: "document_unreadable" },
        ],
      },
      ids,
    );
    expect(out).toEqual({ ready: ["d1"], failed: [{ id: "d2", code: "document_unreadable" }] });
  });

  it("falls back to chunk counts: a document without chunks was dropped", () => {
    const out = documentOutcomes(
      { status: "done", error_code: null, chunk_counts: { d1: 4 } },
      ids,
    );
    expect(out).toEqual({ ready: ["d1"], failed: [{ id: "d2", code: "document_ingest_failed" }] });
  });

  it("keeps everything for a done job that reports neither", () => {
    expect(documentOutcomes({ status: "done", error_code: null }, ids)).toEqual({
      ready: ids,
      failed: [],
    });
  });
});
