import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CanceledError } from "axios";
import { installMemoryLocalStorage } from "@/test-utils/memoryLocalStorage";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { QueryClient } from "@tanstack/react-query";
import type { ModelListResponse } from "@/types";
import { QUERY_KEYS } from "./keys";
import {
  LOCAL_STORAGE_MCP_SERVERS,
  LOCAL_STORAGE_MODEL_SELECTION,
  LOCAL_STORAGE_SKILLS,
} from "@/utilities/localStorage";

// Flags are read at module scope, so these
// tests load useSendRequest after stubbing the runtime config and assert on the
// request that actually leaves: api.post for the blocking path, postStream for
// the streaming one. vitest runs in Node without a DOM, so the hook's React and
// TanStack calls are replaced and the mutation options are used directly.
const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  // One client per test, so a test can read what the mutation left in the
  // conversation cache.
  queryClient: null as unknown,
  // What consumeSuppressToastFlag reports: true when the abort was a user Stop.
  userStop: false,
  postStream: vi.fn(),
  toastError: vi.fn(),
  logError: vi.fn(),
  watchdogTimedOut: false,
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

vi.mock("@/services/axios", () => ({
  default: { post: mocks.post, get: mocks.get },
}));
vi.mock("./streaming", () => ({
  postStream: mocks.postStream,
  consumeSuppressToastFlag: () => mocks.userStop,
  consumeWatchdogTimeoutFlag: () => false,
  peekSuppressToastFlag: () => mocks.userStop,
  peekWatchdogTimeoutFlag: () => mocks.watchdogTimedOut,
}));
vi.mock("./errorLogging", async (importOriginal) => ({
  isCancellation: (await importOriginal<typeof import("./errorLogging")>())
    .isCancellation,
  logError: mocks.logError,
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

const MODELS: ModelListResponse = {
  platform: [
    { id: "eve-instruct", llm_type: "main", display_name: "EVE-Instruct" },
  ],
  providers: [],
  custom: [],
};

const SETTINGS = { score_threshold: 0.42, temperature: 0.3, k: 7 };

// agenticChat: the retired FEATURE_AGENTIC_CHAT as an environment may still
// serve it. No longer a config key, so it goes in untyped: every send must
// ignore it and take the agentic route.
const load = (
  agenticChat: "true" | "false",
  extra: Record<string, string> = {},
) => {
  const retired: Record<string, string> = { FEATURE_AGENTIC_CHAT: agenticChat };
  stubRuntimeConfig({
    ...retired,
    FEATURE_TOOLKITS: "true",
    ...extra,
  });
  installMemoryLocalStorage();
  localStorage.setItem(
    LOCAL_STORAGE_MCP_SERVERS,
    JSON.stringify(["eve_retrieval", "weather"]),
  );
  localStorage.setItem(
    LOCAL_STORAGE_MODEL_SELECTION,
    JSON.stringify({ type: "platform", id: "eve-instruct" }),
  );
  return import("./useSendRequest");
};

type MutationOptions = {
  mutationFn: (props: Record<string, unknown>) => Promise<unknown>;
};

const streamOnce = async (
  agenticChat: "true" | "false",
  prepare?: () => void,
) => {
  const { useSendRequest } = await load(agenticChat);
  prepare?.();
  mocks.postStream.mockImplementation(
    ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
      onEvent({ type: "final", answer: "done" });
      return Promise.resolve();
    },
  );
  const options = useSendRequest("conv-1") as unknown as MutationOptions;
  await options.mutationFn({
    query: "hello",
    conversationId: "conv-1",
    settings: SETTINGS,
    models: MODELS,
  });
  return mocks.postStream.mock.calls[0][0] as {
    url: string;
    payload: Record<string, unknown>;
  };
};

beforeEach(() => {
  mocks.queryClient = null;
  mocks.userStop = false;
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.postStream.mockReset();
  mocks.toastError.mockReset();
  mocks.logError.mockReset();
  mocks.watchdogTimedOut = false;
  mocks.post.mockResolvedValue({
    data: {
      id: "m1",
      query: "hello",
      answer: "done",
      documents: [],
      use_rag: true,
      conversation_id: "conv-1",
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const selectRollDice = () =>
  localStorage.setItem(LOCAL_STORAGE_SKILLS, JSON.stringify(["roll-dice"]));

// The classic routes are gone (backend #307): an environment that still serves
// the old FEATURE_AGENTIC_CHAT=false sends every turn to the agentic routes.
describe("a send with the old FEATURE_AGENTIC_CHAT=false", () => {
  it("posts to generate-agentic, not messages, with the MCP servers and skills", async () => {
    const { sendRequest } = await load("false");
    selectRollDice();

    await sendRequest({
      query: "hello",
      conversationId: "conv-1",
      settings: SETTINGS,
      models: MODELS,
    });

    expect(mocks.post).toHaveBeenCalledTimes(1);
    const [url, payload] = mocks.post.mock.calls[0];
    expect(url).toBe("/conversations/conv-1/generate-agentic");
    expect(payload).toMatchObject({
      query: "hello",
      public_mcp_servers: ["eve_retrieval", "weather"],
      skills: ["roll-dice"],
    });
  });

  it("streams from stream-generate-agentic, not stream_messages", async () => {
    const { url, payload } = await streamOnce("false", selectRollDice);

    expect(url).toBe("/conversations/conv-1/stream-generate-agentic");
    expect(payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval", "weather"],
      skills: ["roll-dice"],
    });
  });
});

describe("a model_fallback frame", () => {
  // The chain skipped the requested model, so the health check has it down:
  // the picker should grey it out now, not at the next minute's poll. Agent
  // steps are off here; the refetch does not depend on that flag.
  const streamWith = async (frames: unknown[]) => {
    const { useSendRequest } = await load("true");
    mocks.postStream.mockImplementation(
      ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
        frames.forEach(onEvent);
        onEvent({ type: "final", answer: "done" });
        return Promise.resolve();
      },
    );
    const options = useSendRequest("conv-1") as unknown as MutationOptions;
    const client = mocks.queryClient as QueryClient;
    client.setQueryData([QUERY_KEYS.models], MODELS);
    await options.mutationFn({
      query: "hello",
      conversationId: "conv-1",
      settings: SETTINGS,
      models: MODELS,
    });
    return client.getQueryState([QUERY_KEYS.models])?.isInvalidated;
  };

  it("invalidates the model list", async () => {
    expect(
      await streamWith([
        { type: "model_fallback", from: "eve_jsc", to: "main", reason: "circuit_open" },
      ]),
    ).toBe(true);
  });

  it("a turn without one leaves the list alone", async () => {
    expect(await streamWith([])).toBe(false);
  });
});

describe("sendRequest", () => {
  it("posts to generate-agentic with the selected MCP servers and no skills", async () => {
    const { sendRequest } = await load("true");

    await sendRequest({
      query: "hello",
      conversationId: "conv-1",
      settings: SETTINGS,
      models: MODELS,
    });

    const [url, payload] = mocks.post.mock.calls[0];
    expect(url).toBe("/conversations/conv-1/generate-agentic");
    expect(payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval", "weather"],
    });
    expect(payload).not.toHaveProperty("skills");
  });

  it("posts roll-dice and still sends the selected MCP servers", async () => {
    const { sendRequest } = await load("true");
    selectRollDice();

    await sendRequest({
      query: "hello",
      conversationId: "conv-1",
      settings: SETTINGS,
      models: MODELS,
    });

    const [, payload] = mocks.post.mock.calls[0];
    expect(payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval", "weather"],
      skills: ["roll-dice"],
    });
  });

  it("streams from stream-generate-agentic with the selected MCP servers and no skills", async () => {
    const { url, payload } = await streamOnce("true");

    expect(url).toBe("/conversations/conv-1/stream-generate-agentic");
    expect(payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval", "weather"],
    });
    expect(payload).not.toHaveProperty("skills");
  });

  it("streams roll-dice and still sends the selected MCP servers", async () => {
    const { url, payload } = await streamOnce("true", selectRollDice);

    expect(url).toBe("/conversations/conv-1/stream-generate-agentic");
    expect(payload).toMatchObject({
      public_mcp_servers: ["eve_retrieval", "weather"],
      skills: ["roll-dice"],
    });
  });
});

// The generation routes refuse with 429 overloaded past the per-worker
// in-flight cap. The streaming request reads the body as text, so the refusal
// carries the raw JSON string.
const overloaded = (retryAfter?: string) =>
  Object.assign(new Error("Request failed with status code 429"), {
    response: {
      status: 429,
      data: JSON.stringify({
        detail: {
          code: "overloaded",
          message: "The service is busy, retry in a few seconds",
        },
      }),
      headers: retryAfter ? { "retry-after": retryAfter } : {},
    },
  });

type BusyMutationOptions = MutationOptions & {
  onError: (error: unknown, variables: Record<string, unknown>) => void;
};

const VARIABLES = {
  query: "hello",
  conversationId: "conv-1",
  settings: SETTINGS,
  models: MODELS,
};

// Loads the hook with streaming on, then gives the stubbed window the location
// the error logging path reads.
const loadBusy = async (conversationId = "conv-1") => {
  const hook = await load("false");
  const busy = await import("./serviceBusy");
  vi.stubGlobal("window", {
    __EVE_CONFIG__: {},
    location: { href: `http://localhost/chat/${conversationId}` },
  });
  const options = hook.useSendRequest(
    conversationId,
  ) as unknown as BusyMutationOptions;
  return { options, busy, hook };
};

const rateLimited = (retryAfter?: string) =>
  Object.assign(new Error("Request failed with status code 429"), {
    response: {
      status: 429,
      data: JSON.stringify({
        detail: {
          code: "rate_limited",
          message: "Too many requests, retry in a few seconds",
        },
      }),
      headers: retryAfter ? { "retry-after": retryAfter } : {},
    },
  });

describe("send refused by the rate limiter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(async () => {
    vi.useRealTimers();
    (await import("./serviceBusy")).clearBusyNotice();
  });

  it("stops after a second refusal with the rate limit reason and the draft", async () => {
    const { options, busy } = await loadBusy();
    mocks.postStream
      .mockRejectedValueOnce(rateLimited("1"))
      .mockRejectedValueOnce(rateLimited("1"));

    const outcome = options
      .mutationFn(VARIABLES)
      .catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    expect(busy.getBusyNotice("conv-1")).toMatchObject({
      phase: "waiting",
      reason: "rate_limited",
    });
    await vi.advanceTimersByTimeAsync(1000);
    const error = await outcome;

    expect(mocks.postStream).toHaveBeenCalledTimes(2);
    options.onError(error, VARIABLES);
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(busy.getBusyNotice("conv-1")).toEqual({
      conversationId: "conv-1",
      phase: "stopped",
      reason: "rate_limited",
      draft: { text: "hello", attachments: undefined },
    });
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: "hello" });
  });
});

