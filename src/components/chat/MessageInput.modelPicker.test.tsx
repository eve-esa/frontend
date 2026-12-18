// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { blankBuildTimeEnv } from "@/test-utils/runtimeConfigStub";
import type { TokenUsageResponse } from "@/services/useTokenUsage";
import type { ModelListResponse } from "@/types";
import { LOCAL_STORAGE_MODEL_SELECTION } from "@/utilities/localStorage";
import type { ConfigKey } from "@/utilities/runtimeConfig";

/**
 * The model picker's last entry points users to where they add their own
 * model: Settings, Models (or the custom models dialog with the Settings page
 * off). It is never stored as the selected model.
 */

vi.setConfig({ testTimeout: 60_000 });

const mocks = vi.hoisted(() => ({
  models: undefined as ModelListResponse | undefined,
  tokenUsage: undefined as TokenUsageResponse | undefined,
  dialogOpen: vi.fn(),
}));

vi.mock("@/services/axios", () => ({ default: {}, handleResponseError: vi.fn() }));
vi.mock("@/services/streaming", () => ({ abortCurrentStream: vi.fn() }));
vi.mock("@/services/stopConversation", () => ({ stopConversation: vi.fn() }));
vi.mock("./CustomModelsDialog", () => ({
  CustomModelsDialog: ({ isOpen }: { isOpen: boolean }) => {
    if (isOpen) mocks.dialogOpen();
    return null;
  },
}));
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
vi.mock("@/services/useListModels", () => ({
  useListModels: () => ({ data: mocks.models }),
}));
vi.mock("@/services/useTokenUsage", () => ({
  useTokenUsage: () => ({ data: mocks.tokenUsage }),
}));

const PLATFORM = [
  { id: "eve-instruct", llm_type: "main", display_name: "EVE-Instruct" },
  { id: "mistral-small-latest", llm_type: "fallback", display_name: "Mistral Small" },
];
const CUSTOM = [{ id: "cm1", display_name: "Claude Opus 4", model_name: "claude-opus-4-1" }];

beforeAll(() => {
  // Radix Select reads these on open; jsdom has none of them.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { __EVE_CONFIG__?: unknown }).__EVE_CONFIG__;
  mocks.dialogOpen.mockClear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const mount = async (
  flags: Partial<Record<ConfigKey, string>>,
  custom: { id: string; display_name: string; model_name: string }[] = [],
  { platform = PLATFORM, stored = null }: { platform?: unknown[]; stored?: string | null } = {},
) => {
  blankBuildTimeEnv();
  (window as unknown as { __EVE_CONFIG__: unknown }).__EVE_CONFIG__ = flags;
  mocks.models = { platform, custom } as unknown as ModelListResponse;
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (key === LOCAL_STORAGE_MODEL_SELECTION ? stored : null),
    setItem,
    removeItem: vi.fn(),
  });
  const { MessageInput } = await import("./MessageInput");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<MessageInput variant="secondary" isLoading={false} />} />
          <Route path="/settings/:section" element={<p data-testid="settings-page" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { setItem };
};

const openPicker = () => {
  fireEvent.keyDown(screen.getByTestId("composer-model-picker"), { key: "Enter" });
  return screen.getByTestId("composer-model-picker-menu");
};

const choose = (testId: string) => {
  const item = screen.getByTestId(testId);
  fireEvent.keyDown(item, { key: "Enter" });
};

describe("the model picker's way to add your own model", () => {
  it("offers to add one when the user has none", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" });
    const menu = openPicker();

    const entry = screen.getByTestId("composer-model-picker-manage");
    expect(entry.textContent).toBe("Add your own model");
    // The last entry, after the models.
    const items = [...menu.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    expect(items).toEqual(["EVE-Instruct", "Mistral Small", "Add your own model"]);
  });

  it("offers to manage them once the user has one", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" }, CUSTOM);
    openPicker();

    expect(screen.getByTestId("composer-model-picker-manage").textContent).toBe("Manage your models");
  });

  it("opens Settings, Models and keeps the selected model", async () => {
    const { setItem } = await mount({ FEATURE_SETTINGS_PAGE: "true" });
    openPicker();
    choose("composer-model-picker-manage");

    expect(await screen.findByTestId("settings-page")).toBeTruthy();
    expect(setItem).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining("manage-models"));
  });

  it("opens the custom models dialog with the Settings page off", async () => {
    const { setItem } = await mount({ FEATURE_SETTINGS_PAGE: "false" });
    openPicker();
    choose("composer-model-picker-manage");

    expect(mocks.dialogOpen).toHaveBeenCalled();
    expect(screen.queryByTestId("settings-page")).toBeNull();
    expect(setItem).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining("manage-models"));
    expect(screen.getByTestId("composer-model-picker").textContent).not.toContain("Add your own model");
  });

  it("is not there with custom models off", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true", FEATURE_CUSTOM_MODELS: "false" });
    openPicker();

    expect(screen.queryByTestId("composer-model-picker-manage")).toBeNull();
  });
});

