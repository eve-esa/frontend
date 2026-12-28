import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The toolkits sidebar entry and what it opens: the Plugins page with
 * FEATURE_TOOLKITS_BROWSER on, otherwise the Shared toolkits panel.
 */
export class ToolkitsPanel {
  readonly entry: Locator;
  readonly sharedItem: Locator;
  readonly root: Locator;
  readonly tools: Locator;
  readonly names: Locator;
  readonly page: Locator;
  readonly pageNames: Locator;

  constructor(page: Page) {
    this.entry = page.getByTestId("sidebar-toolkits");
    this.sharedItem = page.getByTestId("sidebar-toolkits-shared");
    this.root = page.getByTestId("toolkits-panel");
    this.tools = this.root.getByTestId("toolkits-tools");
    this.names = this.root.getByTestId("toolkit-item").getByTestId("toolkit-name");
    this.page = page.getByTestId("toolkits-browser");
    this.pageNames = this.page.getByTestId("toolkits-browser-card-name");
  }

  async open(): Promise<void> {
    await this.entry.click();
    await expect(this.page.or(this.sharedItem)).toBeVisible();
    if (await this.page.isVisible()) return;
    await this.sharedItem.click();
    await expect(this.root).toBeVisible();
  }

  /** Toolkit names the page or panel lists, once at least one has rendered. */
  async listedNames(): Promise<string[]> {
    if (await this.page.isVisible()) {
      await expect(this.pageNames.first()).toBeVisible();
      return (await this.pageNames.allInnerTexts()).map((name) => name.trim());
    }
    // Tools starts closed. A second call must not click it shut again.
    if ((await this.tools.getAttribute("aria-expanded")) !== "true") {
      await this.tools.click();
    }
    await expect(this.names.first()).toBeVisible();
    return (await this.names.allInnerTexts()).map((name) => name.trim());
  }
}
