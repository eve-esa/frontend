import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ browser: false }));

vi.mock("@/utilities/features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utilities/features")>()),
  get TOOLKITS_BROWSER_ENABLED() {
    return flags.browser;
  },
}));

vi.mock("@/services/useGetMcpServers", () => ({
  useGetMcpServers: () => ({
    data: {
      pages: [{ data: [{ name: "eve_retrieval", enabled: true }] }],
    },
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/components/onboarding/TourContext", () => ({
  useTour: () => ({ isRunning: false }),
}));

vi.mock("./DynamicSidebarProvider", () => ({
  useSidebar: () => ({
    openDynamicSidebar: () => undefined,
    content: null,
    isOpenDynamicSidebar: false,
  }),
}));

vi.mock("@/components/ui/Menubar", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Item = ({
    children,
    ...props
  }: { children?: ReactNode } & Record<string, unknown>) => (
    <button type="button" {...props}>
      {children}
    </button>
  );
  return {
    Menubar: Pass,
    MenubarMenu: Pass,
    MenubarTrigger: Pass,
    MenubarContent: Pass,
    MenubarItem: Item,
  };
});

describe("Toolkits menu", () => {
  afterEach(() => {
    flags.browser = false;
  });

  it("opens the shared toolkits panel", async () => {
    const { ToolkitsMenuBar } = await import("./ToolkitsMenuBar");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ToolkitsMenuBar isOpen={true} />
      </MemoryRouter>,
    );

    expect(html).toContain("Shared toolkits");
    expect(html).toContain('data-testid="sidebar-toolkits-shared"');
    expect(html).not.toContain('data-testid="sidebar-toolkits-skills"');
    expect(html).not.toContain("Plugins");
  });

  it("is one entry to the page, with no shared toolkits, when the page is on", async () => {
    flags.browser = true;
    const { ToolkitsMenuBar } = await import("./ToolkitsMenuBar");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ToolkitsMenuBar isOpen={true} />
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="sidebar-toolkits"');
    expect(html).toContain("Plugins");
    expect(html).not.toContain("Shared toolkits");
    expect(html).not.toContain("Browse all toolkits");
  });
});
