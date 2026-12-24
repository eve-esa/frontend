import { flagOrEnvOn } from "../pages";
import { expect, test } from "../fixtures";
import { textPdf } from "../fixtures/pdf";

/**
 * A PDF attached in chat becomes a document of the conversation, parsed in the background
 * (document-parser), and the question waits for it (frontend#231). Needs the frontend flag and,
 * on the backend, FEATURE_CONVERSATION_DOCUMENTS and FEATURE_BACKGROUND_INGEST with the parser.
 * With FEATURE_DOCUMENT_DRAFTS on, the parse starts when the file is attached, before Send.
 */

const FACT = "The Thuringian test glacier lost 4.7 metres of ice in the 2025 melt season.";
const QUESTION = "According to the attached document, how much ice did the Thuringian test glacier lose?";

const pdf = () => textPdf("glacier-note.pdf", ["Field note", FACT]);

type ConversationDocument = { document_id: string; name: string; status: string | null };

/** Seconds in a steps header: "Worked for 1m 32s, 5 steps" -> 92. */
const workedForS = (header: string): number => {
  const match = /Worked for (?:(\d+)m )?(\d+)s/.exec(header);
  expect(match, `no "Worked for" time in: ${header}`).not.toBeNull();
  return Number(match?.[1] ?? 0) * 60 + Number(match?.[2]);
};

