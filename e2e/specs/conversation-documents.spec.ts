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
});