describe("the model picker groups", () => {
  it("labels the built-in models and hides the custom group without custom models", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" });
    openPicker();

    const eve = screen.getByTestId("composer-model-picker-group-eve");
    expect(eve.getAttribute("role")).toBe("group");
    expect(eve.textContent).toContain("EVE models");
    expect(eve.textContent).toContain("EVE-Instruct");
    expect(screen.queryByTestId("composer-model-picker-group-custom")).toBeNull();
  });

  it("lists custom models under Your API keys with the model name on a second line", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" }, CUSTOM);
    const menu = openPicker();

    const custom = screen.getByTestId("composer-model-picker-group-custom");
    expect(custom.getAttribute("role")).toBe("group");
    expect(custom.textContent).toContain("Your API keys");
    const item = custom.querySelector('[role="option"]') as HTMLElement;
    const description = item.querySelector('[data-slot="select-item-description"]');
    expect(item.textContent).toContain("Claude Opus 4");
    expect(description?.textContent).toBe("claude-opus-4-1");
    // The line is the option's accessible description, not only visible text.
    expect(description?.id).toBeTruthy();
    expect(item.getAttribute("aria-describedby")).toBe(description?.id);
    // The first line is Radix's ItemText span: it must carry an id for the size class below.
    expect(item.querySelector("span[id]")).not.toBeNull();
    // The first line keeps the built-in item text size.
    expect(item.className).toContain("[&>span[id]]:text-md");
    expect(screen.getByTestId("composer-model-picker-manage").className).not.toContain("[&>span[id]]:text-md");
    // Built-in models stay in their own group.
    expect(screen.getByTestId("composer-model-picker-group-eve").textContent).not.toContain("Claude Opus 4");
    // The entry is still the last option.
    const options = [...menu.querySelectorAll('[role="option"]')];
    expect(options[options.length - 1]).toBe(screen.getByTestId("composer-model-picker-manage"));
  });

  it("shows only the model name in the trigger for a custom model", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" }, CUSTOM);
    openPicker();
    const option = screen
      .getByTestId("composer-model-picker-group-custom")
      .querySelector('[role="option"]') as HTMLElement;
    fireEvent.keyDown(option, { key: "Enter" });

    const trigger = screen.getByTestId("composer-model-picker");
    expect(trigger.textContent).toContain("Claude Opus 4");
    expect(trigger.textContent).not.toContain("claude-opus-4-1");
  });
});

describe("a model the health check finds down", () => {
  const down = PLATFORM.map((model) =>
    model.id === "mistral-small-latest" ? { ...model, available: false } : model,
  );

  it("is greyed out with a hint and cannot be chosen", async () => {
    await mount({ FEATURE_SETTINGS_PAGE: "true" }, [], { platform: down });
    openPicker();
    const item = [
      ...screen.getByTestId("composer-model-picker-group-eve").querySelectorAll('[role="option"]'),
    ].find((el) => el.textContent?.includes("Mistral Small")) as HTMLElement;
    expect(item.hasAttribute("data-disabled")).toBe(true);
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain("Temporarily unavailable");
  });

  it("shows the fallback while down, without overwriting the stored choice", async () => {
    const { setItem } = await mount({ FEATURE_SETTINGS_PAGE: "true" }, [], {
      platform: down,
      stored: JSON.stringify({ type: "platform", id: "mistral-small-latest" }),
    });
    expect(screen.getByTestId("composer-model-picker").textContent).toContain("EVE-Instruct");
    expect(setItem).not.toHaveBeenCalledWith("model_selection", expect.anything());
  });
});

describe("the token wheel", () => {
  const usage: TokenUsageResponse = {
    unlimited: false,
    rate_limit_group: "free",
    used_tokens: 250,
    max_tokens: 1000,
    remaining_tokens: 750,
    used_ratio: 0.25,
    remaining_ratio: 0.75,
    period_start: null,
    period_end: null,
  };

  const hoverWheel = async () => {
    const wheel = screen.getByTestId("composer-token-usage");
    fireEvent.pointerMove(wheel, { pointerType: "mouse" });
    return { wheel, tooltip: (await screen.findByRole("tooltip")).textContent };
  };

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    mocks.tokenUsage = usage;
  });

  afterEach(() => {
    mocks.tokenUsage = undefined;
  });

  it("says an external provider is used, with no usage, for the user's own model", async () => {
    await mount({}, CUSTOM, { stored: JSON.stringify({ type: "custom", id: "cm1" }) });
    const { wheel, tooltip } = await hoverWheel();

    expect(tooltip).toContain("Using external LLM provider");
    expect(tooltip).not.toContain("tokens used");
    expect(wheel.getAttribute("aria-label")).toBe("Using external LLM provider");
    expect(wheel.querySelectorAll("circle")).toHaveLength(1);
  });

  it("shows the token budget for a platform model", async () => {
    await mount({}, CUSTOM, { stored: JSON.stringify({ type: "platform", id: "eve-instruct" }) });
    const { wheel, tooltip } = await hoverWheel();

    expect(tooltip).toContain("tokens used");
    expect(wheel.querySelectorAll("circle")).toHaveLength(2);
  });
});
