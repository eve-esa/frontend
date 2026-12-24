import { expect, test } from "@playwright/test";
import { canWrite } from "../fixtures";
import {
  bodyOf,
  cognitoRegion,
  complete,
  createKey,
  modelOf,
  openSession,
  revokeKey,
  servedConfig,
  type ApiSession,
} from "./session";

type TokenUsage = {
  unlimited: boolean;
  /** Spend over the plan's cap, 0 to 1, unrounded. Null when unlimited. The API shows no amount. */
  used_ratio: number | null;
  remaining_ratio: number | null;
};

// A trace would hold the bearer, the plaintext key and the Cognito password.
test.use({ trace: "off" });

async function usage(session: ApiSession): Promise<TokenUsage> {
  const response = await session.request.get("/api/users/me/token-usage");
  expect(response.status()).toBe(200);
  return (await response.json()) as TokenUsage;
}

test.describe("plan budget on the /v1 gateway @dev", () => {
  test.beforeEach(async ({ playwright, baseURL }, testInfo) => {
    const origin = new URL(baseURL as string).origin;
    test.skip(!canWrite(origin, testInfo.project.name), "spends budget: not on a production target");
    const config = await servedConfig(playwright.request, origin);
    test.skip(!cognitoRegion(config.AUTH_ISSUER ?? ""), "the target does not sign in through Cognito");
  });

  test("one completion raises the used share of the plan, by a small amount", async ({
    playwright,
    baseURL,
  }) => {
    const session = await openSession(playwright.request, baseURL as string);
    let keyId: string | undefined;
    try {
      const before = await usage(session);
      // An unlimited group reserves and charges nothing: there is no delta to see.
      test.skip(before.unlimited, "the test account is in an unlimited group");
      const usedBefore = before.used_ratio as number;
      expect(before.remaining_ratio, "budget left for one call").toBeGreaterThan(0);

      const key = await createKey(session, "budget");
      keyId = key.id;
      const withKey = await session.as(key.token);
      const jsc = await modelOf(withKey, "jsc");
      expect(jsc, "a jsc/ model is listed").toBeTruthy();
      const response = await complete(withKey, jsc as string);
      expect(response.status(), await response.text()).toBe(200);

      // What the gateway does (backend src/routers/openai_proxy.py, token_rate_limiter.py):
      // before the upstream call it reserves an estimated cost, and once the response is in it
      // settles to the real cost of the call. The API exposes neither the cost nor the cap, so
      // the exact amount is covered by the backend tests; here the share must go up.
      // Polled: a staging or prod secondary may lag. The workers run one test at a time, so
      // nothing else in the suite spends this budget meanwhile.
      await expect
        .poll(async () => (await usage(session)).used_ratio, { timeout: 15_000 })
        .toBeGreaterThan(usedBefore);
      const after = await usage(session);
      const usedAfter = after.used_ratio as number;
      // A call of a few dozen tokens costs a tiny part of any real plan.
      expect(usedAfter - usedBefore, "one short call costs under 1% of the plan").toBeLessThan(0.01);
      expect(usedAfter + (after.remaining_ratio as number)).toBeCloseTo(1, 9);
    } finally {
      if (keyId) await revokeKey(session, keyId);
      await session.dispose();
    }
  });

  test("an exhausted budget answers 429 token_budget_exceeded", async ({ playwright, baseURL }) => {
    // Precondition, prepared by the operator: an account a few short calls away from its cap.
    // Give it a plan of its own: a row in the backend's `plans` collection with a tiny
    // limits.model_spend_usd, for example 0.00001. One call here costs a few millionths of a dollar.
    // The test spends the rest; the account stays exhausted until its period resets.
    const email = process.env.E2E_BUDGET_EXHAUSTED_EMAIL ?? "";
    const password = process.env.E2E_BUDGET_EXHAUSTED_PASSWORD ?? "";
    test.skip(
      !email || !password,
      "needs E2E_BUDGET_EXHAUSTED_EMAIL and E2E_BUDGET_EXHAUSTED_PASSWORD, an account a few calls away from its cap",
    );
    const session = await openSession(playwright.request, baseURL as string, { email, password });
    let keyId: string | undefined;
    try {
      const before = await usage(session);
      expect(before.unlimited, "the exhausted account must be on a capped plan").toBe(false);

      const key = await createKey(session, "budget-exhausted");
      keyId = key.id;
      const withKey = await session.as(key.token);
      const jsc = (await modelOf(withKey, "jsc")) as string;

      // The gateway admits a call while spend < cap (one call may cross it), then refuses
      // before any upstream call.
      let refused = await complete(withKey, jsc);
      for (let call = 1; call < 20 && refused.status() === 200; call += 1) {
        refused = await complete(withKey, jsc);
      }
      expect(refused.status(), await refused.text()).toBe(429);
      const body = await bodyOf<{ detail: unknown; error: { code: string; type: string } }>(refused);
      // OpenAI envelope; detail is a plain string here, there is no detail.code.
      expect(body.error.code).toBe("token_budget_exceeded");
      expect(body.error.type).toBe("insufficient_quota");
      expect(String(body.detail)).toContain("Usage limit reached for plan");
      expect(refused.headers()["x-should-retry"]).toBe("false");
      expect(Number(refused.headers()["retry-after"])).toBeGreaterThanOrEqual(1);

      await expect.poll(async () => (await usage(session)).remaining_ratio).toBe(0);
    } finally {
      if (keyId) await revokeKey(session, keyId);
      await session.dispose();
    }
  });
});
