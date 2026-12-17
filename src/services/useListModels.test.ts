import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "./keys";

vi.mock("./axios", () => ({ default: { get: vi.fn() } }));

const { MODELS_REFETCH_MS, invalidateModels, modelsQueryOptions } = await import(
  "./useListModels"
);

describe("models query", () => {
  // The backend re-reads model health every 60 s. A list held fresh for the
  // global 5 minutes would keep a model that is down or back stale until a
  // reload, and a refocus would not refetch it.
  it("is fresh for a minute and polls every minute", () => {
    expect(MODELS_REFETCH_MS).toBe(60_000);
    expect(modelsQueryOptions.staleTime).toBe(60_000);
    expect(modelsQueryOptions.refetchInterval).toBe(60_000);
    expect(modelsQueryOptions.queryKey).toEqual([QUERY_KEYS.models]);
  });

  it("invalidateModels marks the list stale", async () => {
    const client = new QueryClient();
    client.setQueryData([QUERY_KEYS.models], { platform: [], providers: [], custom: [] });
    await invalidateModels(client);
    expect(client.getQueryState([QUERY_KEYS.models])?.isInvalidated).toBe(true);
  });
});
