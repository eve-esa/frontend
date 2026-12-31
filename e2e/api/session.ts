import {
  expect,
  test as base,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type PlaywrightWorkerArgs,
} from "@playwright/test";
import {
  apiBaseURL,
  canWrite,
  freshContext,
  pageApi,
  signIn,
  skipOnboarding,
  type Credentials,
} from "../fixtures";

/**
 * API sessions for the specs in e2e/api. The bearer is the access token the app holds after
 * a sign-in through the hosted page, the same way a user gets one, so the suite does not need
 * the app client to allow a password flow. The page is closed before the first request.
 */

type RequestFactory = PlaywrightWorkerArgs["playwright"]["request"];

export type ApiSession = {
  /** Requests to the API with the session bearer. Paths are relative: `users/me`, no leading slash. */
  request: APIRequestContext;
  /** Opens a context on the API that sends `bearer` (an `eve_` key, for example). */
  as(bearer: string): Promise<APIRequestContext>;
  /** Disposes every context this session opened. */
  dispose(): Promise<void>;
};

/** Where a session signs in: the project's base URL and its name. */
type Target = { baseURL: string; projectName: string };

const API_TIMEOUT_MS = 60_000;

/** Signs in through the hosted page in a context of its own and returns the access token. */
async function hostedBearer(
  browser: Browser,
  { baseURL, projectName }: Target,
  credentials?: Credentials,
): Promise<string> {
  const origin = new URL(baseURL).origin;
  const context = await freshContext(browser, baseURL);
  try {
    await skipOnboarding(context, origin);
    const page = await context.newPage();
    await signIn(page, origin, canWrite(origin, projectName), credentials);
    return await pageApi(page, baseURL, projectName).bearer();
  } finally {
    await context.close();
  }
}

async function openApiSession(
  browser: Browser,
  factory: RequestFactory,
  target: Target,
  credentials?: Credentials,
): Promise<ApiSession> {
  const accessToken = await hostedBearer(browser, target, credentials);
  // With the trailing slash a relative path keeps the `/api` of the base URL.
  const baseURL = `${apiBaseURL(target.baseURL, target.projectName)}/`;
  const opened: APIRequestContext[] = [];
  const as = async (bearer: string): Promise<APIRequestContext> => {
    const context = await factory.newContext({
      baseURL,
      timeout: API_TIMEOUT_MS,
      extraHTTPHeaders: { Authorization: `Bearer ${bearer}` },
    });
    opened.push(context);
    return context;
  };
  const request = await as(accessToken);
  const dispose = async (): Promise<void> => {
    await Promise.all(opened.map((context) => context.dispose()));
  };
  return { request, as, dispose };
}

type ApiFixtures = {
  /** Signs in and returns a session on the target's API. The suite's own account by default. */
  openSession(credentials?: Credentials): Promise<ApiSession>;
};

/** The `test` of the API specs. It has no signed-in page: each session signs in on its own. */
export const test = base.extend<ApiFixtures>({
  openSession: async ({ browser, playwright, baseURL }, use, testInfo) => {
    const target = { baseURL: baseURL as string, projectName: testInfo.project.name };
    await use((credentials) => openApiSession(browser, playwright.request, target, credentials));
  },
});

export { expect };

/** The body as JSON, or the raw text when it is not JSON, so a failed assertion shows it. */
export async function bodyOf<T = unknown>(response: APIResponse): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

/** One short non-streaming chat completion through the /v1 gateway. */
export function complete(
  context: APIRequestContext,
  model: string,
  extra: Record<string, unknown> = {},
): Promise<APIResponse> {
  return context.post("v1/chat/completions", {
    data: {
      model,
      messages: [{ role: "user", content: "Reply with the single word: pong" }],
      max_tokens: 10,
      ...extra,
    },
  });
}

/** The `<provider>/...` id `/v1/models` lists for `provider`, if any. */
export async function modelOf(context: APIRequestContext, provider: string): Promise<string | undefined> {
  const response = await context.get("v1/models");
  if (!response.ok()) throw new Error(`GET /api/v1/models answered ${response.status()}`);
  const body = (await response.json()) as { data: { id: string }[] };
  return body.data.map((model) => model.id).find((id) => id.startsWith(`${provider}/`));
}

export type ApiKey = { id: string; token: string; token_suffix: string };

/** Creates a 1 day key and returns it; the caller revokes it in a `finally`. */
export async function createKey(session: ApiSession, label: string): Promise<ApiKey> {
  const response = await session.request.post("users/api-keys", {
    data: { name: `e2e-api ${label} ${Date.now()}`, expires_in_days: 1 },
  });
  if (response.status() !== 201) {
    throw new Error(`POST /api/users/api-keys answered ${response.status()}: ${await response.text()}`);
  }
  return (await response.json()) as ApiKey;
}

/** Revokes a key; 204 also for an already revoked one. */
export async function revokeKey(session: ApiSession, id: string): Promise<number> {
  return (await session.request.delete(`users/api-keys/${id}`)).status();
}
