import type { AxiosError } from "axios";
import { z } from "zod";

// One entry of `message.trace` (also on the SSE `final` event), as the backend
// persists it. Every field is optional on purpose: legacy traces predate
// `started_at_s` and carry near-zero `latency_s`, and nothing here is
// validated on the way in. Read it through `normalizeTrace` in
// utilities/agentTrace.ts, never field by field in a component.
export type AgenticTraceRole =
  | "assistant"
  | "tool"
  | "user"
  | "system"
  | "unknown";

export type AgenticTraceToolCall = {
  name?: string;
  args?: Record<string, unknown>;
  id?: string;
};

export type AgenticTraceStep = {
  node?: string;
  role?: AgenticTraceRole | (string & {});
  // Duration of the step, in seconds. Wrong (near zero) on legacy traces.
  latency_s?: number;
  // Offset of the step from the start of the generation, in seconds. Its
  // absence is what marks a legacy trace.
  started_at_s?: number;
  id?: string;
  // Agent and final answer: markdown. Tool: the tool result as a plain
  // string (JSON text when the tool returns JSON), or on legacy traces the
  // Python repr of the MCP content blocks.
  content?: unknown;
  tool_calls?: AgenticTraceToolCall[];
  response_metadata?: {
    finish_reason?: string;
    model_name?: string;
    model_provider?: string;
  };
  usage_metadata?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
  // Tool steps only.
  name?: string;
  tool_call_id?: string;
  status?: "success" | "error" | (string & {});
  [key: string]: unknown;
};

// One MCP tool invocation within the streaming turn: appended as "running" on
// a tool_call event and flipped to "done" by the matching tool_result. `tool`
// and `query` come from the structured event fields newer backends emit, so
// both are optional. `server` is the MCP server the tool belongs to, resolved
// against the servers selected for the turn when the event arrives.
export type ToolActivityEntry = {
  label: string;
  /** Present only for a completed parse. Null when the parser supplied no clock. */
  documentParseS?: number | null;
  tool?: string;
  query?: string;
  server?: string;
  state: "running" | "done";
  // Optional fields of newer frames (inline agent steps). Each is set only
  // when the frame carries it, so older backends keep the shape above.
  id?: string;
  args?: unknown;
  preview?: string;
  status?: "ok" | "error" | "timeout" | "cancelled";
  kind?: string;
  /** Step id of the first attempt when this call retries a failed one. */
  retryOf?: string;
  errorCode?: string;
  model?: string;
  argsTruncated?: boolean;
  subagentName?: string;
  /** `model_fallback` frame: the chain moved to another model. */
  modelFrom?: string;
  modelTo?: string;
  fallbackReason?: string;
  /** Why the model failed, in the provider's words (`model_fallback.detail`). */
  fallbackDetail?: string;
  tier?: string;
  durationMs?: number;
  attempt?: number;
  skillName?: string;
  modelFallback?: string;
  subagentRunId?: string;
  startedAtMs?: number;
  endedAtMs?: number;
  /**
   * The collections the request sent. The backend forces them on a retrieval
   * call over whatever the model wrote, so they name what it searches.
   */
  requestCollections?: { public_collections: string[]; private_collections: string[] };
};

export type Document = {
  id: string | number;
  text: string;
  collection_name: string;
  payload: {
    title: string;
    url: string;
    text?: string;
    content?: string;
  };
  metadata: {
    // Set on every chunk of a private upload: the id of the uploaded document.
    document_id?: string | null;
    additionalMetadata: {
      link: string;
      title: string;
      journalTitle: string;
      citationLine: string;
    };
  };
};

