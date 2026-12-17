import { TOOLKITS_BROWSER_ENABLED, TOOLKITS_ENABLED } from "./features";
import {
  LOCAL_STORAGE_MCP_SERVERS,
  LOCAL_STORAGE_MCP_SERVERS_AUTO,
} from "./localStorage";
import { setStoredRaw, setStoredStringArray } from "./storedStringArray";

// The knowledge base search. On until the user switches it off: without it the
// agent answers with no sources.
export const DEFAULT_MCP_SERVER_NAMES = ["eve_retrieval"];

// Toolkits whose required credentials are not set. Kept in memory, fed from the
// server list by the sidebar entry (utilities/toolkitCredentials). They are
// left out when a turn is sent, never removed from storage, so the choice
// returns once the credentials are saved.
let blockedNames = new Set<string>();

export function setBlockedMcpServerNames(names: string[]): void {
  blockedNames = new Set(names);
}

// Every enabled toolkit the server lists, fed with the blocked names. Auto mode
// uses it to tell which toolkit a tool call came from.
let knownNames: string[] = [];

export function setKnownMcpServerNames(names: string[]): void {
  knownNames = [...names];
}

/**
 * Auto mode: the agent gets every toolkit the user can use and picks what it
 * needs, so the per-toolkit switches do not apply. Only with the toolkits
 * browser, where it is switched. The stored choice is kept, and returns when
 * auto is switched off.
 */
export function isMcpAutoMode(): boolean {
  if (!TOOLKITS_BROWSER_ENABLED) return false;
  try {
    return localStorage.getItem(LOCAL_STORAGE_MCP_SERVERS_AUTO) === "true";
  } catch {
    return false;
  }
}

export function setMcpAutoMode(on: boolean): void {
  setStoredRaw(LOCAL_STORAGE_MCP_SERVERS_AUTO, on ? "true" : null);
}

/** The user's stored choice, blocked toolkits included. What the switches edit. */
export function getStoredMcpServerNames(): string[] {
  // With toolkits hidden the user cannot choose, so the default applies. The
  // stored names are read past, not deleted, so flipping the flag back
  // restores the user's choice.
  if (!TOOLKITS_ENABLED) return [...DEFAULT_MCP_SERVER_NAMES];

  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_MCP_SERVERS);
    if (!stored) return [...DEFAULT_MCP_SERVER_NAMES];

    // A stored [] is a choice (everything switched off) and stays empty.
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((name): name is string => typeof name === "string")
      : [...DEFAULT_MCP_SERVER_NAMES];
  } catch {
    return [...DEFAULT_MCP_SERVER_NAMES];
  }
}

/** What a turn sends as `public_mcp_servers`: the stored choice without blocked toolkits. */
export function getSelectedMcpServerNames(): string[] {
  return getStoredMcpServerNames().filter((name) => !blockedNames.has(name));
}

/** The toolkits a turn's tool calls can come from: all usable ones in auto mode. */
export function getActiveMcpServerNames(): string[] {
  if (!isMcpAutoMode()) return getSelectedMcpServerNames();
  return knownNames.filter((name) => !blockedNames.has(name));
}

/**
 * Switches several toolkits on or off at once (the browser's Enable all / Disable all). Keeps the
 * order of names already chosen and leaves every name not in `names` as it was.
 */
export function setMcpServersSelected(
  currentNames: string[],
  names: string[],
  selected: boolean,
): string[] {
  const newNames = selected
    ? [...currentNames, ...names.filter((name) => !currentNames.includes(name))]
    : currentNames.filter((name) => !names.includes(name));

  setStoredStringArray(LOCAL_STORAGE_MCP_SERVERS, newNames);
  return newNames;
}

export function toggleMcpServerSelection(
  currentNames: string[],
  serverName: string,
): string[] {
  const newNames = currentNames.includes(serverName)
    ? currentNames.filter((name) => name !== serverName)
    : [...currentNames, serverName];

  // Through the shared store so every open view of the switches (the side
  // panel and the toolkits browser) sees the change at once.
  setStoredStringArray(LOCAL_STORAGE_MCP_SERVERS, newNames);
  return newNames;
}
