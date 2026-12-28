// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
vi.mock("@/services/useStorageUsage", () => ({ useConversationStorage: () => storage() }));
vi.mock("@/services/useDeleteConversations", () => ({ useDeleteConversations: () => remove() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FreeUpSpace } from "./FreeUpSpace";

const MIB = 1024 ** 2;
const rows = [
  { id: "a", name: "Flood maps", created_at: "2026-12-01T09:30:00", size_bytes: 300 * MIB },
  { id: "b", name: "Crop yield", created_at: null, size_bytes: 20 * MIB },
];
const loaded = (extra: Record<string, unknown> = {}) => ({
  data: { conversations: rows, total_count: 2, total_bytes: 320 * MIB, ...extra },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
});

const show = () => render(<FreeUpSpace />, { wrapper: MemoryRouter });
const tick = (name: RegExp) => fireEvent.click(screen.getByRole("checkbox", { name }));
const deleteButton = () => screen.getByTestId("settings-free-space-delete") as HTMLButtonElement;

let mutate: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mutate = vi.fn();
  storage.mockReturnValue(loaded());
  remove.mockReturnValue({ mutate, isPending: false, done: 0 });
});
afterEach(cleanup);

describe("FreeUpSpace", () => {
  it("lists each conversation with its size and links to it", () => {
    show();
    expect(screen.getByTestId("settings-free-space-row-a").textContent).toContain("300 MB");
    expect(screen.getByRole("link", { name: "Flood maps" }).getAttribute("href")).toBe("/chat/a");
    expect(screen.getByText(/2 conversations with files, 320 MB in total/)).toBeTruthy();
    expect(deleteButton().disabled).toBe(true);
  });

  it("says what the selection frees, and deletes only after the dialog", () => {
    show();
    tick(/Flood maps/);
    expect(deleteButton().textContent).toBe("Delete 1, free 300 MB");
    tick(/Select all/);
    expect(deleteButton().textContent).toBe("Delete 2, free 320 MB");
    fireEvent.click(deleteButton());
    expect(mutate).not.toHaveBeenCalled();
    const dialog = screen.getByTestId("settings-free-space-dialog");
    expect(dialog.textContent).toContain("Delete 2 conversations?");
    expect(dialog.textContent).toContain("Crop yield");
    expect(dialog.textContent).toContain("This cannot be undone.");
    fireEvent.click(screen.getByTestId("settings-free-space-confirm"));
    expect(mutate.mock.calls[0][0]).toEqual(["a", "b"]);
  });

  it("deletes nothing on cancel and keeps the selection", () => {
    show();
    tick(/Crop yield/);
    fireEvent.click(deleteButton());
    expect(screen.getByText('Delete "Crop yield"?')).toBeTruthy();
    fireEvent.click(screen.getByTestId("settings-free-space-cancel"));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.queryByTestId("settings-free-space-dialog")).toBeNull();
    expect(deleteButton().textContent).toBe("Delete 1, free 20 MB");
  });

  it("keeps the failed conversations selected and says so", () => {
    mutate.mockImplementation((_ids, { onSuccess }) => onSuccess({ deleted: ["a"], failed: ["b"] }));
    show();
    tick(/Select all/);
    fireEvent.click(deleteButton());
    fireEvent.click(screen.getByTestId("settings-free-space-confirm"));
    expect(screen.getByTestId("settings-free-space-failed").textContent).toBe(
      "1 conversation could not be deleted. Try again."
    );
    expect(deleteButton().textContent).toBe("Delete 1, free 20 MB");
  });

  it("shows progress and cannot be closed while it deletes", () => {
    const { rerender } = show();
    tick(/Select all/);
    fireEvent.click(deleteButton());
    remove.mockReturnValue({ mutate, isPending: true, done: 1 });
    rerender(<FreeUpSpace />);
    expect(screen.getByTestId("settings-free-space-confirm").textContent).toBe("Deleting 2 of 2...");
    fireEvent.keyDown(screen.getByTestId("settings-free-space-dialog"), { key: "Escape" });
    expect(screen.getByTestId("settings-free-space-dialog")).toBeTruthy();
  });

  it("says when more conversations exist than it lists", () => {
    storage.mockReturnValue(loaded({ total_count: 80 }));
    show();
    expect(screen.getByText("Showing the 2 largest of 80 conversations with files.")).toBeTruthy();
  });

  it("explains an empty list and offers a retry on an error", () => {
    storage.mockReturnValue(loaded({ conversations: [], total_count: 0, total_bytes: 0 }));
    show();
    expect(screen.getByTestId("settings-free-space-empty")).toBeTruthy();
    cleanup();
    const refetch = vi.fn();
    storage.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    show();
    fireEvent.click(screen.getByTestId("settings-free-space-retry"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