export type MessageType = {
  conversation_id: string;
  feedback: string | null;
  id: string;
  input: string;
  output: string;
  stopped?: boolean;
  timestamp: Date;
  documents: Document[];
  // Whether the backend used retrieval or tools for this turn.
  use_rag?: boolean;
  // Images attached to the user turn. Stored in the canonical frontend shape
  // (`ImageAttachment`) for optimistic messages, but the backend persists them
  // with different keys (`image_id`/`size_bytes`) — see `RawMessageAttachment`
  // and `toImageAttachment` in `utilities/attachments.ts`.
  attachments?: RawMessageAttachment[];
  // Ids of artifacts (uploads or MCP-generated images) associated with this
  // message, per the final SSE event / message response. Lets the persisted
  // message state know about its artifacts without waiting for the
  // onSettled refetch.
  artifact_ids?: string[];
  // OpenTelemetry trace id of the generation, null with backend telemetry off.
  // Read by the bug report as a fallback when no stream ran in this page.
  trace_id?: string | null;
  answer?: string;
  was_copied?: boolean;
  query?: string;
  hallucination?: {
    label: number;
    reason: string | null;
    rewritten_question: string | null;
    final_answer: string | null;
    // Hallucination-specific feedback state
    feedback?: string | null;
    feedback_reason?: string | null;
    was_copied?: boolean;
    latencies: {
      detect: number | null;
      rewrite: number | null;
      final_answer: number | null;
      total: number | null;
    };
    top_k_retrieved_docs?: Document[] | null;
  } | null;
  // Transient notices to show before the final answer while streaming
  pre_answer_notices?: string[];
  // "Reading paper.pdf…" while the documents sent with this turn are parsed,
  // before the stream starts. Its own field, not a pre-answer notice: the
  // agent steps block replaces those notices, and this wait must still show.
  // Exists only on the optimistic temp message; never persisted.
  reading_documents?: string;
  // Live MCP tool activity for the streaming turn (agentic pipeline only).
  // Exists only on the optimistic temp message; never persisted.
  tool_activity?: ToolActivityEntry[];
  // True while the deep agent compresses older history (summarizing SSE
  // event). Exists only on the optimistic temp message; never persisted
  // and never part of the answer text.
  summarizing?: boolean;
  trace?: AgenticTraceStep[] | null;
  request_input: {
    llm_type: string | null;
    custom_model_id?: string | null;
  };
  metadata?: {
    generated_model_name: string | null;
    latencies: {
      guardrail_latency: number | null;
      rag_decision_latency: number | null;
      reranking_latency: number | null;
      query_embedding_latency: number | null;
      qdrant_retrieval_latency: number | null;
      mcp_retrieval_latency: number | null;
      base_generation_latency: number | null;
      fallback_latency: number | null;
      hallucination_latency: number | null;
      total_latency: number | null;
      first_token_latency?: number | null;
    };
    prompts: {
      source?: string;
      guardrail_prompt: string | null;
      guardrail_result: string | null;
      is_rag_prompt: string | null;
      rag_decision_result: {
        use_rag: boolean;
        reason: string;
        requery: string;
      };
      generation_prompt: string | null;
      custom_model_display_name?: string | null;
      custom_model_name?: string | null;
      agentic_llm_resolved?: string | null;
      used_fallback_llm?: boolean | null;
      /** Why the chosen model failed when the fallback answered. */
      fallback_reason?: string | null;
    };
    // The platform endpoint that answered (llm_type, e.g. "eve_jsc").
    endpoint?: {
      answered?: string | null;
    } | null;
    // Inline citations (backend FEATURE_INLINE_CITATIONS, agentic streamed
    // turns): the cited Sources with their marker number and offsets, and
    // the uncited rest. Read through `normalizeCitations` and
    // `normalizeRetrieved` in utilities/citations.ts.
    citations?: unknown;
    sources_retrieved?: unknown;
    // Written by the backend when generation failed; its presence is the
    // frontend's signal that empty output means failure, not an empty answer.
    // Unknown codes must be treated as upstream_error.
    error?: {
      code?: "timeout" | "turn_deadline" | "upstream_error" | "empty_answer" | string;
      type?: string;
      message?: string;
      // The limit that was hit, in seconds, when the backend knows it.
      limit_s?: number;
    };
  };
};

export type ChaMessageType = {
  id: string;
  name: string;
  timestamp: Date;
  user_id: string;
  stopped?: boolean;
  // Id of the assistant message the backend is still generating for this
  // conversation. Null when none runs or the backend cannot tell, absent on
  // older backends.
  active_message_id?: string | null;
  messages: MessageType[];
};

export type DetailsError = {
  msg: string;
};

// Structured error detail the backend sends for a refusal that has its own
// user-facing message: the create throttle (429) and the active-key cap
// (409). `code` lets a caller branch on the specific refusal (see
// `isApiKeyLimitError`) without parsing `message`.
export type ApiErrorDetail = {
  code: string;
  message?: string;
  limit?: number;
};

export type ApiError = AxiosError<{
  detail: string | DetailsError[] | ApiErrorDetail;
}>;

export type Meta = {
  current_page: number;
  has_next: boolean;
  total_count: number;
  total_pages: number;
};

export const OptionSchema = z.object({
  label: z.string(),
  value: z.string(),
});

export type OptionType = z.infer<typeof OptionSchema>;

