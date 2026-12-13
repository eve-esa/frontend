import { expect, type Locator, type Page, type Response } from "@playwright/test";
import type { ChatPage } from "./ChatPage";

/** The "Report a bug" dialog the footer button under an answer opens (FEATURE_REPORT_BUG on). */
export class ReportBugDialog {
  readonly root: Locator;
  readonly description: Locator;
  readonly sendButton: Locator;
  /** Why the last send failed, shown above the buttons. */
  readonly error: Locator;
  /** The toast that confirms the report was sent, on screen for about three seconds. */
  readonly sentToast: Locator;

  constructor(
    private readonly page: Page,
    private readonly chat: ChatPage,
  ) {
    this.root = page.getByTestId("report-bug-dialog");
    this.description = page.getByTestId("report-bug-description");
    this.sendButton = page.getByTestId("report-bug-send");
    this.error = page.getByTestId("report-bug-error");
    this.sentToast = page.getByTestId("report-bug-sent");
  }

  /** The footer button of the last turn: disabled until the turn carries its server id. */
  get footerButton(): Locator {
    return this.chat.messages.last.getByTestId("message-report-bug-button");
  }

  /** Opens the dialog from the footer of the last turn. */
  async open(): Promise<void> {
    await expect(this.footerButton).toBeEnabled();
    await this.footerButton.click();
    await expect(this.root).toBeVisible();
  }

  /**
   * Types the description, sends it and returns the `POST /bug-reports` response. Send stays
   * disabled until the text passes the form schema, so an enabled button proves the fill took.
   */
  async send(text: string): Promise<Response> {
    await this.description.fill(text);
    await expect(this.sendButton).toBeEnabled();
    const posted = this.page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname.endsWith("/bug-reports"),
    );
    await this.sendButton.click();
    return posted;
  }
}
