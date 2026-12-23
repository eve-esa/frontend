import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  LOCAL_STORAGE_MCP_SERVERS,
  LOCAL_STORAGE_MCP_SERVERS_AUTO,
} from "@/utilities/localStorage";
import {
  getStoredMcpServerNames,
  isMcpAutoMode,
  setMcpAutoMode,
  setMcpServersSelected,
  toggleMcpServerSelection,
} from "@/utilities/mcpServers";
import {
  getStoredStringArrayRaw,
  subscribeStoredStringArray,
} from "@/utilities/storedStringArray";

/**
 * The user's toolkit choice, shared by every view that shows the switches (the
 * side panel and the toolkits browser). A switch flipped in one shows in the
 * other at once, and both write the storage that a turn reads.
 */
export const useMcpServerSelection = () => {
  // The raw string is the snapshot: it is stable between writes, where the
  // parsed array would be a new object on every read.
  const raw = useSyncExternalStore(
    (onChange) => subscribeStoredStringArray(LOCAL_STORAGE_MCP_SERVERS, onChange),
    () => getStoredStringArrayRaw(LOCAL_STORAGE_MCP_SERVERS),
    () => "",
  );

  const selected = useMemo(() => getStoredMcpServerNames(), [raw]);

  const isSelected = useCallback(
    (name: string) => selected.includes(name),
    [selected],
  );
  const toggle = useCallback(
    (name: string) => toggleMcpServerSelection(getStoredMcpServerNames(), name),
    [],
  );

  const setMany = useCallback(
    (names: string[], on: boolean) =>
      setMcpServersSelected(getStoredMcpServerNames(), names, on),
    [],
  );

  return { selected, isSelected, toggle, setMany };
};

/** Auto mode (utilities/mcpServers), shared by the toolkits browser and the side panel. */
export const useMcpAutoMode = () => {
  const raw = useSyncExternalStore(
    (onChange) =>
      subscribeStoredStringArray(LOCAL_STORAGE_MCP_SERVERS_AUTO, onChange),
    () => getStoredStringArrayRaw(LOCAL_STORAGE_MCP_SERVERS_AUTO),
    () => "",
  );
  const auto = useMemo(() => isMcpAutoMode(), [raw]);
  return { auto, setAuto: setMcpAutoMode };
};
