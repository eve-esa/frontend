import { expect, test } from "../fixtures";
import { QUESTION } from "./conversation";

/** The source card a citation marker opens copies the source as BibTeX, next to the plain line. */
test.describe("citation BibTeX @dev", () => {
  test("Copy BibTeX puts one entry for the source on the clipboard", async ({
    chat,
    authedPage: page,
    context,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: new URL(baseURL as string).origin,
    });

    await chat.newChat();
    await chat.composer.send(QUESTION);
    await expect(chat.messages.last.getByTestId("message-answer")).toBeVisible({ timeout: 60_000 });
    await chat.composer.waitIdle();
    await expect
      .poll(() => chat.messages.sourcesCount(), {
        message: "the retrieval question returned no sources",
        timeout: 10_000,
      })
      .toBeGreaterThan(0);
    test.skip(
      (await chat.messages.sourcesSurface()) !== "inline",
      "the answer carries no inline citations (FEATURE_INLINE_CITATIONS off)",
    );
    await chat.messages.openSources();
    await expect(
      chat.messages.inlineSources.getByTestId("citation-marker").first(),
      "the answer cites no source, so there is no source card",
    ).toBeVisible();
    const card = await chat.messages.openFirstSourceCard();
    const item = card.getByTestId("source-card-item").first();
    const target = (await item.count()) > 0 ? item : card;
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

    const bibtex = target.getByTestId("source-copy-bibtex");
    await expect(bibtex).toHaveText("Copy BibTeX");
    await bibtex.click();
    await expect(bibtex).toHaveText("Copied");
    const entry = await clipboard();
    expect(entry).toMatch(/^@(article|misc)\{[A-Za-z0-9]+,\n/);
    expect(entry).toMatch(/\n {2}title +=\s\{\{.+\}\},?\n/);
    expect(entry.endsWith("\n}")).toBe(true);
    // Braces balance: the entry parses as one BibTeX record.
    const depth = [...entry].reduce(
      (d, ch, i) => (entry[i - 1] === "\\" ? d : ch === "{" ? d + 1 : ch === "}" ? d - 1 : d),
      0,
    );
    expect(depth).toBe(0);

    // The plain line is still there and copies its own text.
    const plain = target.getByTestId("source-copy-citation");
    await expect(plain).toHaveText("Copy citation");
    await plain.click();
    await expect.poll(clipboard).not.toBe(entry);
    expect(await clipboard()).not.toMatch(/^@/);
  });
});
