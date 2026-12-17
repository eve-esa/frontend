import { useCallback, useMemo, useSyncExternalStore } from "react";
import { LOCAL_STORAGE_SKILLS } from "@/utilities/localStorage";
import {
  getSelectedSkillNames,
  setSkillsSelected,
  toggleSkillSelection,
} from "@/utilities/skills";
import {
  getStoredStringArrayRaw,
  subscribeStoredStringArray,
} from "@/utilities/storedStringArray";

/**
 * The user's skill choice, shared by the Skills panel and the toolkits browser,
 * like useMcpServerSelection for toolkits.
 */
export const useSkillSelection = () => {
  const raw = useSyncExternalStore(
    (onChange) => subscribeStoredStringArray(LOCAL_STORAGE_SKILLS, onChange),
    () => getStoredStringArrayRaw(LOCAL_STORAGE_SKILLS),
    () => "",
  );

  const selected = useMemo(() => getSelectedSkillNames(), [raw]);

  const isSelected = useCallback(
    (name: string) => selected.includes(name),
    [selected],
  );
  const toggle = useCallback(
    (name: string) => toggleSkillSelection(getSelectedSkillNames(), name),
    [],
  );
  const setMany = useCallback(
    (names: string[], on: boolean) =>
      setSkillsSelected(getSelectedSkillNames(), names, on),
    [],
  );

  return { selected, isSelected, toggle, setMany };
};
