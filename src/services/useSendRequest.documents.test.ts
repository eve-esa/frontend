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
  stubRuntimeConfig({ FEATURE_AGENTIC_CHAT: "false" });
  installMemoryLocalStorage();
  vi.stubGlobal("window", {
    __EVE_CONFIG__: { FEATURE_AGENTIC_CHAT: "false" },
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
    const sent = { documents: [PAPER], jobId: null, skipped: [] };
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
    const sent = { documents: [PAPER], jobId: "j1" };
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
    const sent = { documents: [PAPER, SCAN], jobId: "j1" };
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
    const sent = { documents: [PAPER, SCAN], jobId: "j1" };
    await options.onMutate(variables(sent));
    await options.mutationFn(variables(sent));

    expect(sentPayload().document_ids).toEqual(["d1"]);
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
  });

  it("gives the question back to the composer when Stop is pressed during the wait", async () => {
    const { options, busy, wait } = await load();
    mocks.get.mockResolvedValue({ data: { job_id: "j1", status: "parsing", error_code: null } });
    const sent = { documents: [PAPER], jobId: "j1" };
    const vars = variables(sent);
    await options.onMutate(vars);

    const outcome = options.mutationFn(vars).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3000);
    wait.cancelDocumentWait("conv-1");
    await vi.advanceTimersByTimeAsync(3000);
    const error = await outcome;
    expect(error).toBeInstanceOf(wait.DocumentWaitCanceled);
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
});
