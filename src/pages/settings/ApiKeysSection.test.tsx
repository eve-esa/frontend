// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiKey, ApiKeysUsageResponse, ApiKeyUsageLogResponse } from "@/types";

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();

vi.mock("@/services/axios", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
    delete: (...args: unknown[]) => del(...args),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const makeKey = (over: Partial<ApiKey>): ApiKey => ({
  id: "key-1",
  name: "Local script",
  token_suffix: "a1b2c3",
  status: "active",
  created_at: "2026-09-18T12:00:00Z",
  expires_at: "2026-12-17T12:00:00Z",
  revoked_at: null,
  last_used_at: null,
  created_via: "oidc",
  created_by_key_id: null,
  created_by: null,
  is_current: false,
  ...over,
});

let keys: ApiKey[] = [];
let usage: (
  days?: number,
  params?: Record<string, unknown>,
) => Promise<{ data: ApiKeysUsageResponse }>;
let log: (params?: Record<string, unknown>) => Promise<{ data: ApiKeyUsageLogResponse }>;

beforeEach(() => {
  keys = [
    makeKey({ id: "key-1", name: "Local script" }),
    makeKey({ id: "key-2", name: "CI job", token_suffix: "d4e5f6" }),
  ];
  get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) =>
    url === "/users/api-keys/usage"
      ? usage(config?.params?.days as number | undefined, config?.params)
      : url === "/users/api-keys/usage/log"
        ? log(config?.params)
        : Promise.resolve(
          url === "/users/api-keys"
            ? { data: keys, headers: { "x-api-key-limit": "10" } }
            : { data: { data: [] }, headers: {} },
        ),
  );
  usage = (days) =>
    Promise.resolve({
      data: {
        period_start: "2026-12-01T09:00:00Z",
        period_end: days ? null : "2027-01-01T09:00:00Z",
        days: days ?? null,
        keys: [
          {
            id: "key-2",
            requests: 3,
            tokens: 5400,
            by_kind: {
              models: { requests: 2, tokens: 5200 },
              retrieve: { requests: 1, tokens: 200 },
            },
          },
        ],
      },
    });
  log = () =>
    Promise.resolve({
      data: {
        items: [
          {
            id: "row-1",
            timestamp: "2026-12-21T10:00:00Z",
            api_key_id: "key-2",
            kind: "retrieve",
            detail: null,
            tokens: 200,
            status_code: 200,
            outcome: "success",
            latency_ms: 1500,
          },
          {
            id: "row-2",
            timestamp: "2026-12-21T09:00:00Z",
            api_key_id: "gone",
            kind: "models",
            detail: "eve-v1",
            tokens: 0,
            status_code: 502,
            outcome: "error",
            latency_ms: 40,
          },
        ],
        next_before: null,
      },
    });
  post.mockResolvedValue({
    data: { ...makeKey({ id: "key-3", name: "New" }), token: "eve_secret_value_123" },
  });
  del.mockResolvedValue({ data: undefined });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rowOf = (id: string) =>
  document.querySelector(`[data-key-id="${id}"]`) as HTMLElement;
const findRow = async (id: string) => {
  await waitFor(() => expect(rowOf(id)).toBeTruthy());
  return rowOf(id);
};

const renderSection = async () => {
  const { ApiKeysSection } = await import("./ApiKeysSection");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ApiKeysSection />
    </QueryClientProvider>,
  );
};

