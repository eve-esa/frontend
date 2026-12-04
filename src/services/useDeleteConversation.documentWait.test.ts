import { describe, expect, it, vi } from "vitest";

// Deleting a conversation whose turn still waits for its documents cancels the
// wait, or it would poll until the backend gives up and post to a deleted
// conversation (frontend#231 review).
const mocks = vi.hoisted(() => ({ cancel: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./axios", () => ({ default: { delete: vi.fn() } }));
vi.mock("./useStorageUsage", () => ({ invalidateStorageUsage: vi.fn() }));
vi.mock("./documentWait", () => ({ cancelDocumentWait: mocks.cancel }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: (options: unknown) => options,
}));

describe("deleting a conversation", () => {
  it("cancels the wait for its documents", async () => {
    const { useDeleteConversation } = await import("./useDeleteConversation");
    const options = useDeleteConversation(vi.fn(), false) as unknown as {
      onSuccess: (data: unknown, id: string | null) => void;
    };

    options.onSuccess(undefined, "conv-1");

    expect(mocks.cancel).toHaveBeenCalledWith("conv-1");
  });
});
