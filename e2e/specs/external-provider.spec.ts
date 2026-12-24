import { flagOn } from "../pages";
import { expect, test } from "../fixtures";

type ModelList = {
  custom: { id: string }[];
  providers: { id: string; models: { id: string }[] }[];
};
type TokenUsage = { unlimited: boolean; used_ratio: number | null };

const EXTERNAL = "Using external LLM provider";
/** A working Mistral key. Without it the turn on the own model is not sent. */
const REAL_KEY = process.env.E2E_CUSTOM_MODEL_KEY ?? "";

// A trace would hold the provider key.
test.use({ trace: "off" });

test("the token wheel names an external provider for the user's own model @dev", async ({
  chat,
  api,
  authedPage: page,
}) => {
  test.skip(
    !flagOn(await chat.servedConfig(), "FEATURE_CUSTOM_MODELS", true),
    "custom models are off on this target",
  );
  const wheel = page.getByTestId("composer-token-usage");
  const pick = async (value: RegExp | string) => {
    await chat.composer.modelPicker.click();
    await page.getByTestId("composer-model-picker-menu").getByRole("option", { name: value }).first().click();
  };
  const hover = async () => {
    await page.mouse.move(0, 0);
    await wheel.hover();
    return page.getByRole("tooltip");
  };
  const usage = async () => (await api.get<TokenUsage>("/users/me/token-usage")).body;
  const used = async () => (await usage()).used_ratio ?? 0;

  const { providers } = (await api.get<ModelList>("/models")).body;
  const provider = REAL_KEY
    ? providers.find(({ id }) => id.includes("mistral"))
    : providers.find(({ models }) => models.length > 0);
  const model = provider?.models.find(({ id }) => !REAL_KEY || id.includes("small")) ?? provider?.models[0];
  if (!provider || !model) throw new Error("the catalogue offers no model to add");

  const created = await api.post<{ id: string; display_name: string }>("/users/custom-models", {
    provider_id: provider.id,
    catalog_model_id: model.id,
    api_key: REAL_KEY || `e2e-fake-${Date.now()}`,
  });
  expect(created.status).toBeLessThan(300);
  let conversationId: string | undefined;
  try {
    await page.reload();
    await chat.composer.waitReady();
    await chat.composer.modelPicker.click();
    // Wait for the list: before it loads the menu holds only "Add your own model".
    // Skip a model the health check greys out.
    const eveOption = page
      .getByTestId("composer-model-picker-group-eve")
      .locator('[role="option"]:not([data-disabled])')
      .first();
    const eveModel = (await eveOption.innerText({ timeout: 20_000 })).trim();
    await page.keyboard.press("Escape");

    await pick(created.body.display_name);
    await expect(await hover()).toContainText(EXTERNAL);
    await expect(wheel).toHaveAttribute("aria-label", EXTERNAL);

    if (REAL_KEY) {
      const before = await used();
      await chat.composer.send("Reply with the single word: hello");
      conversationId = await chat.waitForConversationId();
      await chat.composer.waitIdle();
      await expect(chat.messages.lastError).toBeHidden();
      // The charge is written right after the final event: give a wrong one time to land.
      await page.waitForTimeout(5_000);
      expect(await used()).toBe(before);
    }

    await pick(eveModel);
    await expect(await hover()).not.toContainText(EXTERNAL);
    await expect(wheel).toHaveAttribute("aria-label", "Plan usage for this billing period");

    // An unlimited plan has no used share to watch.
    if (REAL_KEY && !(await usage()).unlimited) {
      const before = await used();
      await chat.composer.send("Reply with the single word: hello");
      await chat.composer.waitIdle();
      await expect.poll(used, { timeout: 15_000 }).toBeGreaterThan(before);
    }
  } finally {
    if (conversationId) await api.delete(`/conversations/${conversationId}`);
    await api.delete(`/users/custom-models/${created.body.id}`);
  }
});
