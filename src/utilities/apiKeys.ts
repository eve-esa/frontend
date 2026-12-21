import type {
  ApiError,
  ApiErrorDetail,
  ApiKey,
  ApiKeyStatus,
  ApiKeysUsageResponse,
  ApiKeyUsage,
  ApiKeyUsageCount,
  ApiKeyUsageKind,
  CreateApiKeyBody,
} from "@/types";

// Fallback when GET /users/api-keys omits X-API-Key-Limit (an older backend,
// or a header CORS has not exposed yet). Matches the backend default
// (API_KEY_MAX_ACTIVE_PER_USER) so the UI reads correctly even unconfigured.
export const DEFAULT_API_KEY_LIMIT = 10;

export type ExpiryOption = "30" | "90" | "365" | "never";

export const EXPIRY_OPTIONS: { value: ExpiryOption; label: string }[] = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "365 days" },
  { value: "never", label: "No expiration" },
];

export const DEFAULT_EXPIRY: ExpiryOption = "90";

/** `eve_…a1b2c3`, or the bare prefix when a legacy key has no stored suffix. */
export const formatKeyMask = (suffix?: string | null): string =>
  suffix ? `eve_…${suffix}` : "eve_…";

/**
 * Builds the POST /users/api-keys body from the create form. A blank name is
 * omitted rather than sent as "" so the backend's generated default name
 * applies; "No expiration" sends an explicit `null`, distinct from omitting
 * the field (which would take the server's 90-day default). `expires_at` is
 * never sent by this client.
 */