test.describe("conversation documents @dev", () => {
  let drafts = false;

  test.beforeEach(async ({ chat }) => {
    // The Vite dev server (local) serves no config: there E2E_CONVERSATION_DOCUMENTS=true decides.
    test.skip(
      !flagOrEnvOn(await chat.servedConfig(), "FEATURE_CONVERSATION_DOCUMENTS", false),
      "FEATURE_CONVERSATION_DOCUMENTS is off in the served config",
    );
    // Local: E2E_DOCUMENT_DRAFTS=true, as above.
    drafts = flagOrEnvOn(await chat.servedConfig(), "FEATURE_DOCUMENT_DRAFTS", false);
  });

  test("a staged PDF is parsed, the question waits for it and is answered from it", async ({ chat, api }) => {
    // Upload, a background parse (a cold Lambda can take a minute) and an answer.
    test.setTimeout(420_000);
    await chat.newChat();
    await chat.composer.attachInput.setInputFiles(pdf());
    const staged = chat.page.getByTestId("staged-document");
    await expect(staged).toHaveCount(1);
    await expect(staged).toContainText("glacier-note.pdf");
    if (drafts) {
      // Parsed in the composer, before anything is sent.
      await expect(staged).toHaveAttribute("data-stage", "ready", { timeout: 180_000 });
      await expect(staged.getByTestId("draft-status")).toHaveText("Parsing completed · 1 page");
    }

    const sentTurn = chat.page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        /\/stream-generate-agentic$|\/stream_messages$/.test(new URL(request.url()).pathname),
      { timeout: 360_000 },
    );
    await chat.composer.send(QUESTION);
    const conversationId = await chat.waitForConversationId();

    // The turn leaves only once the document is ready, and names it.
    const payload = (await sentTurn).postDataJSON() as { document_ids?: string[] };
    expect(payload.document_ids ?? [], "the turn did not name the document").toHaveLength(1);
    await chat.composer.waitIdle();

    const { status, body } = await api.get<{ documents?: ConversationDocument[] }>(
      `/conversations/${conversationId}/documents`,
    );
    expect(status).toBe(200);
    const documents = body.documents ?? [];
    expect(documents.map((d) => [d.name, d.status])).toEqual([["glacier-note.pdf", "ready"]]);
    expect(documents[0].document_id).toBe(payload.document_ids?.[0]);

    expect(await chat.messages.lastAnswerText()).toMatch(/4\.7/);
  });

  test("Stop while the document is read sends nothing and keeps the question", async ({ chat, api }) => {
    test.setTimeout(240_000);
    await chat.newChat();
    if (drafts) {
      // One page is parsed in about a second: keep the draft unfinished, so Stop finds it being read.
      await chat.page.route(/\/document-drafts\/[^/]+$/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        await route.fulfill({ json: { stage: "extract", done: 0, total: 1 } });
      });
    }
    const upload = chat.page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        (drafts ? /\/document-drafts$/ : /\/conversations\/[^/]+\/documents$/).test(new URL(response.url()).pathname),
      { timeout: 120_000 },
    );
    await chat.composer.attachInput.setInputFiles(pdf());
    await chat.composer.send(QUESTION);
    const uploaded = (await (await upload).json()) as { job_id?: string };
    test.skip(!drafts && !uploaded.job_id, "the backend parsed the upload inline (FEATURE_BACKGROUND_INGEST off): nothing to wait for");
    const conversationId = await chat.waitForConversationId();

    // The parse in progress: a step in the steps block ("Reading …", or the stage of a draft), or
    // the line under the message when the block is off (FEATURE_AGENT_STEPS).
    const reading = chat.page
      .locator('[data-testid="agent-step"][data-kind="document"]', {
        hasText: drafts ? "Inspecting PDF metadata and text content · glacier-note.pdf" : "Reading glacier-note.pdf",
      })
      .or(chat.page.getByTestId("message-reading-documents"));
    await expect(reading.first()).toBeVisible({ timeout: 60_000 });
    await chat.composer.stopButton.click();

    await expect(reading).toHaveCount(0, { timeout: 30_000 });
    await expect(chat.composer.input).toHaveValue(new RegExp(QUESTION.slice(0, 30)), { timeout: 30_000 });
    // The file comes back with the question.
    await expect(chat.page.getByTestId("staged-document")).toContainText("glacier-note.pdf");
    // No message row: the question never reached the model.
    const { status, body } = await api.get<{ messages?: unknown[] }>(`/conversations/${conversationId}`);
    expect(status).toBe(200);
    expect(body.messages ?? []).toHaveLength(0);
  });

  test("the time a turn waited for its document is kept after a reload", async ({ chat }) => {
    test.setTimeout(360_000);
    const HOLD_MS = 8_000;
    // The parse polls answer "still reading" until HOLD_MS after Send, so the turn waits for it
    // like a slow parse on dev; then they pass through to the real parse result.
    let releaseAt = Number.POSITIVE_INFINITY;
    const hold = (busy: unknown) => async (route: import("@playwright/test").Route) => {
      if (route.request().method() !== "GET" || Date.now() >= releaseAt) return route.fallback();
      await route.fulfill({ json: busy });
    };
    await chat.page.route(/\/document-drafts\/[^/]+$/, hold({ stage: "extract", done: 0, total: 1 }));
    await chat.page.route(/\/document-ingest-jobs\/[^/]+$/, hold({ job_id: "held", status: "parsing", error_code: null }));

    await chat.newChat();
    await chat.composer.attachInput.setInputFiles(pdf());
    await expect(chat.page.getByTestId("staged-document")).toHaveCount(1);
    const sentTurn = chat.page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        /\/stream-generate-agentic$|\/stream_messages$/.test(new URL(request.url()).pathname),
      { timeout: 240_000 },
    );
    await chat.composer.send(QUESTION);
    releaseAt = Date.now() + HOLD_MS;
    await chat.waitForConversationId();

    // The request carries how long the turn waited, the backend adds it to the stored turn time.
    const payload = (await sentTurn).postDataJSON() as { document_wait_seconds?: number };
    expect(payload.document_wait_seconds ?? 0).toBeGreaterThanOrEqual(HOLD_MS / 1000 - 1);
    await chat.composer.waitIdle();
    await chat.messages.waitForFooter(60_000);
    const toggle = chat.messages.last.getByTestId("agent-steps-toggle");
    test.skip(!(await toggle.isVisible()), "no agent steps block (FEATURE_AGENT_STEPS off)");
    const live = workedForS(await toggle.innerText());

    await chat.page.reload();
    await chat.messages.waitForFooter(60_000);
    const stored = workedForS(await chat.messages.last.getByTestId("agent-steps-toggle").innerText());
    // The live clock ran from Send. Before the fix, the stored time started at the agent request,
    // so a reload dropped the wait.
    expect(stored).toBeGreaterThanOrEqual(Math.floor(payload.document_wait_seconds ?? 0));
    expect(stored).toBeGreaterThanOrEqual(live - 1);
  });

  test("a refresh during the parse keeps the time from the first Send", async ({ chat }) => {
    // The waiting question survives a reload through its drafts (FEATURE_DOCUMENT_DRAFTS).
    test.skip(!drafts, "FEATURE_DOCUMENT_DRAFTS is off: a reload drops the waiting question");
    test.setTimeout(360_000);
    const HOLD_MS = 12_000;
    let releaseAt = Number.POSITIVE_INFINITY;
    const hold = (busy: unknown) => async (route: import("@playwright/test").Route) => {
      if (route.request().method() !== "GET" || Date.now() >= releaseAt) return route.fallback();
      await route.fulfill({ json: busy });
    };
    await chat.page.route(/\/document-drafts\/[^/]+$/, hold({ stage: "extract", done: 0, total: 1 }));
    await chat.page.route(/\/document-ingest-jobs\/[^/]+$/, hold({ job_id: "held", status: "parsing", error_code: null }));

    await chat.newChat();
    await chat.composer.attachInput.setInputFiles(pdf());
    await expect(chat.page.getByTestId("staged-document")).toHaveAttribute("data-stage", /.+/);
    await chat.composer.send(QUESTION);
    releaseAt = Date.now() + HOLD_MS;
    await chat.waitForConversationId();
    // Still parsing: the question waits in this tab. Reload in the middle of it.
    await chat.page.waitForTimeout(4_000);
    const resent = chat.page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        /\/stream-generate-agentic$|\/stream_messages$/.test(new URL(request.url()).pathname),
      { timeout: 240_000 },
    );
    await chat.page.reload();

    // The question is sent again by itself, and its wait counts from the first Send.
    const payload = (await resent).postDataJSON() as { document_wait_seconds?: number };
    expect(payload.document_wait_seconds ?? 0).toBeGreaterThanOrEqual(HOLD_MS / 1000 - 1);
    await chat.composer.waitIdle();
    await chat.messages.waitForFooter(60_000);
    const toggle = chat.messages.last.getByTestId("agent-steps-toggle");
    test.skip(!(await toggle.isVisible()), "no agent steps block (FEATURE_AGENT_STEPS off)");
    expect(workedForS(await toggle.innerText())).toBeGreaterThanOrEqual(HOLD_MS / 1000 - 1);

    await chat.page.reload();
    await chat.messages.waitForFooter(60_000);
    const stored = workedForS(await chat.messages.last.getByTestId("agent-steps-toggle").innerText());
    expect(stored).toBeGreaterThanOrEqual(Math.floor(payload.document_wait_seconds ?? 0));
  });
});