describe("send refused by an overloaded backend", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down from Retry-After and retries once", async () => {
    const { options, busy } = await loadBusy();
    mocks.postStream
      .mockRejectedValueOnce(overloaded("3"))
      .mockImplementationOnce(
        ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
          onEvent({ type: "final", answer: "done" });
          return Promise.resolve();
        },
      );

    const run = options.mutationFn(VARIABLES);
    await vi.advanceTimersByTimeAsync(0);
    expect(busy.getBusyNotice("conv-1")).toEqual({
      conversationId: "conv-1",
      phase: "waiting",
      secondsLeft: 3,
    });
    expect(mocks.postStream).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(busy.getBusyNotice("conv-1")).toMatchObject({ secondsLeft: 2 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(busy.getBusyNotice("conv-1")).toMatchObject({ secondsLeft: 1 });
    expect(mocks.postStream).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    await expect(run).resolves.toMatchObject({ output: "done" });
    expect(mocks.postStream).toHaveBeenCalledTimes(2);
    expect(busy.getBusyNotice("conv-1")).toBeNull();
  });

  it("waits 10 s when Retry-After is missing", async () => {
    const { options, busy } = await loadBusy();
    mocks.postStream
      .mockRejectedValueOnce(overloaded())
      .mockResolvedValueOnce(undefined);

    const run = options.mutationFn(VARIABLES);
    await vi.advanceTimersByTimeAsync(0);
    expect(busy.getBusyNotice("conv-1")).toMatchObject({ secondsLeft: 10 });
    await vi.advanceTimersByTimeAsync(9000);
    expect(mocks.postStream).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await run;
    expect(mocks.postStream).toHaveBeenCalledTimes(2);
  });

  it("stops after a second refusal and hands the text back", async () => {
    const { options, busy } = await loadBusy();
    mocks.postStream
      .mockRejectedValueOnce(overloaded("1"))
      .mockRejectedValueOnce(overloaded("1"));

    const run = options.mutationFn(VARIABLES);
    const outcome = run.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    const error = await outcome;

    expect(mocks.postStream).toHaveBeenCalledTimes(2);
    expect(busy.isServiceBusyError(error)).toBe(true);

    options.onError(error, VARIABLES);
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(busy.getBusyNotice("conv-1")).toEqual({
      conversationId: "conv-1",
      phase: "stopped",
      draft: { text: "hello", attachments: undefined },
    });
    // What the composer reads back into its text area.
    expect(busy.takeBusyDraft("conv-1")).toMatchObject({ text: "hello" });
    expect(busy.getBusyNotice("conv-1")).toMatchObject({ phase: "stopped" });
  });

  it("returns the text without a notice when Stop is pressed mid countdown", async () => {
    const { options, busy } = await loadBusy();
    mocks.postStream.mockRejectedValueOnce(overloaded("5"));

    const run = options.mutationFn(VARIABLES);
    const outcome = run.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    expect(busy.isBusyWaitActive("conv-1")).toBe(true);
    busy.cancelBusyWait("conv-1");
    const error = await outcome;

    expect(mocks.postStream).toHaveBeenCalledTimes(1);
    options.onError(error, VARIABLES);
    expect(busy.getBusyNotice("conv-1")).toMatchObject({
      phase: "canceled",
      draft: { text: "hello" },
    });
  });

  it("keeps today's token-budget 429 handling: no retry, no notice, credits toast", async () => {
    const { options, busy } = await loadBusy();
    const budget = Object.assign(new Error("Request failed with status code 429"), {
      response: {
        status: 429,
        data: JSON.stringify({ detail: "Token limit exceeded for this period" }),
        headers: { "retry-after": "3600" },
      },
    });
    mocks.postStream.mockRejectedValueOnce(budget);

    await expect(options.mutationFn(VARIABLES)).rejects.toBe(budget);
    expect(mocks.postStream).toHaveBeenCalledTimes(1);
    expect(busy.getBusyNotice("conv-1")).toBeNull();

    options.onError(budget, VARIABLES);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "You've run out of free credits. Please recharge and try again.",
    );
    expect(busy.getBusyNotice("conv-1")).toBeNull();
  });

  it("hands the uploaded attachments back with the text", async () => {
    const { options, busy } = await loadBusy();
    const attachments = [
      { id: "a1", url: "/a1", filename: "map.png", content_type: "image/png" },
    ];
    mocks.postStream
      .mockRejectedValueOnce(overloaded("1"))
      .mockRejectedValueOnce(overloaded("1"));

    const variables = { ...VARIABLES, attachments };
    const outcome = options.mutationFn(variables).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    options.onError(await outcome, variables);

    expect(busy.takeBusyDraft("conv-1")).toEqual({ text: "hello", attachments });
  });

  it("keeps countdowns of two conversations apart", async () => {
    const a = await loadBusy("conv-a");
    const b = a.hook.useSendRequest("conv-b") as unknown as BusyMutationOptions;
    mocks.postStream
      .mockRejectedValueOnce(overloaded("5"))
      .mockRejectedValueOnce(overloaded("8"))
      .mockResolvedValue(undefined);

    const runA = a.options.mutationFn({ ...VARIABLES, conversationId: "conv-a" });
    const runB = b
      .mutationFn({ ...VARIABLES, conversationId: "conv-b" })
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.busy.getBusyNotice("conv-a")).toMatchObject({ secondsLeft: 5 });
    expect(a.busy.getBusyNotice("conv-b")).toMatchObject({ secondsLeft: 8 });

    // Stop in B ends B's wait only.
    a.busy.cancelBusyWait("conv-b");
    expect(a.busy.isServiceBusyError(await runB)).toBe(true);
    expect(a.busy.isBusyWaitActive("conv-a")).toBe(true);
    expect(a.busy.isBusyWaitActive("conv-b")).toBe(false);

    await vi.advanceTimersByTimeAsync(5000);
    await runA;
    expect(mocks.postStream).toHaveBeenCalledTimes(3);
  });
});

