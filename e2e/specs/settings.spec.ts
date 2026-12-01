import { ChatPage, flagOrEnvOn, LoginPage, LogoutDialog, SettingsPage, SignedOutPage } from "../pages";
import { pickCountry } from "../pages/ProfileDialog";
import {
  canWrite,
  expect,
  freshContext,
  signIn,
  skipOnboarding,
  test,
} from "../fixtures";

type Me = {
  first_name?: string | null;
  last_name?: string | null;
  country?: string | null;
  institution?: string | null;
};

type ApiKeyRow = { id: string; name: string; status: string };

type CustomModelRow = { id: string; display_name: string; has_api_key: boolean };

type ModelList = { custom: CustomModelRow[] };

type TokenUsage = { unlimited: boolean; used_tokens: number };

// Staging reads replicas: a read right after a write can still answer the old value.
const READ_BACK = { timeout: 10_000 };

/** Skips the test when the target does not serve the settings page. */
async function requireSettingsPage(chat: ChatPage): Promise<void> {
  test.skip(
    !flagOrEnvOn(await chat.servedConfig(), "FEATURE_SETTINGS_PAGE", false),
    "FEATURE_SETTINGS_PAGE is off in the served config",
  );
}

test.describe("settings page @dev", () => {
  test("every section, with a read back through the API", async ({
    chat,
    authedPage: page,
    api,
  }) => {
    test.skip(
      !flagOrEnvOn(await chat.servedConfig(), "FEATURE_SETTINGS_PAGE", false),
      "FEATURE_SETTINGS_PAGE is off in the served config",
    );
    const settings = new SettingsPage(page, chat);

    await test.step("the user menu leads to Profile", async () => {
      await settings.openFromUserMenu();
    });

    await test.step("profile: Save is off until a field changes, then the name round trips", async () => {
      await expect(settings.profileSave).toBeDisabled();
      await expect(settings.profileStatus).toHaveText("No changes to save.");

      const original = await settings.profileLastName.inputValue();
      const changed = `E2E${Date.now()}`;
      const lastName = async () => (await api.get<Me>("/users/me")).body.last_name ?? "";
      const firstName = (await api.get<Me>("/users/me")).body.first_name ?? "";
      try {
        await settings.profileLastName.fill(changed);
        await expect(settings.profileStatus).toHaveText("You have unsaved changes.");
        await expect(settings.profileSave).toBeEnabled();
        await settings.profileSave.click();
        await expect(settings.profileStatus).toHaveText("Saved.");
        await expect.poll(lastName, READ_BACK).toBe(changed);
      } finally {
        // Leave the account as it was found. Through the API: the form refuses an empty last
        // name, which is what an account without one has stored.
        if ((await lastName().catch(() => original)) !== original) {
          await api.patch("/users", { first_name: firstName, last_name: original });
          await expect.poll(lastName, READ_BACK).toBe(original);
        }
      }
    });

    await test.step("appearance: a choice applies and survives a reload", async () => {
      if (!(await settings.offers("appearance"))) return;
      await settings.openSection("appearance");
      const before = await settings.checkedTheme();
      const current = await settings.theme();
      // Light, unless the page is light already: the attribute must change.
      const target = current === "light" ? "dark" : "light";
      try {
        await settings.themeOption(target).check();
        await expect.poll(() => settings.theme()).toBe(target);
        await page.reload();
        await expect(settings.section("appearance")).toBeVisible();
        await expect.poll(() => settings.theme()).toBe(target);
        await expect(settings.themeOption(target)).toBeChecked();
      } finally {
        if (before) {
          await settings.themeOption(before).check();
          await expect(settings.themeOption(before)).toBeChecked();
        }
      }
    });

    await test.step("models: add one, read it back, delete it, read back that it is gone", async () => {
      if (!(await settings.offers("models"))) return;
      await settings.openSection("models");
      // The name comes from the backend now: the new row is the one that was not listed before.
      const listCustom = async (): Promise<CustomModelRow[]> => {
        const list = await api.get<ModelList>("/models");
        expect(list.status).toBe(200);
        return list.body.custom;
      };
      const before = new Set((await listCustom()).map((model) => model.id));
      const findModel = async (): Promise<CustomModelRow | undefined> =>
        (await listCustom()).find((model) => !before.has(model.id));
      try {
        await page.getByTestId("settings-models-add").click();
        await expect(page.getByTestId("settings-models-dialog")).toBeVisible();
        await expect(page.getByTestId("settings-models-name")).toHaveCount(0);
        // The provider refuses a fake key, so the form lists the catalogue instead and shows the
        // reason under the key. The key is never printed.
        const listed = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            /\/users\/custom-models\/available$/.test(new URL(response.url()).pathname),
        );
        await page.getByTestId("settings-models-api-key").fill(`e2e-fake-${Date.now()}`);
        await page.getByTestId("settings-models-api-key").blur();
        expect((await listed).status()).toBe(502);
        await expect(page.getByTestId("settings-models-key-error")).toBeVisible();
        await expect(page.getByTestId("settings-models-save")).toBeEnabled();
        const created = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            /\/users\/custom-models$/.test(new URL(response.url()).pathname),
        );
        await page.getByTestId("settings-models-save").click();
        expect((await created).status()).toBeLessThan(300);
        await expect(page.getByTestId("settings-models-dialog")).toBeHidden();

        await expect.poll(async () => (await findModel())?.has_api_key, READ_BACK).toBe(true);
        const added = (await findModel()) as CustomModelRow;
        const id = added.id;
        const name = added.display_name;
        expect(name.length).toBeGreaterThan(0);
        const row = page.getByTestId(`settings-models-row-${id}`);
        await expect(row).toContainText(name);

        await page.getByTestId(`settings-models-delete-${id}`).click();
        await expect(page.getByTestId("custom-model-delete-dialog")).toContainText(name);
        const deleted = page.waitForResponse(
          (response) =>
            response.request().method() === "DELETE" &&
            /\/users\/custom-models\/[^/]+$/.test(new URL(response.url()).pathname),
        );
        await page.getByTestId("custom-model-delete-confirm").click();
        expect((await deleted).status()).toBeLessThan(300);
        await expect(row).toHaveCount(0);
        await expect.poll(async () => await findModel(), READ_BACK).toBeUndefined();
      } finally {
        // A failed run leaves no model behind.
        const leftover = await findModel().catch(() => undefined);
        if (leftover) await api.delete(`/users/custom-models/${leftover.id}`);
      }
    });

    await test.step("usage: the figure matches the API, and CO2eq calculates", async () => {
      if (!(await settings.offers("usage"))) return;
      // The API is read before and after the section loads: the figure on screen must be one of
      // the two readings, so a token spent by another run in between does not fail the step.
      const readUsage = async () => {
        const usage = await api.get<TokenUsage>("/users/me/token-usage");
        expect(usage.status).toBe(200);
        return usage.body;
      };
      const before = await readUsage();
      await settings.openSection("usage");
      const used = page.getByTestId("settings-usage-used");
      await expect(used).toBeVisible();
      // Displayed grouped (12,345): drop every grouping mark and space, then parse.
      const shown = Number((await used.innerText()).replace(/[\s,.\u00a0\u202f]/g, ""));
      const after = await readUsage();
      expect(Number.isInteger(shown), "the used figure parses as an integer").toBe(true);
      expect(shown).toBeGreaterThanOrEqual(before.used_tokens);
      expect(shown).toBeLessThanOrEqual(after.used_tokens);
      if (after.unlimited) {
        await expect(page.getByTestId("settings-usage-unlimited")).toBeVisible();
      }
      await page.getByTestId("settings-usage-calculate").click();
      await expect(page.getByTestId("settings-usage-co2eq")).toBeVisible({ timeout: 30_000 });
    });

    await test.step("api keys: create one, read it back, delete it", async () => {
      if (!(await settings.offers("api-keys"))) return;
      await settings.openSection("api-keys");
      const name = `e2e-settings-${Date.now()}`;
      const findKey = async (): Promise<ApiKeyRow | undefined> => {
        const list = await api.get<ApiKeyRow[]>("/users/api-keys");
        expect(list.status).toBe(200);
        return list.body.find((key) => key.name === name);
      };
      try {
        await page.getByTestId("settings-apikeys-create").click();
        await expect(page.getByTestId("settings-apikeys-create-dialog")).toBeVisible();
        await page.getByTestId("api-key-name-input").fill(name);
        const created = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            /\/users\/api-keys$/.test(new URL(response.url()).pathname),
        );
        await page.getByTestId("api-key-create-submit").click();
        expect((await created).status()).toBe(201);
        // The secret is checked as a boolean so a failure never prints it.
        const secret = await page.getByTestId("api-key-secret").inputValue();
        expect(/^eve_[0-9a-f]+$/.test(secret), "the secret has the eve_ shape").toBe(true);
        await page.getByTestId("api-key-secret-done").click();
        await expect(settings.apiKeyRow(name)).toHaveCount(1);
        await expect.poll(async () => (await findKey())?.status, READ_BACK).toBe("active");

        await settings.apiKeyRow(name).getByTestId("api-key-delete").click();
        await expect(page.getByTestId("api-key-delete-target")).toContainText(name);
        const deleted = page.waitForResponse(
          (response) =>
            response.request().method() === "DELETE" &&
            /\/users\/api-keys\/[^/]+$/.test(new URL(response.url()).pathname),
        );
        await page.getByTestId("api-key-delete-confirm-submit").click();
        expect((await deleted).status()).toBe(204);
        await expect(settings.apiKeyRow(name)).toHaveCount(0);
        await expect
          .poll(async () => (await findKey())?.status ?? "deleted", READ_BACK)
          .not.toBe("active");
      } finally {
        // A failed run leaves no active key behind.
        const leftover = await findKey().catch(() => undefined);
        if (leftover?.status === "active") await api.delete(`/users/api-keys/${leftover.id}`);
      }
    });

    await test.step("account: Log out is offered, and not clicked", async () => {
      await settings.openSection("account");
      await expect(settings.logout).toBeVisible();
    });

    await test.step("an unknown section falls back to Profile", async () => {
      await settings.goto("nope");
      await expect(page).toHaveURL(/\/settings\/profile$/);
      await expect(settings.section("profile")).toBeVisible();
    });
  });

  test("profile: country, institution and last name save and read back", async ({
    chat,
    authedPage: page,
    api,
  }) => {
    await requireSettingsPage(chat);
    const settings = new SettingsPage(page, chat);
    await settings.openFromUserMenu();
    await expect(settings.profileLastName).toBeVisible();
    await expect(settings.profileSave).toBeDisabled();
    await expect(settings.profileStatus).toHaveText("No changes to save.");

    // Country and institution exist only with FEATURE_PROFILE_FIELDS on.
    const withFields = await settings.profileCountry.isVisible();
    const readMe = async () => (await api.get<Me>("/users/me")).body;
    const original = await readMe();
    const stamp = Date.now();
    const next = {
      lastName: `E2E${stamp}`,
      country: original.country === "Italy" ? "France" : "Italy",
      institution: `EVE e2e ${stamp}`,
    };
    try {
      await settings.profileLastName.fill(next.lastName);
      if (withFields) {
        await pickCountry(settings.profileCountry, next.country);
        await settings.profileInstitution.fill(next.institution);
      }
      await expect(settings.profileStatus).toHaveText("You have unsaved changes.");
      await expect(settings.profileSave).toBeEnabled();
      await settings.profileSave.click();
      await expect(settings.profileStatus).toHaveText("Saved.");
      await expect(settings.profileSave).toBeDisabled();

      await expect.poll(async () => (await readMe()).last_name, READ_BACK).toBe(next.lastName);
      if (withFields) {
        const me = await readMe();
        expect(me.country).toBe(next.country);
        expect(me.institution).toBe(next.institution);
      }
    } finally {
      // Leave the account as it was found, through the API: the form refuses an empty value.
      const restore: Me = {
        first_name: original.first_name ?? "",
        last_name: original.last_name ?? "",
      };
      if (withFields) {
        restore.country = original.country ?? "";
        restore.institution = original.institution ?? "";
      }
      const now = await readMe().catch(() => original);
      const changed =
        (now.last_name ?? "") !== (original.last_name ?? "") ||
        (withFields &&
          ((now.country ?? "") !== (original.country ?? "") ||
            (now.institution ?? "") !== (original.institution ?? "")));
      if (changed) {
        await api.patch("/users", restore);
        await expect.poll(async () => (await readMe()).last_name ?? "", READ_BACK).toBe(
          original.last_name ?? "",
        );
      }
    }
  });

  // Its own hosted login in a fresh context: the sign-out revokes that session's refresh token
  // only, never the one in the worker's stored auth state the other specs reuse.
  test("account: Log out asks to confirm, signs out and signs the other tab out", async ({
    chat,
    browser,
    baseURL,
  }, testInfo) => {
    await requireSettingsPage(chat);
    const origin = new URL(baseURL as string).origin;
    const context = await freshContext(browser, baseURL);
    try {
      await skipOnboarding(context, origin);
      const first = await context.newPage();
      await signIn(first, origin, canWrite(origin, testInfo.project.name));
      const second = await context.newPage();
      await second.goto("/");
      await new ChatPage(second).composer.waitReady();

      const firstChat = new ChatPage(first);
      const settings = new SettingsPage(first, firstChat);
      await settings.openFromUserMenu();
      await settings.openSection("account");

      // Cancelling the dialog keeps the session.
      const logout = new LogoutDialog(first, firstChat);
      await settings.logout.click();
      await expect(logout.root).toBeVisible();
      await first.keyboard.press("Escape");
      await expect(logout.root).toBeHidden();
      await expect(settings.section("account")).toBeVisible();

      await settings.logout.click();
      await expect(logout.root).toBeVisible();
      await logout.confirm();
      // This tab goes to the identity provider; the other tab of the browser shows the signed-out view.
      await new LoginPage(first).expectForm(origin);
      await expect(new SignedOutPage(second).root).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
