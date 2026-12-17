export type MessageRequestMode = "stream" | "sync";

export type MessageRequestTarget = {
  url: string;
  extraPayload: {
    public_mcp_servers?: string[];
    auto_select?: boolean;
    skills?: string[];
  };
};

/**
 * Resolve the backend endpoint a chat message should hit, and any extra
 * payload fields it needs. Every new turn goes to the agentic pipeline: the
 * classic routes (`stream_messages`, `messages`) are deprecated (backend #307)
 * and no longer called, whatever FEATURE_AGENTIC_CHAT says.
 *
 * `mcpServers` only controls `public_mcp_servers`, and it carries
 * eve_retrieval by default (utilities/mcpServers.ts). An empty list means the
 * user switched everything off: the field is omitted, the graph runs with zero
 * tools and does not retrieve. FEATURE_TOOLKITS gates the Toolkits sidebar, not
 * this URL.
 *
 * `skills` is names only (utilities/skills.ts), the ones switched on in the
 * Toolkits panel. A non-empty list is sent as `skills` beside
 * `public_mcp_servers`. An empty list omits the field. The server keeps the
 * skills from the conversation's first turn, so a later toggle applies to
 * the next new conversation. File bodies are not part of this field.
 *
 * `mcpAuto` (the toolkits browser's Auto) adds `auto_select: true`: the
 * server attaches every toolkit the user can use and ignores the list. The
 * list still goes along, so a backend without auto mode uses the user's own
 * choice instead of no tools.
 */
export function resolveMessageEndpoint(
  conversationId: string | undefined,
  mcpServers: string[],
  skills: string[],
  mode: MessageRequestMode,
  mcpAuto = false,
): MessageRequestTarget {
  const base = `/conversations/${conversationId}`;
  const path =
    mode === "stream" ? "stream-generate-agentic" : "generate-agentic";

  const extraPayload: MessageRequestTarget["extraPayload"] = {};
  if (mcpServers.length > 0) extraPayload.public_mcp_servers = mcpServers;
  if (mcpAuto) extraPayload.auto_select = true;
  if (skills.length > 0) extraPayload.skills = skills;

  return {
    url: `${base}/${path}`,
    extraPayload,
  };
}
