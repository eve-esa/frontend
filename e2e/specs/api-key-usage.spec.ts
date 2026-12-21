import type { Locator } from "@playwright/test";
import { flagOrEnvOn, SettingsPage } from "../pages";
import { apiBaseURL, expect, test } from "../fixtures";

type Count = { requests: number; tokens: number };
type Usage = { keys: (Count & { id: string; by_kind: Record<string, Count> })[] };

// The key secret goes into a header: no trace and no screenshot may hold it.
test.use({ trace: "off", screenshot: "off" });

/** A call made with a key shows under that key in Settings, API keys, and under no other. */
test.describe("usage per API key @dev", () => {
  test("a document search made with a key raises that key's usage", async ({
    chat,
    authedPage: page,
    api,
    playwright,
    baseURL,
  }, testInfo) => {
    test.setTimeout(120_000);
    test.skip(
      !flagOrEnvOn(await chat.servedConfig(), "FEATURE_SETTINGS_PAGE", false),
      "FEATURE_SETTINGS_PAGE is off in the served config",
    );
    const settings = new SettingsPage(page, chat);
    await settings.openFromUserMenu();
    test.skip(!(await settings.offers("api-keys")), "the API keys section is not offered");

    const name = `e2e-usage-${Date.now()}`;
    const created = await api.post<{ id: string; token: string }>("/users/api-keys", { name });
    expect(created.status).toBe(201);
    const { id, token } = created.body;
    const usageLine = settings
      .apiKeyRow(name)
      .locator("xpath=following-sibling::tr[1][@data-testid='api-key-usage']");
    const withKey = await playwright.request.newContext({
      extraHTTPHeaders: { Authorization: `Bearer ${token}` },
    });
    try {
      await settings.openSection("api-keys");
      await expect(usageLine).toHaveText("No usage in this period");

      const search = await withKey.post(
        `${apiBaseURL(baseURL as string, testInfo.project.name)}/retrieve`,
        { data: { query: "How do glaciers lose ice?", public_collections: [] }, timeout: 90_000 },
      );
      expect(search.status(), "POST /retrieve with the new key").toBe(200);

      const { status, body } = await api.get<Usage>("/users/api-keys/usage");
      expect(status).toBe(200);
      const usage = body.keys.find((key) => key.id === id);
      expect(usage?.requests).toBe(1);
      expect(usage?.tokens).toBeGreaterThan(0);
      expect(usage?.by_kind).toEqual({
        retrieve: { requests: 1, tokens: usage?.tokens },
      });

      await page.reload();
      await settings.openSection("api-keys");
      const total = usageLine.getByTestId("api-key-usage-total");
      await expect(total).toHaveText(`1 request, ${usage?.tokens} tokens`);
      await total.click();
      await expect(usageLine.getByTestId("api-key-usage-kind")).toHaveText(
        `Document search1 request, ${usage?.tokens} tokens`,
      );

      // On a phone the usage line leaves the name its room.
      await page.setViewportSize({ width: 390, height: 844 });
      const width = async (locator: Locator) => (await locator.boundingBox())?.width ?? 0;
      await expect
        .poll(async () => {
          const table = await width(page.getByTestId("api-keys-list"));
          return (await width(settings.apiKeyRow(name).locator("td").first())) / table;
        })
        .toBeGreaterThan(0.7);
    } finally {
      await withKey.dispose();
      await api.delete(`/users/api-keys/${id}`);
    }
  });
});
