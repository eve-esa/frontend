import type { Locator } from "@playwright/test";
import { flagOrEnvOn, SettingsPage } from "../pages";
import { apiBaseURL, expect, test } from "../fixtures";

type Count = { requests: number; tokens: number };
type Usage = { keys: (Count & { id: string; by_kind: Record<string, Count> })[] };

// The key secret goes into a header: no trace and no screenshot may hold it.
test.use({ trace: "off", screenshot: "off" });

/** A call made with a key shows in that key's row and in the usage panel of Settings, API keys. */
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
    const row = settings.apiKeyRow(name);
    const panel = page.getByTestId("api-keys-usage");
    const withKey = await playwright.request.newContext({
      extraHTTPHeaders: { Authorization: `Bearer ${token}` },
    });
    try {
      await settings.openSection("api-keys");
      await expect(row.getByTestId("api-key-requests")).toHaveText("0");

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
      const tokens = new Intl.NumberFormat("en-US").format(usage?.tokens ?? 0);
      await expect(row.getByTestId("api-key-requests")).toHaveText("1");
      await expect(row.getByTestId("api-key-tokens")).toHaveText(tokens);

      // The panel, narrowed to this key: its totals and the Document search line.
      const pick = async (select: string, option: string) => {
        await panel.getByTestId(select).click();
        await page.getByTestId(`${select}-option`).filter({ hasText: option }).click();
      };
      await pick("api-keys-usage-key", name);
      await expect(panel.getByTestId("api-keys-usage-requests")).toHaveText("1");
      await expect(panel.getByTestId("api-keys-usage-tokens")).toHaveText(tokens);
      const kinds = panel.getByTestId("api-keys-usage-kind");
      await expect(kinds).toHaveCount(5);
      await expect(kinds.filter({ hasText: "Document search" })).toHaveText(
        `Document search1${tokens}`,
      );
      await expect(kinds.filter({ hasText: "Chat" })).toHaveText("Chat00");
      // Today, in the browser's time zone, holds the call.
      const today = new Date().toLocaleDateString("en-CA");
      const day = panel.getByTestId("api-keys-usage-day");
      await expect(day).toHaveCount(1);
      await expect(day).toHaveAttribute("data-date", today);
      await expect(day).toContainText(`1${tokens}`);

      // The log, filtered by the same key: the call, answered, with its duration.
      const logPanel = page.getByTestId("api-keys-usage-log");
      const logRows = logPanel.getByTestId("api-keys-usage-log-row");
      await expect(logRows).toHaveCount(1);
      await expect(logRows.first()).toHaveAttribute("data-kind", "retrieve");
      await expect(logRows.first()).toHaveAttribute("data-outcome", "success");
      await expect(logRows.first()).toContainText(name);
      await expect(logRows.first()).toContainText(/\d+(\.\d)? m?s/);
      // Failed calls only: none.
      await logPanel.getByTestId("api-keys-usage-log-outcome").click();
      await page.getByTestId("api-keys-usage-log-outcome-option").filter({ hasText: "Failed" }).click();
      await expect(logPanel.getByTestId("api-keys-usage-log-empty")).toBeVisible();
      await logPanel.getByTestId("api-keys-usage-log-outcome").click();
      await page
        .getByTestId("api-keys-usage-log-outcome-option")
        .filter({ hasText: "All results" })
        .click();
      await expect(logRows).toHaveCount(1);

      // Both downloads hold the call.
      const saved = async (button: Locator) => {
        const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
        const stream = await download.createReadStream();
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        return Buffer.concat(chunks).toString("utf8");
      };
      const logCsv = await saved(logPanel.getByTestId("api-keys-usage-log-export"));
      expect(logCsv.split("\r\n")[0]).toBe(
        "time_utc,key_id,type,detail,tokens,status_code,outcome,duration_ms",
      );
      expect(logCsv).toContain(`,${id},retrieve,`);
      const summaryCsv = await saved(panel.getByTestId("api-keys-usage-export"));
      expect(summaryCsv).toContain(`Document search,1,${usage?.tokens}`);

      // Another range asks the backend again and keeps the call, made seconds ago.
      await pick("api-keys-usage-range", "Last 7 days");
      await expect(panel.getByTestId("api-keys-usage-period")).toHaveText("Last 7 days");
      await expect(panel.getByTestId("api-keys-usage-requests")).toHaveText("1");

      // Custom dates: a start alone is not a range; today to today is.
      await pick("api-keys-usage-range", "Custom dates");
      await expect(panel.getByTestId("api-keys-usage-range-problem")).toBeVisible();
      await panel.getByTestId("api-keys-usage-from").fill(today);
      await panel.getByTestId("api-keys-usage-to").fill(today);
      await expect(panel.getByTestId("api-keys-usage-range-problem")).toHaveCount(0);
      await expect(panel.getByTestId("api-keys-usage-requests")).toHaveText("1");
      await expect(logRows).toHaveCount(1);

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
