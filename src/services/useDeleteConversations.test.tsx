// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const del = vi.hoisted(() => vi.fn());
const invalidateStorage = vi.hoisted(() => vi.fn());
const cancelWait = vi.hoisted(() => vi.fn());
vi.mock("./axios", () => ({ default: { delete: del } }));
vi.mock("./useStorageUsage", () => ({ invalidateStorageUsage: invalidateStorage }));
vi.mock("./documentWait", () => ({ cancelDocumentWait: cancelWait }));

import { QUERY_KEYS } from "./keys";
import { useDeleteConversations } from "./useDeleteConversations";

const setup = () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useDeleteConversations(), { wrapper }) };
};

beforeEach(() => vi.clearAllMocks());

describe("useDeleteConversations", () => {
  it("goes on after a failure and reports both lists", async () => {
    del.mockImplementation((url: string) =>
      url.endsWith("/b") ? Promise.reject({ response: { status: 503 } }) : Promise.resolve({ data: {} })
    );
    const { client, result } = setup();
    client.setQueryData([QUERY_KEYS.conversation, "a"], { id: "a" });
    client.setQueryData([QUERY_KEYS.conversation, "b"], { id: "b" });
    const invalidate = vi.spyOn(client, "invalidateQueries");

    let out;
    await act(async () => {
      out = await result.current.mutateAsync(["a", "b", "c"]);
    });

    expect(out).toEqual({ deleted: ["a", "c"], failed: ["b"] });
    expect(del.mock.calls.map(([url]) => url)).toEqual([
      "/conversations/a",
      "/conversations/b",
      "/conversations/c",
    ]);
    expect(result.current.done).toBe(3);
    expect(cancelWait.mock.calls.map(([id]) => id)).toEqual(["a", "c"]);
    expect(client.getQueryData([QUERY_KEYS.conversation, "a"])).toBeUndefined();
    expect(client.getQueryData([QUERY_KEYS.conversation, "b"])).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [QUERY_KEYS.conversationsList] });
    expect(invalidateStorage).toHaveBeenCalledTimes(1);
  });

  it("counts a conversation that is already gone as deleted", async () => {
    del.mockRejectedValue({ response: { status: 404 } });
    const { result } = setup();
    let out;
    await act(async () => {
      out = await result.current.mutateAsync(["a"]);
    });
    expect(out).toEqual({ deleted: ["a"], failed: [] });
  });
});