export enum LLMType {
  Main = "main",
  Mistral = "mistral",
  Satcom_Small = "satcom_small",
  Satcom_Large = "satcom_large",
  EVE_JSC = "eve_jsc"
}

export enum LLMTypeLabel {
  Main = "EVE Instruct",
  Mistral = "Mistral Medium",
  Satcom_Small = "SatcomLLM - Small",
  Satcom_Large = "SatcomLLM - Large",
  EVE_JSC = "EVE-JSC"
}

export type PlatformModel = {
  id: string;
  llm_type: string;
  display_name: string;
  description?: string | null;
  /** False while the backend's model health check finds the model down. Absent means available. */
  available?: boolean;
};

/** What the backend knows about a model, each field absent or null when unknown. */
export type ModelMetadata = {
  context_window?: number | null;
  max_output_tokens?: number | null;
  input_cost_per_mtok?: number | null;
  output_cost_per_mtok?: number | null;
  reasoning?: boolean | null;
  tool_call?: boolean | null;
  vision?: boolean | null;
};

export type ProviderCatalogModel = ModelMetadata & {
  id: string;
  display_name: string;
  model_name: string;
};

/** One model the provider lists for a key (`POST /users/custom-models/available`). */
export type AvailableModel = ModelMetadata & {
  model_name: string;
  display_name: string;
};

export type AvailableModelsResponse = {
  models: AvailableModel[];
};

export type ProviderCatalog = {
  id: string;
  display_name: string;
  models: ProviderCatalogModel[];
};

export type CustomModel = {
  id: string;
  display_name: string;
  provider_id: string;
  catalog_model_id: string;
  provider_display_name: string;
  model_display_name: string;
  model_name: string;
  has_api_key: boolean;
  created_at: string;
  updated_at: string;
};

export type ModelListResponse = {
  platform: PlatformModel[];
  providers: ProviderCatalog[];
  custom: CustomModel[];
};

// ─── API keys ─────────────────────────────────────────────────────────────

export type ApiKeyStatus = "active" | "expired" | "revoked";

// How the key came to exist: through a browser sign-in, or created by
// another `eve_` key (`created_by_key_id` then names the parent). Legacy
// rows predating this feature carry `null` for both.
export type ApiKeyCreatedVia = "oidc" | "api_key" | null;

// The parent key's own record, embedded on a child/grandchild item so the
// UI can show provenance ("Created via API key eve_...d4e5f6") without a
// second request. `token_suffix` is null when the parent itself predates
// the suffix column.
export type ApiKeyParent = {
  id: string;
  name: string;
  token_suffix: string | null;
  status: ApiKeyStatus;
};

// One row of GET /users/api-keys. Datetimes are ISO strings with a
// timezone; never the raw secret, which only the create response carries.
export type ApiKey = {
  id: string;
  name: string;
  token_suffix: string | null;
  status: ApiKeyStatus;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_via: ApiKeyCreatedVia;
  created_by_key_id: string | null;
  created_by: ApiKeyParent | null;
  is_current: boolean;
};

// Response of POST /users/api-keys: a list item plus the raw secret, shown
// exactly once. Never persisted, never logged, never read from
// `mutation.data` (see the create mutation's secret-hygiene comment).
export type CreatedApiKey = ApiKey & { token: string };

// models: /v1, retrieve: document search, toolkits: /mcp.
export type ApiKeyUsageKind = "models" | "chat" | "retrieve" | "toolkits" | "upload";

export type ApiKeyUsageCount = { requests: number; tokens: number };

export type ApiKeyUsage = ApiKeyUsageCount & {
  id: string;
  by_kind: Partial<Record<ApiKeyUsageKind, ApiKeyUsageCount>>;
};

// GET /users/api-keys/usage. Keys, days and models without calls are left out.
// `period_end` is when the budget resets, null when the range is not the
// budget period; `days` is 7 or 30 when the last days were asked for;
// `range_end` is the end of a custom range.
export type ApiKeysUsageResponse = {
  period_start: string;
  period_end: string | null;
  days?: number | null;
  range_end?: string | null;
  keys: ApiKeyUsage[];
  by_day?: (ApiKeyUsageCount & { date: string })[];
  by_model?: ApiKeyUsageModel[];
  models?: string[];
};

// The provider's counts for one model, over every model call of the keys' requests.
export type ApiKeyUsageModel = {
  model: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
};

// The range the usage covers: the budget period, the last 7 or 30 days, or two dates.
export type ApiKeyUsageRange = "period" | "7" | "30" | "custom";