export const buildCreateApiKeyBody = (form: {
  name: string;
  expiry: ExpiryOption;
}): CreateApiKeyBody => {
  const name = form.name.trim();
  return {
    ...(name ? { name } : {}),
    expires_in_days: form.expiry === "never" ? null : Number(form.expiry),
  };
};

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// Renders an ISO datetime as day/month/year in UTC, independent of the
// browser's or the test runner's local timezone. Spelled out by hand rather
// than left to Intl/toLocaleDateString: ICU's en-GB month abbreviation for
// September is "Sept" on some Node builds and "Sep" on others, which would
// make this label (and the tests pinned to it) depend on the ICU data the
// runtime happens to ship.
const formatDate = (iso: string): string => {
  const date = new Date(iso);
  const day = date.getUTCDate();
  const month = SHORT_MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

export const createdLabel = (createdAt: string): string =>
  `Created ${formatDate(createdAt)}`;

export const expiryLabel = (
  expiresAt: string | null,
  status: ApiKeyStatus,
): string => {
  if (!expiresAt) return "No expiration";
  const formatted = formatDate(expiresAt);
  return status === "expired" ? `Expired ${formatted}` : `Expires ${formatted}`;
};

export const lastUsedLabel = (lastUsedAt: string | null): string => {
  if (!lastUsedAt) return "Never used";
  const date = new Date(lastUsedAt);
  const datePart = formatDate(lastUsedAt);
  const timePart = `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
  return `Last used ${datePart}, ${timePart} UTC`;
};

/** A key made with another key is only labelled as such: which key is not shown. */
export const provenanceLabel = (createdByKeyId: string | null): string | null =>
  createdByKeyId ? "via API key" : null;

// Table cells. Elapsed time rather than a calendar day, so "Last used" reads the
// same in every timezone; the exact UTC timestamp goes in the cell's title.
export const lastUsedShort = (lastUsedAt: string | null, now: number): string => {
  if (!lastUsedAt) return "Never";
  const minutes = Math.floor((now - new Date(lastUsedAt).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return formatDate(lastUsedAt);
};

export const expiryShort = (
  expiresAt: string | null,
  status: ApiKeyStatus,
): string => {
  if (status === "expired") return "Expired";
  return expiresAt ? formatDate(expiresAt) : "No expiry";
};

const COUNT = new Intl.NumberFormat("en-US");

/** "1 request, 5,400 tokens". */
export const usageLabel = ({ requests, tokens }: ApiKeyUsageCount): string =>
  `${COUNT.format(requests)} ${requests === 1 ? "request" : "requests"}, ` +
  `${COUNT.format(tokens)} ${tokens === 1 ? "token" : "tokens"}`;

const USAGE_KINDS: [ApiKeyUsageKind, string][] = [
  ["models", "Models (/v1)"],
  ["chat", "Chat"],
  ["retrieve", "Document search"],
  ["toolkits", "Toolkits"],
  ["upload", "File uploads"],
];

/** One line per kind of call the key made, always in the same order. */
export const usageBreakdown = (usage: ApiKeyUsage): { label: string; value: string }[] =>
  USAGE_KINDS.flatMap(([kind, label]) => {
    const count = usage.by_kind[kind];
    return count ? [{ label, value: usageLabel(count) }] : [];
  });

/** The period the usage covers, and when the budget resets. */
export const usagePeriodLabel = (usage: ApiKeysUsageResponse): string =>
  usage.period_end
    ? `Usage since ${formatDate(usage.period_start)}, resets ${formatDate(usage.period_end)}`
    : "Usage in the last 30 days";

/**
 * Counts a key's active descendants (children, grandchildren, …) by walking
 * `created_by_key_id` edges. Used for the delete confirmation's cascade
 * warning, so a revoked descendant is not counted (it is already gone, not
 * something the delete is about to take down), but traversal continues
 * through it, since ITS children may still be active. A visited set makes
 * a cycle (which should never occur server side, but the client should not
 * trust that) terminate instead of looping.
 */
export const countDescendants = (keys: ApiKey[], rootId: string): number => {
  const childrenByParent = new Map<string, ApiKey[]>();
  for (const key of keys) {
    if (!key.created_by_key_id) continue;
    const children = childrenByParent.get(key.created_by_key_id) ?? [];
    children.push(key);
    childrenByParent.set(key.created_by_key_id, children);
  }

  const visited = new Set<string>([rootId]);
  const queue = [...(childrenByParent.get(rootId) ?? [])];
  let count = 0;

  while (queue.length > 0) {
    const key = queue.shift();
    if (!key || visited.has(key.id)) continue;
    visited.add(key.id);
    if (key.status !== "revoked") count += 1;
    queue.push(...(childrenByParent.get(key.id) ?? []));
  }

  return count;
};

export const cascadeWarning = (n: number): string | null =>
  n === 0 ? null : `${n} ${n === 1 ? "key" : "keys"} created with it will be deleted too.`;

export const countActive = (keys: ApiKey[]): number =>
  keys.filter((key) => key.status === "active").length;

/** True for the 409 the active-key cap sends, the one that should disable Create. */
export const isApiKeyLimitError = (error: unknown): boolean => {
  const detail = (error as ApiError | undefined)?.response?.data?.detail;
  return (
    (error as ApiError | undefined)?.response?.status === 409 &&
    typeof detail === "object" &&
    detail !== null &&
    !Array.isArray(detail) &&
    (detail as ApiErrorDetail).code === "api_key_limit_reached"
  );
};

/** A positive integer parsed from X-API-Key-Limit, or the fallback default. */
export const parseLimitHeader = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_API_KEY_LIMIT;
};

/**
 * Resolves the API base URL for the Quickstart the same way
 * axios resolves `baseURL`: a relative value (e.g. "/api") is joined onto
 * the page origin, an absolute one keeps its own origin, and a missing or
 * blank value falls back to the page origin. Always origin + pathname, no
 * trailing slash, so callers can append "/v1/..." directly.
 */
export const resolveApiBaseUrl = (
  apiUrl: string | undefined,
  pageOrigin: string,
): string => {
  try {
    const url = new URL((apiUrl ?? "").trim() || "/", pageOrigin);
    const pathname = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${pathname}`;
  } catch {
    return pageOrigin;
  }
};

export type QuickstartStep = { title: string; code: string };

/** Placeholder shown until the gateway's model list has loaded (or if it fails). */
export const QUICKSTART_MODEL_PLACEHOLDER = "<model id>";

/**
 * The model the Quickstart sets in EVE_MODEL: the first EVE-hosted model the
 * gateway lists (`eve/...`), else whatever it lists first, else null.
 */
