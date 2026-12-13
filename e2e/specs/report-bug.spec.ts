import { flagOrEnvOn, ReportBugDialog } from "../pages";
import { canWrite, expect, test } from "../fixtures";
import { QUESTION } from "./conversation";

/**
 * "Report a bug" from an answer (FEATURE_REPORT_BUG on, backend `POST /bug-reports`): the dialog
 * sends the description with the conversation and message of that answer, and the backend stores
 * them with a server side snapshot of the conversation.
 *
 * The description starts with `[e2e]`, which tells the bug tracker not to open a task for it.
 * The report is the user's own and there is no delete route: it stays, one row per run.
 *
 * With FEATURE_BUG_REPORT_RATE_LIMIT on, a user may file 5 reports an hour and the suite runs with
 * one test user, retries included. The sixth answers 429 `bug_report_rate_limited`: the spec then
 * checks the message the dialog shows and ends as skipped, since nothing was filed to read back.
 * Any other status fails.
 */

type Created = { id: string; created_at: string };

type StoredReport = {
  id: string;
  description: string;
  context: { conversation_id?: string | null; message_id?: string | null };
  conversation: { id?: string; messages?: { id?: string }[] } | null;
};

/** The `detail.code` of the 429 the backend answers past BUG_REPORT_MAX_PER_HOUR (5 an hour per user). */
const RATE_LIMITED = "bug_report_rate_limited";

// Staging reads replicas: a read right after a write can still answer 404.
const READ_BACK = { timeout: 15_000 };

test.describe("report a bug @dev", () => {
  test("a report filed from an answer is stored with its conversation and message", async ({
    chat,
    api,
    authedPage: page,
    baseURL,
  }, testInfo) => {
    // The API fixture refuses writes on a production host, and the project name alone does not
    // say where an E2E_TARGET points.
    test.skip(
      !canWrite(new URL(baseURL as string).origin, testInfo.project.name),
      "a bug report is a write: not on a production target",
    );
    // The Vite dev server (local) serves no config: there E2E_REPORT_BUG=true decides.
    test.skip(
      !flagOrEnvOn(await chat.servedConfig(), "FEATURE_REPORT_BUG", false),
      "FEATURE_REPORT_BUG is off in the served config",
    );
    const dialog = new ReportBugDialog(page, chat);
    const description = `[e2e] report bug spec ${Date.now().toString(36)}`;

    await chat.newChat();
    await chat.composer.send(QUESTION);
    const conversationId = await chat.waitForConversationId();
    await chat.composer.waitIdle();
    expect((await chat.messages.lastAnswerText()).length).toBeGreaterThan(0);
    // The report names this answer: its button stays disabled until the server id is there.
    const messageId = await chat.messages.waitForPersistedId();

    await dialog.open();
    const response = await dialog.send(description);
    if (response.status() === 429) {
      const body = (await response.json().catch(() => null)) as {
        detail?: unknown;
        code?: unknown;
      } | null;
      const detail = body?.detail;
      const code =
        detail && typeof detail === "object" && !Array.isArray(detail)
          ? (detail as { code?: unknown }).code
          : body?.code;
      if (code === RATE_LIMITED) {
        await expect(dialog.error).toContainText("bug reports in the last hour");
        test.skip(true, "the bug report limit of 5 per user and hour is reached: nothing was filed");
      }
    }
    expect(response.status(), await response.text()).toBe(201);
    const created = (await response.json()) as Created;
    expect(created.id).toMatch(/^[0-9a-f]{24}$/);

    // The success path of the UI: the dialog closes and the toast confirms.
    await expect(dialog.root).toBeHidden();
    await expect(dialog.sentToast).toBeVisible();

    // Persisted state, read back through the API as the author.
    let stored: StoredReport | undefined;
    await expect
      .poll(
        async () => {
          const read = await api.get<StoredReport>(`/bug-reports/${created.id}`);
          stored = read.status === 200 ? read.body : undefined;
          return read.status;
        },
        READ_BACK,
      )
      .toBe(200);
    const report = stored as StoredReport;
    expect(report.id).toBe(created.id);
    expect(report.description).toBe(description);
    expect(report.context.conversation_id).toBe(conversationId);
    expect(report.context.message_id).toBe(messageId);

    // The snapshot is read server side from the conversation the report names.
    expect(report.conversation?.id).toBe(conversationId);
    const snapshotIds = (report.conversation?.messages ?? []).map((message) => message.id);
    expect(snapshotIds.length).toBeGreaterThanOrEqual(1);
    expect(snapshotIds).toContain(messageId);
  });
});
