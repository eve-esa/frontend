// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankBuildTimeEnv } from "@/test-utils/runtimeConfigStub";

const server = (name: string, description: string) => ({
  id: `id-${name}`,
  name,
  description,
  provider: "local",
  enabled: true,
  attribution: null,
});

const TOOLS: Record<string, { name: string; description: string }[]> = {
  "id-eve_retrieval": [{ name: "retrieve", description: "Search the knowledge base" }],
  "id-effis": [{ name: "get_effis_burnt_areas", description: "Burnt area polygons" }],
  "id-geocode": [{ name: "geocode_place", description: "Place name to bounding box" }],
};

vi.mock("@/services/useGetMcpServers", () => ({
  useGetMcpServers: () => ({
    data: {
      pages: [
        {
          data: [
            server("eve_retrieval", "EVE knowledge base"),
            server("effis", "European wildfire analysis"),
            server("geocode", "Geocoding"),
          ],
          meta: {},
        },
      ],
    },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: () => undefined,
  }),
}));

const skill = (name: string, description: string, requires: string[], enabled = true) => ({
  id: `skill-${name}`,
  timestamp: "",
  name,
  description,
  enabled,
  requires_mcp_servers: requires,
  files: [{ path: "SKILL.md", size: 100 }],
  created_at: "",
  updated_at: "",
  deleted_at: null,
});

vi.mock("@/services/useGetSkills", () => ({
  useGetSkills: () => ({
    data: {
      pages: [
        {
          data: [
            skill("example-report", "Write a wildfire report", ["effis", "geocode"]),
            skill("example-brief", "Summarise drought conditions", ["climate_risk"]),
            skill("old-skill", "Switched off by an operator", [], false),
          ],
          meta: {},
        },
      ],
    },
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: () => undefined,
  }),
}));

vi.mock("@/services/useGetSubagents", () => ({
  useGetSubagents: () => ({
    data: [{ name: "general-purpose", description: "Researches complex questions" }],
  }),
}));

vi.mock("@/services/axios", () => ({
  default: {
    get: (url: string) => {
      const id = url.split("/").pop()!;
      return Promise.resolve({ data: { id, tools: TOOLS[id] ?? [], tools_error: null } });
    },
  },
}));

vi.setConfig({ testTimeout: 20_000 });

const renderBrowser = async () => {
  // jsdom keeps its own window (the dialog needs it), so the config goes on it
  // rather than through stubRuntimeConfig, which swaps window for a plain object.
  blankBuildTimeEnv();
  (window as unknown as { __EVE_CONFIG__: object }).__EVE_CONFIG__ = {
    FEATURE_TOOLKITS: "true",
    FEATURE_TOOLKITS_BROWSER: "true",
  };
  const { ToolkitsBrowser } = await import("./ToolkitsBrowser");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToolkitsBrowser open onOpenChange={() => undefined} />
    </QueryClientProvider>
  );
  // Let the per-toolkit tool queries resolve.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
};

