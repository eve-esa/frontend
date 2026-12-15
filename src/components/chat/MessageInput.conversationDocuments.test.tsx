import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { ConfigKey } from "@/utilities/runtimeConfig";
import { StagedDocuments } from "./StagedDocuments";
import { draftLabel, canSubmitDraft } from "@/utilities/draftStatus";

/**
 * FEATURE_CONVERSATION_DOCUMENTS off keeps today's composer: the file picker
 * offers no Markdown and nothing is staged as a conversation document. On, the
 * picker takes .md. Same harness as MessageInput.mobileComposer.test.tsx
 * (first render only, no effects).
 */
vi.setConfig({ testTimeout: 60_000 });

vi.mock("@/services/axios", () => ({ default: {}, handleResponseError: vi.fn() }));
vi.mock("@/services/streaming", () => ({ abortCurrentStream: vi.fn() }));
vi.mock("@/services/stopConversation", () => ({ stopConversation: vi.fn() }));
vi.mock("./CustomModelsDialog", () => ({ CustomModelsDialog: () => null }));
vi.mock("@/hooks/useIsPhone", () => ({ useIsPhone: () => false }));
vi.mock("@/components/onboarding/TourContext", () => ({
  useTour: () => ({ isRunning: false, currentStep: 0, totalSteps: 0 }),
}));
vi.mock("./DynamicSidebarProvider", () => ({
  useSidebar: () => ({ openDynamicSidebar: vi.fn() }),
}));
vi.mock("@/services/useUploadImage", () => ({
  useUploadImage: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/services/useListModels", () => ({ useListModels: () => ({ data: undefined }) }));
vi.mock("@/services/useTokenUsage", () => ({ useTokenUsage: () => ({ data: undefined }) }));

const render = async (config: Partial<Record<ConfigKey, string>>) => {
  stubRuntimeConfig(config);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  const { MessageInput } = await import("./MessageInput");
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <MessageInput variant="secondary" isLoading={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const accept = (html: string) => html.match(/accept="([^"]*)"/)?.[1] ?? "";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("MessageInput, FEATURE_CONVERSATION_DOCUMENTS", () => {
  it("flag off: today's picker, no Markdown, nothing staged", async () => {
    const html = await render({ FEATURE_ATTACHMENTS: "true" });
    expect(accept(html)).toContain(".pdf");
    expect(accept(html)).not.toContain(".md");
    expect(html).not.toContain('data-testid="staged-documents"');
  });

  it("flag on: the picker also takes Markdown", async () => {
    const html = await render({
      FEATURE_ATTACHMENTS: "true",
      FEATURE_CONVERSATION_DOCUMENTS: "true",
    });
    expect(accept(html)).toContain(".md");
  });
});

describe("StagedDocuments", () => {
  const file = new File(["%PDF"], "paper.pdf", { type: "application/pdf" });

  it("has a remove button with a test id and the attachment previews' readable token", () => {
    const html = renderToStaticMarkup(<StagedDocuments files={[file]} onRemove={vi.fn()} />);
    const button = html.match(/<button [^>]*data-testid="staged-document-remove"[^>]*>/)?.[0] ?? "";
    expect(button).toContain('aria-label="Remove paper.pdf"');
    // Filled like AttachmentPreviewList's remove chip (3:1 or more in dark), not the faint text-natural-300.
    expect(button).toContain("bg-primary-600");
    expect(button).toContain("text-natural-50");
    expect(button).not.toContain("text-natural-300");
  });
});

describe("document preparation", () => {
  it("requires upload confirmation but accepts each active parser stage", () => {
    expect(canSubmitDraft()).toBe(false);
    expect(canSubmitDraft({ stage: "upload", done: 100 })).toBe(false);
    expect(canSubmitDraft({ stage: "failed" })).toBe(false);
    for (const stage of ["queued", "inspect", "extract", "index", "export", "layout", "ready"] as const) {
      expect(canSubmitDraft({ stage })).toBe(true);
    }
  });

  it("keeps the upload percentage separate from live parser steps", () => {
    const file = new File(["file"], "survey.pdf");
    const renderStatus = (stage: "upload" | "extract") => renderToStaticMarkup(
      <StagedDocuments
        files={[file]}
        statuses={new Map([[file, { stage, done: 27, total: 48 }]])}
        onRemove={vi.fn()}
      />,
    );
    const upload = renderStatus("upload");
    expect(upload).toContain("Uploading 27%");
    expect(upload).not.toContain("parser-progress");
    expect(upload).not.toContain("draft-send-hint");
    const processing = renderStatus("extract");
    expect(processing).toContain("Uploaded");
    expect(processing).not.toContain("Uploading");
    expect(processing).toContain("27 of 48 pages");
    expect(processing.indexOf("27 of 48 pages")).toBeGreaterThan(processing.indexOf("parser-progress"));
    expect(processing).toContain("You can send now");
  });

  it("uses measured upload progress and PDF page counts", () => {
    expect(draftLabel({ stage: "upload", done: 37 })).toContain("37%");
    expect(draftLabel({ stage: "extract", done: 0, total: 4 })).toContain("Inspecting PDF");
    expect(draftLabel({ stage: "extract", done: 2, total: 4 })).toContain("2 of 4 pages");
    expect(draftLabel({ stage: "layout", done: 3, total: 4 })).toContain("3 of 4 pages");
    expect(draftLabel({ stage: "ready", total: 1 })).toMatch(/1 page$/);
  });

  it("keeps file errors actionable and leaves other attachments ready", () => {
    const good = new File(["ready"], "notes.md");
    const broken = new File(["broken"], "broken.pdf");
    const html = renderToStaticMarkup(
      <StagedDocuments
        files={[good, broken]}
        statuses={new Map([
          [good, { stage: "ready" }],
          [broken, { stage: "failed", message: "Unreadable PDF" }],
        ])}
        onRemove={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(html).toContain("Ready");
    expect(html).toContain("Unreadable PDF");
    expect(html).toContain('aria-label="Retry broken.pdf"');
    expect(html).toContain('aria-label="Remove broken.pdf"');
    expect(html).toContain('role="status"');
  });
});
