// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TokenUsageResponse } from "@/services/useTokenUsage";

const tokenUsage = vi.fn();
const messageStats = vi.fn();
const storageFlags = vi.hoisted(() => ({ on: false }));
const storageUsage = vi.hoisted(() => vi.fn());
const storageRecount = vi.hoisted(() => vi.fn());

vi.mock("@/utilities/features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utilities/features")>();
  return {
    ...actual,
    get STORAGE_QUOTA_ENABLED() {
      return storageFlags.on;
    },
  };
});
vi.mock("@/services/useStorageUsage", () => ({
  useStorageUsage: () => storageUsage(),
  useRecountStorageUsage: () => storageRecount(),
}));
vi.mock("./FreeUpSpace", () => ({
  FreeUpSpace: () => <div data-testid="settings-free-space" />,
}));
vi.mock("@/services/useTokenUsage", () => ({
  useTokenUsage: () => tokenUsage(),
}));
vi.mock("@/services/useGetUserMessageStats", () => ({
  useGetUserMessageStats: (enabled: boolean) => messageStats(enabled),
}));

import { UsageSection } from "./UsageSection";

const limited: TokenUsageResponse = {
  unlimited: false,
  rate_limit_group: "free",
  used_ratio: 0.2568,
  remaining_ratio: 0.7432,
  period_start: "2026-11-01T00:00:00",
  period_end: "2026-12-01T00:00:00",
};

const stats = {
  message_count: 214,
  input_characters: 1482310,
  output_characters: 389200,
  total_characters: 1871510,
  co2eq_kg: 0.0412,
  text: "",
};

const ok = (data: TokenUsageResponse) => ({
  data,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
});

const GIB = 1024 * 1024 * 1024;

const storageOk = (
  data: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  data,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  ...extra,
});

