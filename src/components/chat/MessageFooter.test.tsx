import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { MessageType } from "@/types";

/**
 * "Report a bug" sits under each assistant answer, right after Trace. The
 * sidebar provider is stubbed: the footer only reads it to toggle panels.
 */
vi.mock("@/services/axios", () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(() => new Promise(() => undefined)),
    patch: vi.fn(() => Promise.resolve({ data: {} })),
  },
}));
vi.mock("@/services/streaming", () => ({ postStream: vi.fn() }));
vi.mock("./DynamicSidebarProvider", () => ({
  useSidebar: () => ({
    openDynamicSidebar: () => undefined,
    closeDynamicSidebar: () => undefined,
    isOpenDynamicSidebar: false,
    content: undefined,
  }),
}));

const TRACE = "0af7651916cd43dd8448eb211c80319c";
const CONVERSATION = "6ab522e6b3d679705f5b340a";
const MESSAGE = "6ab522e6b3d679705f5b3402";

describe("uploaded document sources", () => {
  const attachments = [{ kind: "document", filename: "paper.pdf", url: "/conversations/c/documents/d/file", content_type: "application/pdf" }];
  it.each(["parser_overview", "parser_excerpt", "parser_table"])("credits the file used by %s", async (source) => {
    const metadata = { prompts: { source } } as MessageType["metadata"];
    const html = await render(undefined, answer({ attachments, metadata }));
    expect(html).toContain('data-testid="message-document-source"');
    expect(html).toContain("paper.pdf");
    expect(html).not.toContain("without using sources");
  });
  it("does not credit an attachment without evidence of use", async () => {
    const html = await render(undefined, answer({ attachments }));
    expect(html).not.toContain("message-document-source");
  });
});

const answer = (overrides: Partial<MessageType> = {}) =>
  ({
    id: MESSAGE,
    conversation_id: CONVERSATION,
    input: "What is Sentinel-2?",
    output: "An Earth observation mission.",
    trace_id: TRACE,
    trace: [{ step: "retrieve" }, { step: "generate" }],
    ...overrides,
  }) as unknown as MessageType;