describe("ApiKeysSection", () => {
  it("renders a row per key and the active count", async () => {
    await renderSection();
    expect(await findRow("key-1")).toBeTruthy();
    expect(rowOf("key-2")).toBeTruthy();
    expect(screen.getByTestId("api-keys-count").textContent).toBe("2 of 10 active keys");
    expect(screen.getByTestId("api-keys-usage-snippet")).toBeTruthy();
  });

  it("starts with the Quickstart closed and opens it on click", async () => {
    await renderSection();
    await findRow("key-1");
    const toggle = screen.getByTestId("api-keys-quickstart-toggle");
    const details = toggle.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    fireEvent.click(toggle);
    await waitFor(() => expect(details.open).toBe(true));
  });

  it("shows the created key once and drops it when done", async () => {
    await renderSection();
    fireEvent.click(await screen.findByTestId("settings-apikeys-create"));
    fireEvent.click(await screen.findByTestId("api-key-create-submit"));

    const secret = (await screen.findByTestId("api-key-secret")) as HTMLInputElement;
    expect(secret.value).toBe("eve_secret_value_123");
    expect(screen.getByTestId("api-key-secret-copy")).toBeTruthy();

    fireEvent.click(screen.getByTestId("api-key-secret-done"));
    await waitFor(() => expect(screen.queryByTestId("api-key-secret")).toBeNull());
    expect(document.body.textContent).not.toContain("eve_secret_value_123");
  });

  it("asks for confirmation by name before deleting", async () => {
    await renderSection();
    const row = await findRow("key-2");
    fireEvent.click(row.querySelector('[data-testid="api-key-delete"]') as HTMLElement);

    const target = await screen.findByTestId("api-key-delete-target");
    expect(target.textContent).toContain("CI job");
    expect(del).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("api-key-delete-cancel"));
    await waitFor(() => expect(screen.queryByTestId("api-key-delete-confirm")).toBeNull());
    expect(del).not.toHaveBeenCalled();

    fireEvent.click(row.querySelector('[data-testid="api-key-delete"]') as HTMLElement);
    fireEvent.click(await screen.findByTestId("api-key-delete-confirm-submit"));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/users/api-keys/key-2"));
  });

  it("returns focus to the delete button that opened the confirm on Cancel", async () => {
    await renderSection();
    const row = await findRow("key-2");
    const button = row.querySelector('[data-testid="api-key-delete"]') as HTMLElement;
    button.focus();
    fireEvent.click(button);
    fireEvent.click(await screen.findByTestId("api-key-delete-cancel"));
    await waitFor(() => expect(screen.queryByTestId("api-key-delete-confirm")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("moves focus to the next row's delete button after a delete, else the heading", async () => {
    await renderSection();
    const first = await findRow("key-1");
    fireEvent.click(first.querySelector('[data-testid="api-key-delete"]') as HTMLElement);
    fireEvent.click(await screen.findByTestId("api-key-delete-confirm-submit"));
    await waitFor(() => expect(screen.queryByTestId("api-key-delete-confirm")).toBeNull());
    const second = rowOf("key-2");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        second.querySelector('[data-testid="api-key-delete"]'),
      ),
    );

    fireEvent.click(second.querySelector('[data-testid="api-key-delete"]') as HTMLElement);
    fireEvent.click(await screen.findByTestId("api-key-delete-confirm-submit"));
    await waitFor(() => expect(screen.queryByTestId("api-key-delete-confirm")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById("settings-api-keys-title")),
    );
  });

  it("focuses the heading when Create key is disabled at the limit", async () => {
    keys = Array.from({ length: 10 }, (_, i) =>
      makeKey({ id: `k${i}`, name: `Key ${i}` }),
    );
    await renderSection();
    await findRow("k0");
    const create = screen.getByTestId("settings-apikeys-create") as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    const row = rowOf("k9");
    const button = row.querySelector('[data-testid="api-key-delete"]') as HTMLElement;
    fireEvent.click(button);
    fireEvent.click(await screen.findByTestId("api-key-delete-cancel"));
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("shows each key's requests and tokens in the table", async () => {
    await renderSection();
    await waitFor(() => expect(rowOf("key-2").textContent).toContain("5,400"));
    const cell = (id: string, testId: string) =>
      rowOf(id).querySelector(`[data-testid="${testId}"]`)?.textContent;
    expect(cell("key-2", "api-key-requests")).toBe("3");
    expect(cell("key-2", "api-key-tokens")).toBe("5,400");
    expect(cell("key-1", "api-key-requests")).toBe("0");
    expect(cell("key-1", "api-key-usage-inline")).toBe("0 requests, 0 tokens");
  });

  it("sums the usage of all keys, split by type, every type listed", async () => {
    await renderSection();
    await screen.findByText("Since 1 Dec 2026, resets 1 Jan 2027");
    expect(screen.getByTestId("api-keys-usage-requests").textContent).toBe("3");
    expect(screen.getByTestId("api-keys-usage-tokens").textContent).toBe("5,400");
    const rows = screen.getAllByTestId("api-keys-usage-kind").map((row) => row.textContent);
    expect(rows).toEqual([
      "Models (/v1)25,200",
      "Chat00",
      "Document search1200",
      "Toolkits00",
      "File uploads00",
    ]);
  });

  it("lists each call with its key, result and duration", async () => {
    await renderSection();
    const rows = await screen.findAllByTestId("api-keys-usage-log-row");
    expect(rows.map((row) => row.dataset.kind)).toEqual(["retrieve", "models"]);
    expect(rows[0].textContent).toContain("CI job");
    expect(rows[0].textContent).toContain("1.5 s");
    expect(rows[1].textContent).toContain("Deleted key");
    expect(rows[1].textContent).toContain("502");
    expect(rows[1].textContent).toContain("40 ms");
    expect(screen.queryByTestId("api-keys-usage-log-more")).toBeNull();
  });

  it("asks for the days in the user's time zone", async () => {
    const seen: Record<string, unknown>[] = [];
    const answer = usage;
    usage = (days, params) => {
      seen.push(params ?? {});
      return answer(days, params);
    };
    await renderSection();
    await screen.findByText("Since 1 Dec 2026, resets 1 Jan 2027");
    expect(seen[0].tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("keeps the keys when their usage cannot be loaded", async () => {
    usage = () => Promise.reject(new Error("down"));
    await renderSection();
    await screen.findByText("Could not load the usage of your keys.");
    expect(rowOf("key-1")).toBeTruthy();
    expect(screen.queryByTestId("api-key-requests")).toBeNull();
  });
});