export const pickQuickstartModel = (ids: string[]): string | null =>
  ids.find((id) => id.startsWith("eve/")) ?? ids[0] ?? null;

/**
 * The Quickstart: one command per step, each copied on its own, so what the
 * user pastes runs as is. Step 1 sets both environment variables, the key as a
 * placeholder the user replaces and the model as a value that works, so step 3
 * needs no edit. Takes a base URL, never a token: the secret exists only in the
 * reveal view's state, and this is also rendered from the list view where no
 * secret is in scope.
 */
export const buildQuickstartSteps = (
  baseUrl: string,
  model: string | null = null,
): QuickstartStep[] => [
  {
    title: "Set your key and model",
    code: [
      'export EVE_API_KEY="<your API key>"',
      `export EVE_MODEL="${model ?? QUICKSTART_MODEL_PLACEHOLDER}"`,
    ].join("\n"),
  },
  {
    title: "List the models",
    code: [
      `curl ${baseUrl}/v1/models \\`,
      '  -H "Authorization: Bearer $EVE_API_KEY"',
    ].join("\n"),
  },
  {
    title: "Send a chat request",
    code: [
      `curl ${baseUrl}/v1/chat/completions \\`,
      '  -H "Authorization: Bearer $EVE_API_KEY" \\',
      '  -H "Content-Type: application/json" \\',
      '  -d "{\\"model\\": \\"$EVE_MODEL\\", \\"messages\\": [{\\"role\\": \\"user\\", \\"content\\": \\"Hello, EVE\\"}]}"',
    ].join("\n"),
  },
];

export type ShellTokenKind = "command" | "flag" | "string" | "variable" | "operator" | "text";
export type ShellToken = { kind: ShellTokenKind; text: string };

// A double-quoted string (escapes included), a $VAR, a -flag after a space, a
// VAR= assignment name, then `=` or a trailing line continuation.
const SHELL_PATTERN =
  /("(?:\\.|[^"\\])*")|(\$[A-Za-z_]\w*)|((?<=\s)-{1,2}[A-Za-z][\w-]*)|([A-Za-z_]\w*(?==))|(=|\\$)/g;
const SHELL_PATTERN_KINDS: ShellTokenKind[] = ["string", "variable", "flag", "variable", "operator"];
const LEADING_WORD = /^(\s*)([A-Za-z_][\w-]*)(?=\s|$)/;

const pushToken = (tokens: ShellToken[], kind: ShellTokenKind, text: string) => {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last?.kind === kind) last.text += text;
  else tokens.push({ kind, text });
};

/**
 * Splits a Quickstart command into coloured runs, for display only: joining
 * the texts gives back `code` exactly. Covers the shell the Quickstart writes
 * (`export`, `curl` with flags, quoted strings with `$VAR` inside, `\`
 * continuations), not shell in general. The first word of a line that does not
 * continue the previous one is the command.
 */
export const tokenizeShell = (code: string): ShellToken[] => {
  const tokens: ShellToken[] = [];
  let continued = false;
  code.split("\n").forEach((line, index) => {
    if (index > 0) pushToken(tokens, "text", "\n");
    let rest = line;
    const leading = continued ? null : LEADING_WORD.exec(line);
    if (leading) {
      pushToken(tokens, "text", leading[1]);
      pushToken(tokens, "command", leading[2]);
      rest = line.slice(leading[0].length);
    }
    let cursor = 0;
    for (const match of rest.matchAll(SHELL_PATTERN)) {
      pushToken(tokens, "text", rest.slice(cursor, match.index));
      const group = match.slice(1).findIndex((value) => value !== undefined);
      const kind = SHELL_PATTERN_KINDS[group];
      if (kind === "string") {
        // The shell expands $VAR inside double quotes: colour it there too.
        for (const part of match[0].split(/(\$[A-Za-z_]\w*)/)) {
          pushToken(tokens, part.startsWith("$") ? "variable" : "string", part);
        }
      } else {
        pushToken(tokens, kind, match[0]);
      }
      cursor = match.index + match[0].length;
    }
    pushToken(tokens, "text", rest.slice(cursor));
    continued = line.endsWith("\\");
  });
  return tokens;
};
