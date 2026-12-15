import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMemoryLocalStorage } from "@/test-utils/memoryLocalStorage";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { QueryClient } from "@tanstack/react-query";
import type { ChaMessageType, ImageAttachment } from "@/types";
import { QUERY_KEYS } from "./keys";

// A turn sent with conversation documents: the wait for their ingest job
// (useSendRequest + documentWait). Same harness as useSendRequest.test.ts:
// Node without a DOM, the mutation options used directly, the request that
// leaves read from postStream.
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  postStream: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  queryClient: null as unknown,
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, info: mocks.toastInfo } }));
vi.mock("@/services/axios", () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock("./axios", () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock("./streaming", () => ({
  postStream: mocks.postStream,
  consumeSuppressToastFlag: () => false,
  consumeWatchdogTimeoutFlag: () => false,
  peekSuppressToastFlag: () => false,
  peekWatchdogTimeoutFlag: () => false,
}));
vi.mock("./errorLogging", async (importOriginal) => ({
  isCancellation: (await importOriginal<typeof import("./errorLogging")>()).isCancellation,
  logError: vi.fn(),
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useRef: (initial: unknown) => ({ current: initial }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => (mocks.queryClient ??= new actual.QueryClient()),
    useMutation: (options: unknown) => options,
  };
});

type Options = {
  mutationFn: (props: Record<string, unknown>) => Promise<unknown>;
  onMutate: (props: Record<string, unknown>) => Promise<unknown>;
  onError: (error: unknown, variables: Record<string, unknown>) => void;
};

const doc = (id: string, filename: string): ImageAttachment => ({
  id,
  url: `/conversations/conv-1/documents/${id}/file`,
  filename,
  content_type: "application/pdf",
});

const PAPER = doc("d1", "paper.pdf");
const SCAN = doc("d2", "scan.pdf");

const variables = (sentDocuments: unknown) => ({
  query: "what does the paper say?",
  conversationId: "conv-1",
  settings: { score_threshold: 0.6, temperature: 0.3, k: 7 },
  models: { platform: [], providers: [], custom: [] },
  sentDocuments,
});

const load = async () => {
  stubRuntimeConfig({});
  installMemoryLocalStorage();
  vi.stubGlobal("window", {
    __EVE_CONFIG__: {},
    location: { href: "http://localhost/chat/conv-1" },
  });
  const hook = await import("./useSendRequest");
  const busy = await import("./serviceBusy");
  const wait = await import("./documentWait");
  const options = hook.useSendRequest("conv-1") as unknown as Options;
  return { options, busy, wait };
};

const cache = () =>
  (mocks.queryClient as QueryClient).getQueryData<ChaMessageType>([
    QUERY_KEYS.conversation,
    "conv-1",
  ]);

const lastMessage = () => {
  const messages = cache()?.messages ?? [];
  return messages[messages.length - 1];
};

const sentPayload = () =>
  mocks.postStream.mock.calls[0][0].payload as Record<string, unknown>;

beforeEach(() => {
  vi.useFakeTimers();
  mocks.queryClient = null;
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.postStream.mockReset();
  mocks.toastError.mockReset();
  mocks.toastInfo.mockReset();
  mocks.postStream.mockImplementation(
    ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
      onEvent({ type: "final", answer: "done" });
      return Promise.resolve();
    },
  );
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  (await import("./serviceBusy")).clearBusyNotice();
});

describe("a turn sent with conversation documents", () => {
  it("does not wait when the upload parsed them already (201, no job id)", async () => {
    const { options } = await load();
    const sent = { documents: [PAPER], jobs: [], skipped: [] };
    await options.onMutate(variables(sent));
    expect(lastMessage()?.reading_documents).toBeUndefined();

    await options.mutationFn(variables(sent));

    expect(mocks.get).not.toHaveBeenCalled(); // no /document-ingest-jobs/undefined
    expect(sentPayload().document_ids).toEqual(["d1"]);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("answers without the documents of a failed job and says why", async () => {
    const { options } = await load();
    mocks.get.mockResolvedValue({
      data: { job_id: "j1", status: "failed", error_code: "document_parser_unavailable" },
    });
    const sent = { documents: [PAPER], jobs: [{ jobId: "j1", documentIds: ["d1"] }] };
    await options.onMutate(variables(sent));
    await options.mutationFn(variables(sent));

    expect(mocks.toastError).toHaveBeenCalledWith(
      "paper.pdf: Reading documents is not available right now. Try again later. Answering without it.",
    );
    expect(sentPayload().document_ids).toBeUndefined();
    const last = lastMessage();
    expect(last?.attachments ?? []).toEqual([]);
    expect(last?.reading_documents).toBeUndefined();
  });

  it("drops only the file a done job lost, from its per-document states", async () => {
    const { options } = await load();
    mocks.get.mockResolvedValue({
      data: {
        job_id: "j1",
        status: "done",
        error_code: null,
        chunk_counts: { d1: 3 },
        documents: [
          { document_id: "d1", status: "ready", error_code: null },
          { document_id: "d2", status: "failed", error_code: "document_unreadable" },
        ],
      },
    });
    const sent = { documents: [PAPER, SCAN], jobs: [{ jobId: "j1", documentIds: ["d1", "d2"] }] };
    await options.onMutate(variables(sent));
    await options.mutationFn(variables(sent));

    expect(mocks.toastError).toHaveBeenCalledWith(
      "scan.pdf: No text could be read from this file. Answering without it.",
    );
    expect(sentPayload().document_ids).toEqual(["d1"]);
    expect(lastMessage()?.attachments?.map((a) => a.id ?? a.document_id)).toEqual(["d1"]);
  });

  it("reads a dropped file from the chunk counts when the job has no per-document states", async () => {
    const { options } = await load();
    mocks.get.mockResolvedValue({
      data: { job_id: "j1", status: "done", error_code: null, chunk_counts: { d1: 3 } },
    });
    const sent = { documents: [PAPER, SCAN], jobs: [{ jobId: "j1", documentIds: ["d1", "d2"] }] };
    await options.onMutate(variables(sent));
    await options.mutationFn(variables(sent));

    expect(sentPayload().document_ids).toEqual(["d1"]);
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
  });

  it("gives the question back to the composer when Stop is pressed during the wait", async () => {
    const { options, busy, wait } = await load();
    mocks.get.mockResolvedValue({ data: { job_id: "j1", status: "parsing", error_code: null } });
    const sent = { documents: [PAPER], jobs: [{ jobId: "j1", documentIds: ["d1"] }] };
    const vars = variables(sent);
    await options.onMutate(vars);

    const outcome = options.mutationFn(vars).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3000);
    wait.cancelDocumentWait("conv-1");
    await vi.advanceTimersByTimeAsync(3000);
    const error = await outcome;
    expect(error).toBeInstanceOf(wait.DocumentWaitCanceled);
    // The polling stopped with the wait, not only the turn.
    const polls = mocks.get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mocks.get).toHaveBeenCalledTimes(polls);
    options.onError(error, vars);

    expect(mocks.postStream).not.toHaveBeenCalled(); // nothing reached the model
    expect(cache()?.messages ?? []).toEqual([]); // the turn is dropped
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: "what does the paper say?" });
    expect(busy.getBusyNotice("conv-1")).toBeNull(); // no busy copy on the composer
    expect(mocks.toastInfo).toHaveBeenCalledTimes(1);
  });

  it("sends no document ids when no documents were sent", async () => {
    const { options } = await load();
    await options.mutationFn(variables(undefined));
    expect(mocks.get).not.toHaveBeenCalled();
    expect(sentPayload()).not.toHaveProperty("document_ids");
  });

  it("waits for the job of each file and answers with the ones that are ready", async () => {
    const { options } = await load();
    mocks.get.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith("/j1")
          ? { job_id: "j1", status: "done", error_code: null, chunk_counts: { d1: 3 } }
          : { job_id: "j2", status: "failed", error_code: "document_unreadable" },
      }),
    );
    const sent = {
      documents: [PAPER, SCAN],
      jobs: [
        { jobId: "j1", documentIds: ["d1"] },
        { jobId: "j2", documentIds: ["d2"] },
      ],
    };
    await options.onMutate(variables(sent));
    expect(lastMessage()?.reading_documents).toBe(
      "Reading 2 documents. Your question is answered once they are ready…",
    );
    await options.mutationFn(variables(sent));

    expect(mocks.get.mock.calls.map(([url]) => url)).toEqual([
      "/document-ingest-jobs/j1",
      "/document-ingest-jobs/j2",
    ]);
    expect(sentPayload().document_ids).toEqual(["d1"]);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "scan.pdf: No text could be read from this file. Answering without it.",
    );
  });

  it("says without them when several files failed", async () => {
    const { options } = await load();
    mocks.get.mockResolvedValue({
      data: { job_id: "j1", status: "failed", error_code: "document_parser_unavailable" },
    });
    const sent = { documents: [PAPER, SCAN], jobs: [{ jobId: "j1", documentIds: ["d1", "d2"] }] };
    await options.onMutate(variables(sent));
    await options.mutationFn(variables(sent));
    expect(mocks.toastError).toHaveBeenCalledWith(
      "2 documents: Reading documents is not available right now. Try again later. Answering without them.",
    );
  });

  it("gives up as failed past MAX_WAIT_MS, then answers without the file", async () => {
    const { options, wait } = await load();
    mocks.get.mockResolvedValue({ data: { job_id: "j1", status: "parsing", error_code: null } });
    const sent = { documents: [PAPER], jobs: [{ jobId: "j1", documentIds: ["d1"] }] };
    await options.onMutate(variables(sent));

    const done = options.mutationFn(variables(sent));
    await vi.advanceTimersByTimeAsync(wait.MAX_WAIT_MS + wait.POLL_MS * 2);
    await done;

    expect(sentPayload().document_ids).toBeUndefined();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "paper.pdf: The document could not be processed. Answering without it.",
    );
  });
});