// What the usage view shows. Dates are YYYY-MM-DD in the user's time zone,
// both included; an empty key or model means all.
export type ApiKeyUsageFilters = {
  range: ApiKeyUsageRange;
  from?: string;
  to?: string;
  keyId?: string;
  model?: string;
};

export type ApiKeyUsageOutcome = "success" | "error";

// One call of GET /users/api-keys/usage/log. Status and duration are null on
// calls recorded before they were.
export type ApiKeyUsageLogItem = {
  id: string;
  timestamp: string;
  api_key_id: string | null;
  kind: ApiKeyUsageKind;
  detail: string | null;
  tokens: number;
  status_code: number | null;
  outcome: ApiKeyUsageOutcome | "unknown" | null;
  latency_ms: number | null;
};

export type ApiKeyUsageLogResponse = {
  items: ApiKeyUsageLogItem[];
  next_before: string | null;
};

// Body of POST /users/api-keys. Every field optional: an omitted name gets
// a generated one server side, and an omitted `expires_in_days` gets the
// server default (90 days) rather than "never" (only an explicit `null`
// means no expiration). `expires_at` is never sent by this client.
export type CreateApiKeyBody = {
  name?: string;
  expires_in_days?: number | null;
};

export type ModelSelection =
  | { type: "platform"; id: string }
  | { type: "custom"; id: string };

// ─── Image attachments ───────────────────────────────────────────────────────

// Canonical attachment shape used throughout the frontend UI.
export type ImageAttachment = {
  id: string;
  url: string;
  filename: string;
  content_type: string;
  size?: number;
};

// Raw attachment as persisted / returned by the backend on GET /conversations.
// Backend keys differ from `ImageAttachment` (image_id -> id, size_bytes -> size),
// so message attachments may arrive in either shape. `toImageAttachment` in
// `utilities/attachments.ts` normalizes both. `ImageAttachment` is assignable to
// this type, which is why optimistic messages can carry the canonical shape.
export type RawMessageAttachment = {
  id?: string;
  image_id?: string;
  /** Set on the chip of a conversation document sent with the message. */
  document_id?: string;
  /** "document" on a conversation document the backend stored with the message. */
  kind?: string;
  pages?: number | null;
  parser?: string | null;
  /** How long the parser read the document, for its step after a reload. */
  parse_seconds?: number | null;
  url: string;
  filename: string;
  content_type: string;
  size?: number;
  size_bytes?: number;
};

// Response of POST /artifacts.
export type ImageUploadResponse = {
  id: string;
  url: string;
  markdown: string;
  filename: string;
  content_type: string;
  size_bytes: number;
};

// How an artifact came to exist: uploaded directly by the user, or produced by
// an MCP tool call. Deletion is only allowed for "upload" (backend 403s
// otherwise), so the UI hides the delete button for "mcp_tool" items.
export type ArtifactSource = {
  type: "mcp_tool" | "upload";
  mcp_server?: string;
  tool_name?: string;
};

// Item returned by the paginated GET /artifacts (Artifacts gallery).
export type ImageAsset = {
  id: string;
  url?: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  conversation_id?: string | null;
  timestamp?: string;
  source?: ArtifactSource;
};

export const ACCEPTED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];

// Client-side mirror of the backend's upload allowlist (see
// ARTIFACT_UPLOAD_ALLOWED_TYPES): images plus pdf/csv/txt/json/geojson.
// Validation accepts a file by MIME type OR extension because browsers
// report an empty MIME type for extensions they don't know (e.g. .geojson).
export const ACCEPTED_UPLOAD_MIME_TYPES = [
  ...ACCEPTED_IMAGE_TYPES,
  "application/pdf",
  "text/csv",
  "text/plain",
  "application/json",
  "application/geo+json",
];

export const ACCEPTED_UPLOAD_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".pdf",
  ".csv",
  ".txt",
  ".json",
  ".geojson",
];

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

/** `GET /conversations/{id}/sandbox`: the pool record, not a provider check. */
export type SandboxStatus = "disabled" | "none" | "idle" | "busy";

export type Sandbox = {
  status: SandboxStatus;
  provider: string | null;
  sandbox_id: string | null;
  inflight: number;
  created_at: string | null;
  expires_at: string | null;
  idle_deadline: string | null;
  skills_digest: string | null;
};

/** One row of `GET /conversations/{id}/files` or `/sandbox/files`. */
export type FileEntry = {
  path: string;
  size: number;
  modified_at: string | null;
};

export type FileListing = {
  items: FileEntry[];
  truncated: boolean;
};
