import { flagOrEnvOn, SettingsPage } from "../pages";
import { expect, test } from "../fixtures";

/** Deployed builds carry a frontend version; the local dev server may have none. */
const isLocal = (baseURL: string | undefined) =>
  /localhost|127\.0\.0\.1/.test(baseURL ?? "");

const shown = (value: string) => (/^\d/.test(value) ? `v${value}` : value);

test.describe("EVE version in Settings, Account @prod", () => {
  test.beforeEach(async ({ chat }) => {
    test.skip(
      !flagOrEnvOn(await chat.servedConfig(), "FEATURE_SETTINGS_PAGE", false),
      "FEATURE_SETTINGS_PAGE is off in the served config",
    );
  });

  test("shows the EVE release the environment serves, or the frontend version alone", async ({
    chat,
    authedPage: page,
    baseURL,
  }) => {
    // Locally the values come from .env.local, which the test cannot see.
    test.skip(
      isLocal(baseURL),
      "local values come from .env.local, not the served config",
    );
    const served = ((await chat.servedConfig()).EVE_VERSION ?? "").trim();
    const settings = new SettingsPage(page, chat);
    await settings.goto("account");

    const line = settings.section("account").getByTestId("app-version");
    if (served) {
      // A plain prefix, not a pattern built from the served value.
      await expect(line).toHaveText(/^EVE \S+ \(frontend [^)]+\)$/);
      expect(
        (await line.innerText()).startsWith(`EVE ${shown(served)} (frontend `),
      ).toBe(true);
    } else {
      await expect(line).toBeVisible();
      await expect(line).not.toContainText("EVE");
    }
  });

  test("an EVE release set for the environment leads the line, with the frontend version", async ({
    authedPage: page,
    chat,
    baseURL,
  }) => {
    // Add EVE_VERSION to whatever config the page injects, or to none locally.
    await page.addInitScript(() => {
      const w = window as unknown as {
        __EVE_CONFIG__?: Record<string, string>;
      };
      let config: Record<string, string> = {
        ...(w.__EVE_CONFIG__ ?? {}),
        EVE_VERSION: "1.1",
      };
      Object.defineProperty(window, "__EVE_CONFIG__", {
        configurable: true,
        get: () => config,
        set: (value: Record<string, string>) => {
          config = { ...value, EVE_VERSION: "1.1" };
        },
      });
    });
    const settings = new SettingsPage(page, chat);
    await settings.goto("account");

    const line = settings.section("account").getByTestId("app-version");
    await expect(line).toHaveText(/^EVE v1\.1( \(frontend [^)]+\))?$/);
    if (!isLocal(baseURL)) {
      await expect(line).toHaveText(/^EVE v1\.1 \(frontend [^)]+\)$/);
    }
  });
});
