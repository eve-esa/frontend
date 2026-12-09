// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankBuildTimeEnv } from "@/test-utils/runtimeConfigStub";

/**
 * Documents staged in the composer and sent with a question (frontend#231
 * review): the 100 MB gate, staged files staying with their conversation,
 * and Send handing them to the turn, which uploads them as its first steps
 * (useSendRequest.documents.test.ts covers the upload itself).
 */
vi.setConfig({ testTimeout: 60_000 });

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  toastError: vi.fn(),
  sendRequest: vi.fn(),
  createConversation: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toastError, info: vi.fn(), success: vi.fn() } }));
vi.mock("@/services/axios", () => ({
  default: { delete: vi.fn(() => Promise.resolve()) },
  handleResponseError: vi.fn(),
}));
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
vi.mock("@/services/useCreateConversation", () => ({
  httpCreateConversation: mocks.createConversation,
}));
vi.mock("@/services/useConversationDocuments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/useConversationDocuments")>()),
  uploadConversationDocuments: mocks.upload,
}));

const MB = 1024 * 1024;

/** A File that reports *size* without holding that many bytes. */
const fileOf = (name: string, size: number) => {
  const file = new File(["%PDF"], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

const mount = async (flags: Record<string, string> = {}) => {
  blankBuildTimeEnv();
  (window as unknown as { __EVE_CONFIG__: unknown }).__EVE_CONFIG__ = {
    FEATURE_ATTACHMENTS: "true",
    FEATURE_CONVERSATION_DOCUMENTS: "true",
    ...flags,
  };
  const { MessageInput } = await import("./MessageInput");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/chat/a"]}>
        <Routes>
          <Route
            path="/chat/:conversationId"
            element={
              <>
                <MessageInput variant="secondary" isLoading={false} sendRequest={mocks.sendRequest} />
                <Link to="/chat/b">other chat</Link>
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The composer of a chat with no conversation yet (`/`). */
const mountNewChat = async () => {
  blankBuildTimeEnv();
  (window as unknown as { __EVE_CONFIG__: unknown }).__EVE_CONFIG__ = {
    FEATURE_ATTACHMENTS: "true",
    FEATURE_CONVERSATION_DOCUMENTS: "true",
  };
  const { MessageInput } = await import("./MessageInput");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<MessageInput variant="primary" isLoading={false} />} />
          <Route path="/chat/:conversationId" element={<p data-testid="opened-chat" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const pick = (...files: File[]) =>
  fireEvent.change(screen.getByTestId("attach-image-input"), { target: { files } });

const stagedNames = () => screen.queryAllByTestId("staged-document").map((el) => el.textContent);

const send = async (question = "summarise it") => {
  fireEvent.change(screen.getByTestId("composer-input"), { target: { value: question } });
  await act(async () => {
    fireEvent.keyDown(screen.getByTestId("composer-input"), { key: "Enter" });
    await Promise.resolve(); // let the submit handler start
  });
};

beforeEach(() => {
  mocks.upload.mockReset();
  mocks.toastError.mockReset();
  mocks.sendRequest.mockReset();
  mocks.createConversation.mockReset();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { __EVE_CONFIG__?: unknown }).__EVE_CONFIG__;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the 100 MB gate", () => {
  it("stages exactly 100 MB and refuses one byte more with a toast", async () => {
    await mount();
    pick(fileOf("fits.pdf", 100 * MB), fileOf("big.pdf", 100 * MB + 1));

    expect(stagedNames()).toEqual(["fits.pdf"]);
    expect(mocks.toastError).toHaveBeenCalledWith("big.pdf: file exceeds 100 MB");
  });
});

describe("documents only", () => {
  it("refuses any other file with a toast and attaches nothing", async () => {
    await mount();
    const png = new File(["png"], "map.png", { type: "image/png" });
    const csv = new File(["a,b"], "data.csv", { type: "text/csv" });
    pick(png, csv, fileOf("paper.pdf", MB));

    expect(stagedNames()).toEqual(["paper.pdf"]);
    expect(mocks.toastError).toHaveBeenCalledWith(
      "map.png: only PDF, TXT and MD files can be attached",
    );
    expect(mocks.toastError).toHaveBeenCalledWith(
      "data.csv: only PDF, TXT and MD files can be attached",
    );
    expect(screen.getByTestId("attach-image-input").getAttribute("accept")).toBe(
      ".pdf,.txt,.md,application/pdf,text/plain,text/markdown",
    );
  });
});

describe("staged documents stay with their conversation", () => {
  it("drops them on a switch instead of uploading them to the next chat", async () => {
    await mount();
    pick(fileOf("paper.pdf", 1000));
    expect(stagedNames()).toEqual(["paper.pdf"]);

    fireEvent.click(screen.getByText("other chat"));

    await waitFor(() => expect(stagedNames()).toEqual([]));
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

describe("Send", () => {
  it("hands the staged files to the turn, which uploads them as its steps", async () => {
    await mount();
    const paper = fileOf("paper.pdf", 50 * MB);
    pick(paper);
    await send();

    expect(mocks.sendRequest).toHaveBeenCalledWith("summarise it", undefined, undefined, [paper]);
    expect(stagedNames()).toEqual([]); // the chips go, the steps take over
    expect(screen.getByTestId("composer-input").hasAttribute("readonly")).toBe(false);
  });

  it("on a new chat creates the conversation and keeps the files for its first question", async () => {
    mocks.createConversation.mockResolvedValue({ id: "new-chat" });
    await mountNewChat();
    const paper = fileOf("paper.pdf", 1000);
    pick(paper);
    await send();

    await waitFor(() => expect(mocks.createConversation).toHaveBeenCalledWith("summarise it"));
    const { takePendingDocuments } = await import("@/services/pendingDocuments");
    expect(takePendingDocuments("new-chat")).toEqual([paper]);
    expect(mocks.sendRequest).not.toHaveBeenCalled(); // the opened chat sends it
  });
});