beforeEach(() => {
  storageFlags.on = false;
  storageRecount.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  });
  storageUsage.mockReturnValue(
    storageOk({
      unlimited: false,
      used_bytes: 0,
      max_bytes: 20 * GIB,
      remaining_bytes: 20 * GIB,
      used_ratio: 0,
    }),
  );
  tokenUsage.mockReturnValue(ok(limited));
  messageStats.mockImplementation((enabled: boolean) => ({
    data: enabled ? stats : undefined,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("UsageSection plan usage", () => {
  it("shows the share used, the share left and the reset date with a bar", () => {
    render(<UsageSection />);
    expect(screen.getByTestId("settings-usage-used").textContent).toBe("25%");
    expect(screen.getByText("of your plan used")).toBeTruthy();
    expect(screen.getByTestId("settings-usage-remaining").textContent).toBe(
      "75%"
    );
    expect(screen.queryByText(/tokens/)).toBeNull();
    expect(screen.getByTestId("settings-usage-reset").textContent).toMatch(
      /1 December 2026 UTC/
    );
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(screen.queryByTestId("settings-usage-unlimited")).toBeNull();
  });

  it("says Unlimited and draws no bar when the budget is unlimited", () => {
    tokenUsage.mockReturnValue(
      ok({
        ...limited,
        unlimited: true,
        used_ratio: null,
        remaining_ratio: null,
      })
    );
    render(<UsageSection />);
    expect(screen.getByTestId("settings-usage-unlimited").textContent).toBe(
      "Unlimited"
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByTestId("settings-usage-limit")).toBeNull();
    expect(screen.queryByTestId("settings-usage-remaining")).toBeNull();
  });
});

describe("UsageSection plan usage edges", () => {
  it("hides the period rows when the API returns no period", () => {
    tokenUsage.mockReturnValue(
      ok({
        ...limited,
        unlimited: true,
        used_ratio: null,
        remaining_ratio: null,
        period_start: null,
        period_end: null,
      })
    );
    render(<UsageSection />);
    expect(screen.queryByText("Period started")).toBeNull();
    expect(screen.queryByText("Resets")).toBeNull();
    expect(screen.queryByText("Not available")).toBeNull();
  });

  it("never rounds a nearly used budget up to full", () => {
    tokenUsage.mockReturnValue(
      ok({ ...limited, used_ratio: 0.995, remaining_ratio: 0.005 })
    );
    render(<UsageSection />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
      "99"
    );
    expect(screen.getByTestId("settings-usage-remaining").textContent).toBe("1%");
  });

  it("says Under 1% for a small real use", () => {
    tokenUsage.mockReturnValue(
      ok({ ...limited, used_ratio: 0.0024, remaining_ratio: 0.9976 })
    );
    render(<UsageSection />);
    expect(screen.getByTestId("settings-usage-used").textContent).toBe("Under 1%");
    // Not 100%: something is used, so the share left is under 100.
    expect(screen.getByTestId("settings-usage-remaining").textContent).toBe("99%");
  });
});

describe("UsageSection activity", () => {
  it("fetches the stats only after Calculate and shows grams below 1 kg", () => {
    const refetch = vi.fn();
    let loaded = false;
    messageStats.mockImplementation(() => ({
      data: loaded ? stats : undefined,
      isFetching: false,
      isError: false,
      refetch: () => {
        loaded = true;
        refetch();
      },
    }));
    const view = render(<UsageSection />);
    expect(screen.queryByTestId("settings-usage-co2eq")).toBeNull();

    fireEvent.click(screen.getByTestId("settings-usage-calculate"));
    expect(refetch).toHaveBeenCalledTimes(1);
    view.rerender(<UsageSection />);

    expect(screen.getByTestId("settings-usage-co2eq").textContent).toBe(
      "41.2 g"
    );
    expect(screen.getByText(/Estimate, not yet verified/)).toBeTruthy();
  });

  it("shows cached totals on arrival, with the button reading Recalculate", () => {
    messageStats.mockImplementation(() => ({
      data: stats,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }));
    render(<UsageSection />);
    expect(screen.getByTestId("settings-usage-co2eq")).toBeTruthy();
    expect(screen.getByTestId("settings-usage-calculate").textContent).toBe(
      "Recalculate"
    );
  });

  it("formats a small footprint in grams and a large one in kilograms", () => {
    messageStats.mockImplementation(() => ({
      data: { ...stats, co2eq_kg: 0.0035 },
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }));
    const view = render(<UsageSection />);
    expect(screen.getByTestId("settings-usage-co2eq").textContent).toBe(
      "3.5 g"
    );
    messageStats.mockImplementation(() => ({
      data: { ...stats, co2eq_kg: 12.346 },
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }));
    view.rerender(<UsageSection />);
    expect(screen.getByTestId("settings-usage-co2eq").textContent).toBe(
      "12.35 kg"
    );
  });
});

describe("UsageSection storage", () => {
  beforeEach(() => {
    storageFlags.on = true;
  });

  it("shows used, limit, remaining and the bar", () => {
    storageUsage.mockReturnValue(
      storageOk({
        unlimited: false,
        used_bytes: 5 * GIB,
        max_bytes: 20 * GIB,
        remaining_bytes: 15 * GIB,
        used_ratio: 0.25,
      }),
    );
    render(<UsageSection />);
    expect(screen.getByTestId("settings-storage-used").textContent).toBe(
      "5.0 GB",
    );
    expect(screen.getByTestId("settings-storage-limit").textContent).toBe(
      "20 GB",
    );
    expect(screen.getByTestId("settings-storage-remaining").textContent).toBe(
      "15 GB",
    );
    expect(
      screen.getByTestId("settings-storage-bar").getAttribute("aria-valuenow"),
    ).toBe("25");
    expect(screen.getByText(/your storage/)).toBeTruthy();
    expect(screen.getByTestId("settings-storage-recount").textContent).toBe(
      "Recalculate",
    );
  });

  it("offers to free up space in the storage panel", () => {
    render(<UsageSection />);
    expect(screen.getByTestId("settings-free-space")).toBeTruthy();
  });

  it("recounts storage from the button", () => {
    const mutate = vi.fn();
    storageRecount.mockReturnValue({ mutate, isPending: false, isError: false });
    render(<UsageSection />);
    fireEvent.click(screen.getByTestId("settings-storage-recount"));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("shows a few files in MB, never as 0 GB, and says Under 1%", () => {
    storageUsage.mockReturnValue(
      storageOk({
        unlimited: false,
        used_bytes: 2 * 1024 * 1024,
        max_bytes: 20 * GIB,
        remaining_bytes: 20 * GIB - 2 * 1024 * 1024,
        used_ratio: 0.0001,
      }),
    );
    render(<UsageSection />);
    expect(screen.getByTestId("settings-storage-used").textContent).toBe(
      "2.0 MB",
    );
    expect(screen.getByText("Under 1%")).toBeTruthy();
  });

  it("says Unlimited and draws no storage bar when the plan has no cap", () => {
    storageUsage.mockReturnValue(
      storageOk({
        unlimited: true,
        used_bytes: 512 * 1024,
        max_bytes: null,
        remaining_bytes: null,
        used_ratio: null,
      }),
    );
    render(<UsageSection />);
    expect(screen.getByTestId("settings-storage-unlimited").textContent).toBe(
      "Unlimited",
    );
    expect(screen.getByTestId("settings-storage-used").textContent).toBe(
      "512 KB",
    );
    expect(screen.queryByTestId("settings-storage-bar")).toBeNull();
  });

  it("offers a retry when storage usage fails to load", () => {
    const refetch = vi.fn();
    storageUsage.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    });
    render(<UsageSection />);
    expect(screen.getByText("Could not load your storage usage.")).toBeTruthy();
    fireEvent.click(screen.getByTestId("settings-storage-retry"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("hides the panel when the flag is off", () => {
    storageFlags.on = false;
    render(<UsageSection />);
    expect(screen.queryByRole("heading", { name: "Storage" })).toBeNull();
    expect(screen.queryByText(/your storage/)).toBeNull();
    expect(screen.queryByTestId("settings-free-space")).toBeNull();
  });
});