type StopMutationOptions = BusyMutationOptions & {
  onMutate: (variables: Record<string, unknown>) => Promise<unknown>;
};

// Sends on a fresh conversation, lets the stream end the way `outcome` says,
// runs onError, then reads the conversation back through the queryFn the
// refetch uses, with the server still holding the row it wrote at the start
// of generation (output "", stopped unset) plus whatever `row` adds.
const endTurnAndRefetch = async (
  conversationId: string,
  outcome: (onEvent: (evt: unknown) => void) => Promise<void>,
  row: Record<string, unknown> = {},
) => {
  const { options } = await loadBusy(conversationId);
  const stopOptions = options as StopMutationOptions;
  const variables = { ...VARIABLES, conversationId };
  mocks.postStream.mockImplementationOnce(
    ({ onEvent }: { onEvent: (evt: unknown) => void }) => outcome(onEvent),
  );

  await stopOptions.onMutate(variables);
  const error = await options.mutationFn(variables).catch((e: unknown) => e);
  options.onError(error, variables);

  mocks.get.mockResolvedValueOnce({
    data: {
      id: conversationId,
      messages: [
        { id: "m1", conversation_id: conversationId, input: "hello", output: "", ...row },
      ],
    },
  });
  const { getConversation } = await import("./useGetConversation");
  const refetched = await getConversation(conversationId);
  return refetched.messages[0];
};