// The documents staged with a turn are uploaded by the turn itself, one
// request per file, as rows of its steps block, before the parse rows.
describe("a turn that uploads its staged documents", () => {
  const paper = () => new File(["%PDF-1.4"], "paper.pdf", { type: "application/pdf" });
  const steps = () =>
    (lastMessage()?.tool_activity ?? []).map((step) => `${step.label} [${step.state}${step.status ? `:${step.status}` : ""}]`);

  it("waits for all draft files after Send, then attaches once and answers once", async () => {
    const { options, wait } = await load();
    const { rememberDraft } = await import("./documentDrafts");
    const file = paper();
    const scan = new File(["pdf"], "scan.pdf");
    rememberDraft(file, "first");
    rememberDraft(scan, "second");
    mocks.get.mockResolvedValueOnce({ data: { stage: "ready", total: 5, parse_seconds: 0.811 } })
      .mockResolvedValueOnce({ data: { stage: "extract", done: 2, total: 6 } })
      .mockResolvedValueOnce({ data: { stage: "ready" } });
    mocks.post.mockResolvedValueOnce({ data: { documents: [{ document_id: "d1" }] } })
      .mockResolvedValueOnce({ data: { documents: [{ document_id: "d2" }] } });
    const vars = { ...variables(undefined), documentFiles: [file, scan] };
    await options.onMutate(vars);
    const pending = options.mutationFn(vars);
    await vi.advanceTimersByTimeAsync(10);
    expect(wait.isDocumentWaitActive("conv-1")).toBe(true);
    expect(lastMessage()?.reading_documents).toContain("2 of 6 pages");
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.postStream).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(mocks.post.mock.calls.map(([url]) => url)).toEqual([
      "/local-parser/drafts/first/attach/conv-1",
      "/local-parser/drafts/second/attach/conv-1",
    ]);
    expect(mocks.postStream).toHaveBeenCalledTimes(1);
    expect(lastMessage()?.tool_activity?.find((step) => step.id === "document-read-d1")).toMatchObject({
      label: "Parsing completed · paper.pdf · 5 pages", documentParseS: 0.811, durationMs: 811,
    });
    expect(sentPayload().document_ids).toEqual(["d1", "d2"]);
  });

  it("Stop during draft processing restores the question and retains its upload", async () => {
    const { options, busy, wait } = await load();
    const { rememberDraft, preparedToken } = await import("./documentDrafts");
    const file = paper();
    rememberDraft(file, "existing");
    mocks.get.mockResolvedValue({ data: { stage: "layout", done: 3, total: 6 } });
    const vars = { ...variables(undefined), documentFiles: [file] };
    await options.onMutate(vars);
    const result = options.mutationFn(vars).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10);
    wait.cancelDocumentWait("conv-1");
    const error = await result;
    expect(error).toBeInstanceOf(wait.DocumentWaitCanceled);
    options.onError(error, vars);
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: vars.query, documents: [file] });
    expect(preparedToken(file)).toBe("existing");
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.postStream).not.toHaveBeenCalled();
  });

  it("restores all drafts on a parser failure without attaching a partial batch", async () => {
    const { options, busy } = await load();
    const { rememberDraft } = await import("./documentDrafts");
    const file = paper();
    const scan = new File(["broken"], "scan.pdf");
    rememberDraft(file, "first");
    rememberDraft(scan, "second");
    mocks.get.mockResolvedValueOnce({ data: { stage: "ready" } })
      .mockResolvedValueOnce({ data: { stage: "failed", message: "Unreadable PDF" } });
    const vars = { ...variables(undefined), documentFiles: [file, scan] };
    await options.onMutate(vars);
    const error = await options.mutationFn(vars).catch((e: unknown) => e);
    options.onError(error, vars);
    expect(mocks.toastError).toHaveBeenCalledWith("scan.pdf: Unreadable PDF", undefined);
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: vars.query, documents: [file, scan] });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.postStream).not.toHaveBeenCalled();
  });

  it("does not generate if the final document save fails", async () => {
    const { options, busy } = await load();
    const { rememberDraft } = await import("./documentDrafts");
    const file = paper();
    rememberDraft(file, "prepared");
    mocks.get.mockResolvedValueOnce({ data: { stage: "ready" } })
      .mockResolvedValueOnce({ data: { job_id: "j1", status: "failed", error_code: "document_ingest_failed" } });
    mocks.post.mockResolvedValue({ data: { job_id: "j1", documents: [{ document_id: "d1" }] } });
    const vars = { ...variables(undefined), documentFiles: [file] };
    await options.onMutate(vars);
    const error = await options.mutationFn(vars).catch((e: unknown) => e);
    options.onError(error, vars);
    expect(busy.takeBusyDraft("conv-1")?.text).toBe(vars.query);
    expect(mocks.postStream).not.toHaveBeenCalled();
  });

  it("shows the upload's progress, then the parse, as steps, and sends the document", async () => {
    const { options } = await load();
    const file = paper();
    let during: string[] = [];
    mocks.post.mockImplementation(
      (_url: string, _form: FormData, config: { onUploadProgress: (e: unknown) => void }) => {
        config.onUploadProgress({ loaded: 42, total: 100 });
        during = steps();
        return Promise.resolve({
          data: { job_id: "j1", documents: [{ document_id: "d1", name: "paper.pdf" }] },
        });
      },
    );
    mocks.get.mockResolvedValue({
      data: { job_id: "j1", status: "done", error_code: null, chunk_counts: { d1: 3 } },
    });
    const vars = { ...variables(undefined), documentFiles: [file] };
    await options.onMutate(vars);
    await options.mutationFn(vars);

    expect(during).toEqual(["Uploading paper.pdf · 42% [running]"]);
    expect(steps()).toEqual(["Uploaded paper.pdf [done:ok]", "Parsing completed · paper.pdf [done:ok]"]);
    expect(lastMessage()?.attachments?.map((a) => a.id)).toEqual(["d1"]);
    expect(sentPayload().document_ids).toEqual(["d1"]);
  });

  it("Stop during the upload aborts it, sends nothing and stages the file again", async () => {
    const { options, busy, wait } = await load();
    const file = paper();
    mocks.post.mockImplementation(
      (_url: string, _form: FormData, config: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          config.signal.addEventListener("abort", () => reject(new Error("canceled"))),
        ),
    );
    const vars = { ...variables(undefined), documentFiles: [file] };
    await options.onMutate(vars);

    const outcome = options.mutationFn(vars).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10);
    expect(wait.isDocumentWaitActive("conv-1")).toBe(true);
    wait.cancelDocumentWait("conv-1");
    const error = await outcome;
    expect(error).toBeInstanceOf(wait.DocumentWaitCanceled);
    options.onError(error, vars);

    expect(mocks.postStream).not.toHaveBeenCalled();
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: "what does the paper say?", documents: [file] });
    expect(mocks.toastInfo).toHaveBeenCalledWith(
      "Question not sent. The documents not uploaded yet are back in the box.",
    );
  });

  it("past the storage cap says why, sends nothing and gives the file back", async () => {
    const { options, busy } = await load();
    const file = paper();
    mocks.post.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { detail: { code: "storage_quota_exceeded", message: "Your storage is full." } } },
    });
    const vars = { ...variables(undefined), documentFiles: [file] };
    await options.onMutate(vars);
    const error = await options.mutationFn(vars).catch((e: unknown) => e);
    options.onError(error, vars);

    expect(mocks.toastError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ id: "storage-quota-exceeded" }),
    );
    expect(mocks.postStream).not.toHaveBeenCalled();
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ documents: [file] });
    expect(mocks.toastInfo).not.toHaveBeenCalled(); // the error toast said it
  });
});