const render = async (
  flag: string | undefined,
  message: MessageType = answer(),
  // Other flags of the served config (the agent steps and the trace panel).
  extra: Record<string, string> = {},
) => {
  const config = {
    ...(flag === undefined ? {} : { FEATURE_REPORT_BUG: flag }),
    ...extra,
  };
  stubRuntimeConfig(config);
  vi.stubGlobal("window", {
    __EVE_CONFIG__: config,
    innerWidth: 1440,
    location: { origin: "http://localhost:5173" },
  });
  const { MessageFooter } = await import("./MessageFooter");
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/chat/${CONVERSATION}`]}>
        <Routes>
          <Route
            path="/chat/:conversationId"
            element={<MessageFooter message={message} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** Text nodes of a markup fragment: characters outside every tag. Icons are
 * empty svg elements, so a button's text is its accessible name. This is a
 * scanner, not a sanitizer: the markup comes from renderToStaticMarkup. */
const textOutsideTags = (markup: string) => {
  let text = "";
  let depth = 0;
  for (const ch of markup) {
    if (ch === "<") depth += 1;
    else if (ch === ">") depth -= 1;
    else if (depth === 0) text += ch;
  }
  return text;
};

/** Accessible names of the footer buttons, in document order. */
const buttonNames = (html: string) =>
  [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) =>
    textOutsideTags(m[1]).trim(),
  );

const reportButton = (html: string) =>
  [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)]
    .map((m) => m[0])
    .find((b) => b.includes("Report a bug"));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("MessageFooter trace button", () => {
  it.each<Record<string, string>>([{}, { FEATURE_TRACE_SIDEBAR: "false" }, { FEATURE_AGENT_STEPS: "false" }])(
    "is shown with FEATURE_AGENT_STEPS off, as before (%o)",
    async (extra) => {
      const html = await render(undefined, answer(), extra);
      expect(html).toContain('data-testid="message-trace-button"');
    },
  );

  it.each<Record<string, string>>([{}, { FEATURE_TRACE_SIDEBAR: "false" }])(
    "is hidden with FEATURE_AGENT_STEPS on: the inline agent steps replace it (%o)",
    async (extra) => {
      const html = await render(undefined, answer(), { FEATURE_AGENT_STEPS: "true", ...extra });
      expect(html).not.toContain('data-testid="message-trace-button"');
    },
  );

  it("is shown next to the agent steps with FEATURE_TRACE_SIDEBAR true", async () => {
    const html = await render(undefined, answer(), {
      FEATURE_AGENT_STEPS: "true",
      FEATURE_TRACE_SIDEBAR: "true",
    });
    expect(html).toContain('data-testid="message-trace-button"');
  });
});

describe("MessageFooter sandbox button", () => {
  it.each([undefined, "false"])("is absent with FEATURE_SANDBOX_EXPLORER %s", async (flag) => {
    const html = await render(
      undefined,
      answer(),
      flag === undefined ? {} : { FEATURE_SANDBOX_EXPLORER: flag },
    );
    expect(html).not.toContain('data-testid="message-sandbox-button"');
  });

  it("is a button named Sandbox right after Trace with FEATURE_SANDBOX_EXPLORER true", async () => {
    const html = await render(undefined, answer(), { FEATURE_SANDBOX_EXPLORER: "true" });
    const names = buttonNames(html);
    expect(names[names.indexOf("Trace(2)") + 1]).toBe("Sandbox");
    expect(html).toMatch(/<svg[^>]*data-icon="folder-tree"/);
  });

  it("is there without a trace: the sandbox belongs to the conversation", async () => {
    const html = await render(undefined, answer({ trace: [] }), {
      FEATURE_SANDBOX_EXPLORER: "true",
    });
    expect(html).toContain('data-testid="message-sandbox-button"');
  });
});

describe("MessageFooter report a bug entry", () => {
  it.each([undefined, "false"])(
    "is absent with FEATURE_REPORT_BUG %s",
    async (flag) => {
      const html = await render(flag);
      expect(html).not.toContain("Report a bug");
      expect(buttonNames(html)).toContain("Trace(2)");
    },
  );

  it("is a button named Report a bug right after Trace with FEATURE_REPORT_BUG true", async () => {
    const html = await render("true");
    const names = buttonNames(html);
    const trace = names.indexOf("Trace(2)");
    expect(trace).toBeGreaterThanOrEqual(0);
    expect(names[trace + 1]).toBe("Report a bug");
    const button = reportButton(html);
    expect(button).toContain('aria-haspopup="dialog"');
    expect(button).not.toContain('disabled=""');
    expect(button).toMatch(/<svg[^>]*data-icon="bug"/);
    expect(button).toContain("font-[&#x27;NotesESA&#x27;]");
    // The footer shows no id: they travel in the report only.
    expect(html).not.toContain(TRACE);
    expect(html).not.toContain(MESSAGE);
  });

  it("is disabled while the answer has an optimistic id", async () => {
    const html = await render("true", answer({ id: "temp-1727180000000" }));
    expect(reportButton(html)).toContain('disabled=""');
  });

  it("sends this conversation and this answer in the multipart context", async () => {
    stubRuntimeConfig({ OBSERVABILITY_ENVIRONMENT: "local" });
    vi.stubGlobal("window", {
      __EVE_CONFIG__: { OBSERVABILITY_ENVIRONMENT: "local" },
      location: { pathname: `/chat/${CONVERSATION}` },
      innerWidth: 1440,
      innerHeight: 900,
    });
    vi.stubGlobal("navigator", { userAgent: "UA/1.0" });
    const { collectBugReportContext, buildBugReportFormData } = await import(
      "@/services/useReportBug"
    );
    const context = collectBugReportContext(new QueryClient(), {
      conversationId: CONVERSATION,
      messageId: MESSAGE,
      traceId: TRACE,
    });
    const formData = buildBugReportFormData({
      description: "The answer stopped halfway",
      context,
    });
    expect(JSON.parse(String(formData.get("context")))).toMatchObject({
      conversation_id: CONVERSATION,
      message_id: MESSAGE,
      trace_id: TRACE,
    });
  });
});

/**
 * The click itself. There is no DOM here, so the footer is rendered on the
 * server with the Button wrapped to keep its props, and the onClick of the
 * "Report a bug" button is called by hand. The dialog state setter does
 * nothing after a server render, so the "open" step is observed through
 * openBugReport, wrapped to log when it opens the dialog.
 */
describe("MessageFooter report a bug click", () => {
  const events: string[] = [];
  const startReplayOnDemand = vi.fn(() => {
    events.push("replay");
    return Promise.resolve(true);
  });

  const clickReport = async (privacyMode: string) => {
    events.length = 0;
    startReplayOnDemand.mockClear();
    const config = {
      FEATURE_REPORT_BUG: "true",
      OBSERVABILITY_ENDPOINT: "http://localhost:4318",
      OBSERVABILITY_UI_URL: "http://localhost:8081",
      OBSERVABILITY_PRIVACY_MODE: privacyMode,
    };
    stubRuntimeConfig(config);
    vi.stubGlobal("window", {
      __EVE_CONFIG__: config,
      innerWidth: 1440,
      location: { origin: "http://localhost:5173" },
    });
    const buttons: Array<ComponentProps<"button">> = [];
    vi.doMock("@/components/ui/Button", async (importOriginal) => {
      const real = await importOriginal<typeof import("@/components/ui/Button")>();
      return {
        Button: (props: ComponentProps<typeof real.Button>) => {
          buttons.push(props);
          return real.Button(props);
        },
      };
    });
    vi.doMock("@/observability/telemetry", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/observability/telemetry")>()),
      startReplayOnDemand,
    }));
    vi.doMock("@/observability/reportReplay", async (importOriginal) => {
      const real =
        await importOriginal<typeof import("@/observability/reportReplay")>();
      return {
        ...real,
        openBugReport: (open: () => void, timeoutMs?: number) =>
          real.openBugReport(() => {
            events.push("open");
            open();
          }, timeoutMs),
      };
    });
    const { MessageFooter } = await import("./MessageFooter");
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[`/chat/${CONVERSATION}`]}>
          <Routes>
            <Route
              path="/chat/:conversationId"
              element={<MessageFooter message={answer()} />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const report = buttons.find((b) =>
      renderToStaticMarkup(<>{b.children as ReactNode}</>).includes("Report a bug"),
    );
    expect(report?.onClick).toBeTypeOf("function");
    report!.onClick!({} as never);
    // Let openBugReport settle: the replay start and then the open.
    await vi.waitFor(() => expect(events).toContain("open"));
  };

  afterEach(() => {
    vi.doUnmock("@/components/ui/Button");
    vi.doUnmock("@/observability/telemetry");
    vi.doUnmock("@/observability/reportReplay");
  });

  it("starts the replay before it opens the dialog in on_demand mode", async () => {
    await clickReport("on_demand");
    expect(startReplayOnDemand).toHaveBeenCalledTimes(1);
    expect(events).toEqual(["replay", "open"]);
  });

  it.each(["mask", "clear", "off"])(
    "opens the dialog without touching the replay in %s mode",
    async (mode) => {
      await clickReport(mode);
      expect(startReplayOnDemand).not.toHaveBeenCalled();
      expect(events).toEqual(["open"]);
    },
  );
});

/**
 * Copy always writes the answer to the clipboard; the was_copied mark goes
 * to the server only once the answer has its persisted id, else the PATCH
 * names a message the server does not know and answers 404.
 */
describe("MessageFooter copy", () => {
  const clickCopy = async (message: MessageType) => {
    const config = {};
    stubRuntimeConfig(config);
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("window", {
      __EVE_CONFIG__: config,
      innerWidth: 1440,
      isSecureContext: true,
      location: { origin: "http://localhost:5173" },
    });
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const buttons: Array<ComponentProps<"button">> = [];
    vi.doMock("@/components/ui/Button", async (importOriginal) => {
      const real = await importOriginal<typeof import("@/components/ui/Button")>();
      return {
        Button: (props: ComponentProps<typeof real.Button>) => {
          buttons.push(props);
          return real.Button(props);
        },
      };
    });
    const api = (await import("@/services/axios")).default;
    vi.mocked(api.patch).mockClear();
    const { MessageFooter } = await import("./MessageFooter");
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[`/chat/${CONVERSATION}`]}>
          <Routes>
            <Route
              path="/chat/:conversationId"
              element={<MessageFooter message={message} />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const copy = buttons.find((b) =>
      renderToStaticMarkup(<>{b.children as ReactNode}</>).includes("fa-copy"),
    );
    expect(copy?.onClick).toBeTypeOf("function");
    copy!.onClick!({} as never);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(message.output);
    return api;
  };

  afterEach(() => {
    vi.doUnmock("@/components/ui/Button");
  });

  it.each(["temp-1759500000000", "srv-1759500000000"])(
    "copies an answer with the optimistic id %s without a request",
    async (id) => {
      const api = await clickCopy(answer({ id }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(api.patch).not.toHaveBeenCalled();
    },
  );

  it("copies a persisted answer and sends one PATCH with was_copied", async () => {
    const api = await clickCopy(answer());
    await vi.waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    expect(api.patch).toHaveBeenCalledWith(
      `/conversations/${CONVERSATION}/messages/${MESSAGE}`,
      expect.objectContaining({ was_copied: true }),
    );
  });
});

describe("MessageFooter hallucination result", () => {
  const withResult = (hallucination: Record<string, unknown>) =>
    answer({ hallucination } as unknown as Partial<MessageType>);

  it("says no hallucination was detected for label 0, with no No: prefix", async () => {
    const html = await render(
      undefined,
      withResult({ label: 0, reason: "The answer accurately reflects the sources." }),
    );
    expect(html).toContain('data-testid="hallucination-result"');
    expect(html).toContain('data-label="0"');
    expect(html).toContain("No hallucination detected");
    expect(html).not.toContain("Possible hallucination detected");
    expect(html).toContain("The answer accurately reflects the sources.");
    expect(html).not.toContain("No:");
    expect(html).not.toContain("Alternative answer");
  });

  it("says possible hallucination for label 1, keeps the rewrite and final answer, no Yes: prefix", async () => {
    const html = await render(
      undefined,
      withResult({
        label: 1,
        reason: "The cited figure is in no source.",
        rewritten_question: "2023 burned area Portugal",
        final_answer: "About 34,000 hectares.",
      }),
    );
    expect(html).toContain('data-label="1"');
    expect(html).toContain("Possible hallucination detected");
    expect(html).not.toContain("No hallucination detected");
    expect(html).toContain("The cited figure is in no source.");
    expect(html).not.toContain("Yes:");
    expect(html).toContain("Searched for:");
    expect(html).toContain("2023 burned area Portugal");
    expect(html).toContain("Alternative answer:");
    expect(html).toContain("About 34,000 hectares.");
  });

  it("shows a neutral heading while no label has arrived", async () => {
    const html = await render(
      undefined,
      withResult({ label: null, reason: "Comparing the claims with the sources." }),
    );
    expect(html).toContain('data-testid="hallucination-result"');
    expect(html).toContain('data-label=""');
    expect(html).toContain("Checking the answer");
    expect(html).not.toContain("Possible hallucination detected");
    expect(html).not.toContain("No hallucination detected");
    expect(html).toContain("Comparing the claims with the sources.");
  });
});

describe("MessageFooter answered by, after a custom model failed", () => {
  const fellBack = (prompts: Record<string, unknown>, generated: string | null) =>
    answer({
      request_input: { custom_model_id: "6b0e4703a372958fa7ccc29d" },
      metadata: {
        generated_model_name: generated,
        prompts: {
          used_fallback_llm: true,
          agentic_llm_resolved: "fallback",
          custom_model_name: "claude-sonnet-5",
          custom_model_display_name: "Claude",
          ...prompts,
        },
      },
    } as unknown as Partial<MessageType>);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("names the fallback model and says why the custom model failed", async () => {
    const html = await render(
      undefined,
      fellBack({ fallback_reason: "400: `temperature` is deprecated for this model." }, "mistral-small-latest"),
      { FEATURE_ANSWERED_BY: "true" },
    );
    const text = textOutsideTags(html);
    expect(text).toContain("(mistral-small-latest)");
    expect(text).not.toContain("(claude-sonnet-5)");
    expect(text).toContain("Claude failed: 400: `temperature` is deprecated for this model.");
  });

  it("says why with Answered by off: staging runs with it off", async () => {
    const html = await render(
      undefined,
      fellBack({ fallback_reason: "401: the API key was refused" }, "mistral-small-latest"),
      { FEATURE_ANSWERED_BY: "false" },
    );
    const text = textOutsideTags(html);
    expect(text).not.toContain("Answered by:");
    expect(text).toContain("Claude failed: 401: the API key was refused");
  });

  it("leaves the reason to the agent steps block when that is on", async () => {
    const html = await render(
      undefined,
      fellBack({ fallback_reason: "401: the API key was refused" }, "mistral-small-latest"),
      { FEATURE_ANSWERED_BY: "true", FEATURE_AGENT_STEPS: "true" },
    );
    expect(html).not.toContain('data-testid="fallback-reason"');
  });

  it("says why on a turn the fallback did not finish (the reason is stored on a cut too)", async () => {
    const html = await render(
      undefined,
      fellBack({ used_fallback_llm: undefined, fallback_reason: "404: the model was not found" }, null),
    );
    expect(textOutsideTags(html)).toContain("Claude failed: 404: the model was not found");
  });

  it("never brackets the failed custom model, even on a message stored without the fallback's name", async () => {
    const html = await render(undefined, fellBack({}, null), { FEATURE_ANSWERED_BY: "true" });
    const text = textOutsideTags(html);
    expect(text).toContain("Answered by:");
    expect(text).not.toContain("claude-sonnet-5");
  });

  it("brackets the custom model when it answered itself", async () => {
    const html = await render(
      undefined,
      answer({
        request_input: { custom_model_id: "6b0e4703a372958fa7ccc29d" },
        metadata: {
          generated_model_name: null,
          prompts: {
            used_fallback_llm: false,
            custom_model_name: "claude-sonnet-5",
            custom_model_display_name: "Claude",
          },
        },
      } as unknown as Partial<MessageType>),
      { FEATURE_ANSWERED_BY: "true" },
    );
    expect(textOutsideTags(html)).toContain("Answered by: Claude (claude-sonnet-5)");
  });
});

describe("fallbackReasonText", () => {
  const msg = (prompts: Record<string, unknown>, customModelId: string | null = "cm1") =>
    ({ request_input: { custom_model_id: customModelId }, metadata: { prompts } }) as unknown as MessageType;

  it("names the custom model by its label, then its id, else says the selected model", async () => {
    const { fallbackReasonText } = await import("./MessageFooter");
    expect(
      fallbackReasonText(
        msg({ custom_model_display_name: "My GPT", custom_model_name: "gpt-5.5", fallback_reason: "401: bad key" }),
      ),
    ).toBe("My GPT failed: 401: bad key");
    expect(fallbackReasonText(msg({ custom_model_name: "gpt-5.5", fallback_reason: "401: bad key" }))).toBe(
      "gpt-5.5 failed: 401: bad key",
    );
    expect(fallbackReasonText(msg({ fallback_reason: "boom" }))).toBe("The selected model failed: boom");
  });

  it("is null without a reason or on a platform turn", async () => {
    const { fallbackReasonText } = await import("./MessageFooter");
    expect(fallbackReasonText(msg({ custom_model_name: "gpt-5.5", fallback_reason: "  " }))).toBeNull();
    expect(fallbackReasonText(msg({}))).toBeNull();
    expect(fallbackReasonText(msg({ fallback_reason: "429: Blablador says slow down" }, null))).toBeNull();
  });
});
