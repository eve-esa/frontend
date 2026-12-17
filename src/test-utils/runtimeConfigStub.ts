import { vi } from "vitest";
import type { ConfigKey } from "@/utilities/runtimeConfig";

/**
 * Values read from import.meta.env at module scope. A developer who copied
 * .env.example has all eight opening-scope flags set to true there, and the
 * compose frontend container sets the same eight on its environment, and Vite
 * hands those to import.meta.env in a test run as well, so a value a test means
 * to decide for itself would instead be decided by the machine it runs on.
 * Blanking them leaves the injected config as the only source.
 */
const BUILD_TIME_ENV_KEYS = [
  "VITE_FEATURE_MODEL_PICKER",
  "VITE_FEATURE_CUSTOM_MODELS",
  "VITE_FEATURE_STREAMING",
  "VITE_FEATURE_CLASSIFICATION_FILTERS",
  "VITE_FEATURE_API_KEYS",
  "VITE_FEATURE_ARTIFACTS",
  "VITE_FEATURE_TOOLKITS",
  "VITE_FEATURE_PRIVATE_COLLECTIONS",
  "VITE_FEATURE_ATTACHMENTS",
  "VITE_FEATURE_CONVERSATION_DOCUMENTS",
  "VITE_FEATURE_DOCUMENT_DRAFTS",
  "VITE_FEATURE_ANSWERED_BY",
  "VITE_FEATURE_BETA_BADGE",
  "VITE_FEATURE_WELCOME_DIALOG",
  "VITE_FEATURE_STREAM_STATUS_NOTICES",
  "VITE_FEATURE_REPORT_BUG",
  "VITE_FEATURE_PROFILE_FIELDS",
  "VITE_FEATURE_THEME_SWITCH",
  "VITE_FEATURE_STREAMDOWN",
  "VITE_FEATURE_AGENT_STEPS",
  "VITE_FEATURE_TRACE_SIDEBAR",
  "VITE_FEATURE_INLINE_CITATIONS",
  "VITE_FEATURE_SANDBOX_EXPLORER",
  "VITE_FEATURE_SETTINGS_PAGE",
  "VITE_FEATURE_SETTINGS_USAGE",
  "VITE_FEATURE_MOBILE_COMPOSER",
  "VITE_FEATURE_TOOLKIT_CREDENTIALS",
  "VITE_FEATURE_TOOLKITS_BROWSER",
  "VITE_FEATURE_STORAGE_QUOTA",
  // Not flags, same reasoning: AppVersion reads these at module scope and the
  // profile dialog renders it, so a developer's .env would otherwise decide
  // whether a version line appears in a test that never asked about one.
  "VITE_APP_VERSION",
  "VITE_APP_COMMIT",
  // Telemetry: a developer pointing the app at a local collector must not
  // turn the SDK on inside a test that expects it off.
  "VITE_OBSERVABILITY_ENDPOINT",
  "VITE_OBSERVABILITY_INGEST_KEY",
  "VITE_OBSERVABILITY_UI_URL",
  "VITE_OBSERVABILITY_ENVIRONMENT",
  "VITE_OBSERVABILITY_PRIVACY_MODE",
  "VITE_OBSERVABILITY_CONSOLE_CAPTURE",
];

/**
 * Point the runtime config at an explicit set of values, the same shape the
 * release pipeline injects, and clear the module registry so the next dynamic
 * import of a module that reads a flag at module scope sees them.
 *
 * Call it before `await import(...)`, and undo it with `vi.unstubAllGlobals()`
 * plus `vi.unstubAllEnvs()` in an afterEach.
 */
export const stubRuntimeConfig = (
  config: Partial<Record<ConfigKey, string>>,
) => {
  blankBuildTimeEnv();
  vi.stubGlobal("window", { __EVE_CONFIG__: config });
};

/**
 * Blanks the build-time values and clears the module registry, without a
 * window: for tests that render in plain Node and only need the machine's
 * VITE_FEATURE_* out of the way (every flag at its code default). Undo with
 * `vi.unstubAllEnvs()`.
 */
export const blankBuildTimeEnv = () => {
  vi.resetModules();
  for (const key of BUILD_TIME_ENV_KEYS) {
    vi.stubEnv(key, "");
  }
};
