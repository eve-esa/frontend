import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubRuntimeConfig } from "@/test-utils/runtimeConfigStub";
import type { ConfigKey } from "@/utilities/runtimeConfig";
import { StagedDocuments } from "./StagedDocuments";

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