const canceled = () =>
  Object.assign(new Error("canceled"), {
    name: "CanceledError",
    code: "ERR_CANCELED",
  });

const serverError = (onEvent: (evt: unknown) => void) => {
  onEvent({ type: "error", code: "upstream_error", message: "boom" });
  return Promise.resolve();
};

describe("turn that ends before the first token", () => {
  it("shows a stop pressed before any token as stopped after the refetch", async () => {
    mocks.userStop = true;

    // The refetch the settle fires right after the stop, before the backend
    // has persisted it: the row is still the mid-generation one.
    const message = await endTurnAndRefetch("conv-stop", () =>
      Promise.reject(canceled()),
    );

    expect(message.stopped).toBe(true);
    expect(message.output).toBe("");
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("leaves a server error as an error, not a stop", async () => {
    const message = await endTurnAndRefetch("conv-error", serverError, {
      metadata: { error: { code: "upstream_error" } },
    });

    expect(message.stopped).toBeUndefined();
    expect(message.metadata?.error?.code).toBe("upstream_error");
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Generation failed. Retry in a moment.",
    );
  });

  it("shows the error when the backend ended a stopped turn with a failure", async () => {
    mocks.userStop = true;

    const message = await endTurnAndRefetch(
      "conv-stop-failed",
      () => Promise.reject(canceled()),
      { metadata: { error: { code: "upstream_error" } } },
    );

    expect(message.stopped).toBeUndefined();
    expect(message.metadata?.error?.code).toBe("upstream_error");
  });

  it("does not file a dropped connection with nothing painted as a stop", async () => {
    const dropped = Object.assign(new Error("Request aborted"), {
      code: "ECONNABORTED",
    });

    const message = await endTurnAndRefetch("conv-dropped", () =>
      Promise.reject(dropped),
    );

    expect(message.stopped).toBeUndefined();
  });

  it("does not carry a stop whose turn never came back onto the next turn", async () => {
    const conversationId = "conv-mask";
    const { options } = await loadBusy(conversationId);
    const turn = options as StopMutationOptions;
    const variables = { ...VARIABLES, conversationId };
    const queryClient = mocks.queryClient as QueryClient;
    const { getConversation } = await import("./useGetConversation");

    // Turn N: Stop before the first token, and the refetch does not hold the
    // turn (the server row is missing).
    mocks.userStop = true;
    mocks.postStream.mockImplementationOnce(() => Promise.reject(canceled()));
    await turn.onMutate(variables);
    turn.onError(await turn.mutationFn(variables).catch((e: unknown) => e), variables);
    mocks.get.mockResolvedValueOnce({ data: { id: conversationId, messages: [] } });
    queryClient.setQueryData(
      [QUERY_KEYS.conversation, conversationId],
      await getConversation(conversationId),
    );

    // Turn N+1 takes that position and fails.
    mocks.userStop = false;
    mocks.postStream.mockImplementationOnce(serverError);
    await turn.onMutate(variables);
    turn.onError(await turn.mutationFn(variables).catch((e: unknown) => e), variables);
    mocks.get.mockResolvedValueOnce({
      data: {
        id: conversationId,
        messages: [{ id: "m2", conversation_id: conversationId, input: "hello", output: "" }],
      },
    });
    const [failed] = (await getConversation(conversationId)).messages;

    // Not stopped: the bubble shows the error and Chat offers Retry.
    expect(failed.id).toBe("m2");
    expect(failed.stopped).toBeUndefined();
  });
});

describe("blocking send (FEATURE_STREAMING=false)", () => {
  it("does not log a failure as a streaming error", async () => {
    stubRuntimeConfig({ FEATURE_STREAMING: "false" });
    installMemoryLocalStorage();
    const { useSendRequest } = await import("./useSendRequest");
    const failure = Object.assign(new Error("Request failed with status code 500"), {
      response: { status: 500, data: { detail: "boom" }, headers: {} },
    });
    mocks.post.mockRejectedValueOnce(failure);
    const options = useSendRequest("conv-1") as unknown as MutationOptions;

    await expect(options.mutationFn(VARIABLES)).rejects.toBe(failure);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.logError).not.toHaveBeenCalled();
  });
});