const cardNames = () =>
  screen
    .queryAllByTestId("toolkits-browser-card")
    .map((card) => card.querySelector("h3")?.textContent);

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("ToolkitsBrowser", () => {
  it("shows every toolkit as a card with its tools", async () => {
    await renderBrowser();
    expect(cardNames()).toEqual(["eve_retrieval", "effis", "geocode"]);
    expect(screen.getByText("get_effis_burnt_areas")).toBeTruthy();
  });

  it("finds a toolkit by the name of one of its tools", async () => {
    await renderBrowser();
    fireEvent.change(screen.getByTestId("toolkits-browser-search"), {
      target: { value: "bounding box" },
    });
    expect(cardNames()).toEqual(["geocode"]);
  });

  it("writes the switch to the same storage the side panel and the send path read", async () => {
    await renderBrowser();
    const { getSelectedMcpServerNames } = await import("@/utilities/mcpServers");
    expect(getSelectedMcpServerNames()).toEqual(["eve_retrieval"]);

    fireEvent.click(screen.getByTestId("toolkits-browser-switch-effis"));
    expect(getSelectedMcpServerNames()).toEqual(["eve_retrieval", "effis"]);

    fireEvent.click(screen.getByRole("tab", { name: /On/ }));
    expect(cardNames()).toEqual(["eve_retrieval", "effis"]);
  });

  it("enables and disables every toolkit shown at once", async () => {
    await renderBrowser();
    const { getSelectedMcpServerNames } = await import("@/utilities/mcpServers");

    fireEvent.click(screen.getByTestId("toolkits-browser-enable-all"));
    expect(getSelectedMcpServerNames()).toEqual(["eve_retrieval", "effis", "geocode"]);

    // With a search, the buttons act on the matching toolkits only.
    fireEvent.change(screen.getByTestId("toolkits-browser-search"), {
      target: { value: "bounding box" },
    });
    expect(screen.getByTestId("toolkits-browser-disable-all").textContent).toBe(
      "Disable 1 shown"
    );
    fireEvent.click(screen.getByTestId("toolkits-browser-disable-all"));
    expect(getSelectedMcpServerNames()).toEqual(["eve_retrieval", "effis"]);
  });

  it("greys out the switches in auto mode and keeps the user's choice", async () => {
    await renderBrowser();
    const { getSelectedMcpServerNames, isMcpAutoMode } = await import(
      "@/utilities/mcpServers"
    );
    const before = getSelectedMcpServerNames();

    fireEvent.click(screen.getByTestId("toolkits-browser-auto"));
    expect(isMcpAutoMode()).toBe(true);
    expect(screen.getByTestId("toolkits-browser-auto-note")).toBeTruthy();
    expect(
      (screen.getByTestId("toolkits-browser-switch-geocode") as HTMLButtonElement).disabled
    ).toBe(true);
    expect(
      (screen.getByTestId("toolkits-browser-enable-all") as HTMLButtonElement).disabled
    ).toBe(true);
    expect(getSelectedMcpServerNames()).toEqual(before);

    fireEvent.click(screen.getByTestId("toolkits-browser-auto"));
    expect(isMcpAutoMode()).toBe(false);
    expect(
      (screen.getByTestId("toolkits-browser-switch-geocode") as HTMLButtonElement).disabled
    ).toBe(false);
  });

  it("explains Auto in a tooltip", async () => {
    // jsdom has no ResizeObserver, which the tooltip uses to place itself.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      }
    );
    await renderBrowser();
    fireEvent.focus(screen.getByTestId("toolkits-browser-auto"));
    expect((await screen.findByRole("tooltip")).textContent).toContain("EVE picks the toolkits");
  });

  it("lists skills and subagents beside toolkits and filters by type", async () => {
    await renderBrowser();
    expect(screen.getAllByTestId("toolkits-browser-skill-card")).toHaveLength(2);
    expect(screen.getAllByTestId("toolkits-browser-subagent-card")).toHaveLength(1);

    fireEvent.click(screen.getByTestId("toolkits-browser-kind-skills"));
    expect(screen.queryAllByTestId("toolkits-browser-card")).toHaveLength(0);
    expect(screen.getAllByTestId("toolkits-browser-skill-card")).toHaveLength(2);
    expect(screen.queryAllByTestId("toolkits-browser-subagent-card")).toHaveLength(0);

    // A search reaches the toolkits a skill uses.
    fireEvent.change(screen.getByTestId("toolkits-browser-search"), {
      target: { value: "climate_risk" },
    });
    expect(screen.getAllByTestId("toolkits-browser-skill-card")).toHaveLength(1);

    fireEvent.click(screen.getByTestId("toolkits-browser-skill-switch-example-brief"));
    const { getSelectedSkillNames } = await import("@/utilities/skills");
    expect(getSelectedSkillNames()).toEqual(["example-brief"]);
  });

  it("greys out skills in auto mode too", async () => {
    await renderBrowser();
    fireEvent.click(screen.getByTestId("toolkits-browser-auto"));
    expect(
      (screen.getByTestId("toolkits-browser-skill-switch-example-report") as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });
});
