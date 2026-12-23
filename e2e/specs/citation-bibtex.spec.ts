import type { Locator } from "@playwright/test";
import { expect, test } from "../fixtures";

/**
 * A question whose answer cites papers: the research collections hold flood-mapping papers with
 * a DOI. Override with E2E_BIBTEX_QUESTION where they do not.
 */
const QUESTION =
  process.env.E2E_BIBTEX_QUESTION ??
  "Search the knowledge base for flood extent mapping on SAR images and quote one passage, then answer in one line.";

/** Braces balance: the entry parses as one BibTeX record. */
const braceDepth = (entry: string) =>
  [...entry].reduce((d, ch, i) => (entry[i - 1] === "\\" ? d : ch === "{" ? d + 1 : ch === "}" ? d - 1 : d), 0);

/**
 * The source card a citation marker opens copies the source as BibTeX, next to the plain line.
 * A source with a DOI gets the full entry from the DOI record (`GET /citations/metadata`).
 */
test.describe("citation BibTeX @dev", () => {
  test("Copy BibTeX puts one full entry for a cited paper on the clipboard", async ({
    chat,
    authedPage: page,
    context,
    baseURL,
  }) => {
    test.setTimeout(300_000);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: new URL(baseURL as string).origin,
    });
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

    // The model sometimes answers without searching or citing: up to three tries, each in a new chat.
    const markers = chat.messages.inlineSources.getByTestId("citation-marker");
    for (let attempt = 1; attempt <= 3; attempt++) {
      await test.step(`ask, attempt ${attempt}`, async () => {
        await chat.newChat();
        await chat.composer.send(QUESTION);
        await expect(chat.messages.last.getByTestId("message-answer")).toBeVisible({ timeout: 90_000 });
        await chat.composer.waitIdle();
      });
      if ((await chat.messages.sourcesCount()) === 0) continue;
      test.skip(
        (await chat.messages.sourcesSurface()) !== "inline",
        "the answer carries no inline citations (FEATURE_INLINE_CITATIONS off)",
      );
      await chat.messages.openSources();
      if (await markers.first().isVisible()) break;
    }
    await expect(markers.first(), "the answer cites no source in three tries, so there is no source card").toBeVisible();

    // The first cited source that shows a DOI, else the first one.
    let target: Locator | null = null;
    let hasDoi = false;
    const count = await markers.count();
    for (let i = 0; i < count && !hasDoi; i++) {
      await markers.nth(i).click();
      const card = page.getByTestId("source-card").first();
      await expect(card).toBeVisible();
      const items = card.getByTestId("source-card-item");
      const candidates = (await items.count()) > 0 ? await items.all() : [card];
      for (const item of candidates) {
        target ??= item;
        if (/\bDOI\b/.test((await item.getByTestId("source-locator").allInnerTexts()).join(" "))) {
          target = item;
          hasDoi = true;
          break;
        }
      }
      if (!hasDoi && i < count - 1) await page.keyboard.press("Escape");
    }
    if (!target) throw new Error("no source card item");
    test.info().annotations.push({ type: "source", description: hasDoi ? "with a DOI" : "without a DOI" });

    const bibtex = target.getByTestId("source-copy-bibtex");
    await expect(bibtex).toHaveText("Copy BibTeX");
    const lookup = hasDoi
      ? page.waitForResponse((r) => r.url().includes("/citations/metadata?"), { timeout: 20_000 })
      : null;
    await bibtex.click();
    if (lookup) expect((await lookup).status(), "the DOI record answers").toBe(200);
    await expect(bibtex).toHaveText("Copied", { timeout: 20_000 });
    const entry = await clipboard();
    expect(entry).toMatch(/^@[a-z]+\{[A-Za-z0-9]+,\n/);
    expect(entry).toMatch(/\n {2}title +=\s\{\{.+\}\},?\n/);
    expect(entry.endsWith("\n}")).toBe(true);
    expect(braceDepth(entry)).toBe(0);
    if (hasDoi) {
      // The DOI record fills what retrieval leaves out.
      expect(entry).toMatch(/\n {2}author +=\s\{.+\},\n/);
      expect(entry).toMatch(/\n {2}year +=\s\{\d{4}\},\n/);
      expect(entry).toMatch(/\n {2}doi +=\s\{10\.\d{4,9}\/\S+\},\n/);
      expect(entry).toMatch(/\n {2}url +=\s\{https:\/\/doi\.org\/10\./);
    }

    // The plain line is still there and copies its own text.
    const plain = target.getByTestId("source-copy-citation");
    await expect(plain).toHaveText("Copy citation");
    await plain.click();
    await expect.poll(clipboard).not.toBe(entry);
    expect(await clipboard()).not.toMatch(/^@/);
  });
});