describe("stream ended by a cancellation", () => {
  it("does not log a user Stop and hands the streamed text to onError", async () => {
    const { options } = await loadBusy();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.userStop = true;
    const stop = new CanceledError();
    mocks.postStream.mockImplementationOnce(
      ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
        onEvent({ type: "token", content: "Partial" });
        return Promise.reject(stop);
      },
    );

    const error = await options.mutationFn(VARIABLES).catch((e: unknown) => e);
    expect(error).toBe(stop);
    expect((error as { streamedOutput?: string }).streamedOutput).toBe("Partial");
    options.onError(error, VARIABLES);

    expect(mocks.logError).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("still logs a watchdog abort, which raises the same CanceledError", async () => {
    const { options } = await loadBusy();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.watchdogTimedOut = true;
    mocks.postStream.mockRejectedValueOnce(new CanceledError());

    await expect(options.mutationFn(VARIABLES)).rejects.toBeInstanceOf(
      CanceledError,
    );
    expect(mocks.logError).toHaveBeenCalledTimes(1);
    expect(mocks.logError.mock.calls[0][0].error_type).toBe("StreamError");
    errorSpy.mockRestore();
  });

  it("still logs an abort that is neither a Stop nor the watchdog", async () => {
    const { options } = await loadBusy();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.postStream.mockRejectedValueOnce(new CanceledError());

    await expect(options.mutationFn(VARIABLES)).rejects.toBeInstanceOf(
      CanceledError,
    );
    expect(mocks.logError).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

type StreamMutation = MutationOptions & {
  onMutate: (variables: Record<string, unknown>) => Promise<unknown>;
  onError: (error: unknown, variables: Record<string, unknown>) => void;
};

type TempMessage = {
  output?: string;
  summarizing?: boolean;
  pre_answer_notices?: string[];
  metadata?: { error?: { code?: string; limit_s?: number } };
};

// The optimistic row onMutate inserts. Summarizing only ever lives here.
const tempMessage = () => {
  const data = (mocks.queryClient as QueryClient).getQueryData<{
    messages: TempMessage[];
  }>([QUERY_KEYS.conversation, "conv-1"]);
  const messages = data?.messages ?? [];
  return messages[messages.length - 1];
};

const play = async (events: Record<string, unknown>[]) => {
  const { useSendRequest } = await load("true");
  // logError reads window.location. The config stub replaces window and
  // leaves no location, so a rejected stream would throw a second error.
  (window as unknown as { location: { href: string } }).location = {
    href: "http://localhost/chat/conv-1",
  };
  const options = useSendRequest("conv-1") as unknown as StreamMutation;
  await options.onMutate(VARIABLES);
  mocks.postStream.mockImplementationOnce(
    ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
      for (const event of events) onEvent(event);
      return Promise.resolve();
    },
  );
  const result = await options
    .mutationFn(VARIABLES)
    .catch((error: unknown) => error);
  return { result, temp: tempMessage(), options };
};

describe("summarizing events", () => {
  it("sets the flag on started, clears it on finished, and never copies the event into the answer", async () => {
    const { useSendRequest } = await load("true");
    const options = useSendRequest("conv-1") as unknown as StreamMutation;
    await options.onMutate(VARIABLES);
    const flags: Array<boolean | undefined> = [];

    mocks.postStream.mockImplementationOnce(
      ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
        // Status notices are off in this load. The wait must still show.
        onEvent({ type: "status", content: "Thinking" });
        onEvent({
          type: "summarizing",
          phase: "started",
          first_message_id: "m1",
          last_message_id: "m4",
          content: "compressed history",
        });
        flags.push(tempMessage()?.summarizing);
        onEvent({
          type: "summarizing",
          phase: "finished",
          first_message_id: null,
          last_message_id: null,
        });
        flags.push(tempMessage()?.summarizing);
        // A later tool round can compress history again.
        onEvent({
          type: "summarizing",
          phase: "started",
          first_message_id: null,
          last_message_id: null,
        });
        flags.push(tempMessage()?.summarizing);
        return Promise.resolve();
      },
    );

    const result = await options.mutationFn(VARIABLES);

    expect(flags).toEqual([true, false, true]);
    expect(tempMessage()).toMatchObject({ output: "", summarizing: true });
    expect(tempMessage()?.pre_answer_notices).toBeUndefined();
    expect(JSON.stringify(tempMessage())).not.toContain("compressed history");
    expect(JSON.stringify(tempMessage())).not.toContain("Thinking");
    expect(result).toMatchObject({ output: "" });
    expect(result).not.toHaveProperty("summarizing");
  });

  it("clears the flag on the first token and appends only that token", async () => {
    const { temp } = await play([
      {
        type: "summarizing",
        phase: "started",
        first_message_id: "m1",
        last_message_id: "m2",
        content: "not the answer",
      },
      { type: "token", content: "Hi" },
    ]);

    expect(temp).toMatchObject({ summarizing: false, output: "Hi" });
  });

  it("clears the flag on final and keeps only the answer", async () => {
    const { temp, result } = await play([
      { type: "summarizing", phase: "started", content: "not the answer" },
      { type: "final", answer: "Done" },
    ]);

    expect(temp).toMatchObject({ summarizing: false, output: "Done" });
    expect(result).toMatchObject({ output: "Done" });
    expect(result).not.toHaveProperty("summarizing");
    expect(JSON.stringify(result)).not.toContain("not the answer");
  });

  it("clears the flag on error and does not append the error text", async () => {
    const { temp, result } = await play([
      { type: "summarizing", phase: "started" },
      { type: "error", content: "boom", code: "upstream_error" },
    ]);

    expect(temp).toMatchObject({ summarizing: false, output: "" });
    expect(result).toBeInstanceOf(Error);
    expect(JSON.stringify(temp)).not.toContain("boom");
  });

  it("clears the flag on stopped", async () => {
    const { temp } = await play([
      { type: "summarizing", phase: "started" },
      { type: "stopped" },
    ]);

    expect(temp).toMatchObject({ summarizing: false, output: "" });
  });

  it("ignores an unknown phase", async () => {
    const { useSendRequest } = await load("true");
    const options = useSendRequest("conv-1") as unknown as StreamMutation;
    await options.onMutate(VARIABLES);
    const flags: Array<boolean | undefined> = [];

    mocks.postStream.mockImplementationOnce(
      ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
        onEvent({
          type: "summarizing",
          phase: "compressing",
          content: "skip me",
          first_message_id: "m1",
        });
        flags.push(tempMessage()?.summarizing);
        onEvent({ type: "summarizing", phase: "started" });
        onEvent({ type: "summarizing", phase: "later" });
        flags.push(tempMessage()?.summarizing);
        return Promise.resolve();
      },
    );

    await options.mutationFn(VARIABLES);

    expect(flags).toEqual([undefined, true]);
    expect(tempMessage()?.output).toBe("");
    expect(JSON.stringify(tempMessage())).not.toContain("skip me");
  });
});

describe("storage quota notices", () => {
  const turn = {
    query: "hello",
    conversationId: "conv-1",
    settings: SETTINGS,
    models: MODELS,
  };

  const send = async (
    events: unknown[] | null,
    flag: "true" | "false",
    body?: Record<string, unknown>,
  ) => {
    const mod = await load("true", { FEATURE_STORAGE_QUOTA: flag });
    const { getStorageNotice, clearStorageNotice } = await import(
      "./storageNotice"
    );
    clearStorageNotice();
    if (events) {
      mocks.postStream.mockImplementation(
        ({ onEvent }: { onEvent: (evt: unknown) => void }) => {
          events.forEach((evt) => onEvent(evt));
          return Promise.resolve();
        },
      );
      const options = mod.useSendRequest("conv-1") as unknown as MutationOptions;
      const message = await options.mutationFn(turn);
      return { message, notice: getStorageNotice("conv-1") };
    }
    mocks.post.mockResolvedValueOnce({
      data: {
        id: "m1",
        query: "hello",
        answer: "done",
        documents: [],
        use_rag: true,
        conversation_id: "conv-1",
        ...body,
      },
    });
    const message = await mod.sendRequest(turn);
    return { message, notice: getStorageNotice("conv-1") };
  };

  it("a notice frame sets the store and the answer still resolves", async () => {
    const { message, notice } = await send(
      [
        {
          type: "notice",
          code: "storage_quota_exceeded",
          used_bytes: 10,
          max_bytes: 20,
        },
        { type: "final", answer: "saved answer" },
      ],
      "true",
    );
    expect(notice).toMatchObject({ usedBytes: 10, maxBytes: 20 });
    expect(message).toMatchObject({ output: "saved answer" });
  });

  it("final.notices sets the store when the notice frame was missed", async () => {
    const { message, notice } = await send(
      [{ type: "final", answer: "done", notices: ["storage_quota_exceeded"] }],
      "true",
    );
    expect(notice).not.toBeNull();
    expect(message).toMatchObject({ output: "done" });
  });

  it("ignores the frame and final.notices when the flag is off", async () => {
    const { message, notice } = await send(
      [
        {
          type: "notice",
          code: "storage_quota_exceeded",
          used_bytes: 10,
          max_bytes: 20,
        },
        { type: "final", answer: "done", notices: ["storage_quota_exceeded"] },
      ],
      "false",
    );
    expect(notice).toBeNull();
    expect(message).toMatchObject({ output: "done" });
  });

  it("reads top-level notices on the blocking answer", async () => {
    const { message, notice } = await send(null, "true", {
      notices: ["storage_quota_exceeded"],
    });
    expect(notice).not.toBeNull();
    expect(message).toMatchObject({ output: "done" });
  });
});

describe("a time limit after streamed text", () => {
  it("keeps the partial answer and the deadline on the temp message when an error frame ends it", async () => {
    const { result, temp } = await play([
      { type: "token", content: "Sentinel-2 carries " },
      { type: "error", code: "turn_deadline", message: "Generation did not finish within 30 seconds", limit_s: 30 },
    ]);

    expect(result).toMatchObject({
      name: "GenerationError",
      generationCode: "turn_deadline",
      generationLimitS: 30,
    });
    expect(temp).toMatchObject({
      output: "Sentinel-2 carries ",
      metadata: { error: { code: "turn_deadline", limit_s: 30 } },
    });
  });

  it("returns the limit a final frame carries with the answer", async () => {
    const { result } = await play([
      { type: "token", content: "Sentinel-2 carries " },
      {
        type: "final",
        answer: "Sentinel-2 carries ",
        latencies: {},
        error: { code: "timeout", limit_s: 120 },
      },
    ]);

    expect(result).toMatchObject({
      output: "Sentinel-2 carries ",
      metadata: { error: { code: "timeout", limit_s: 120 } },
    });
  });

  it("keeps a final frame without an error free of one", async () => {
    const { result } = await play([
      { type: "token", content: "done" },
      { type: "final", answer: "done", latencies: {} },
    ]);

    expect((result as { metadata?: { error?: unknown } }).metadata?.error).toBeUndefined();
  });
});

describe("a time limit before any text", () => {
  it("names the limit in the toast and records it on the temp message", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, temp, options } = await play([
      { type: "error", code: "turn_deadline", message: "Generation did not finish within 30 seconds", limit_s: 30 },
    ]);

    expect(temp).toMatchObject({
      output: "",
      metadata: { error: { code: "turn_deadline", limit_s: 30 } },
    });

    options.onError(result, VARIABLES);

    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(mocks.toastError).toHaveBeenCalledWith(
      expect.stringContaining("stopped after 30 seconds"),
    );
    errorSpy.mockRestore();
  });
});
