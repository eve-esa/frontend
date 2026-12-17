import { LOCAL_STORAGE_SKILLS } from "./localStorage";
import { setStoredStringArray } from "./storedStringArray";

// Names the user switched on in the Skills section. A missing key stays
// empty. A stored [] stays empty. Unlike MCP servers, there is no default
// name, and this key is not `mcp_servers`.
export function getSelectedSkillNames(): string[] {
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_SKILLS);
    if (!stored) return [];

    const parsed = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((name): name is string => typeof name === "string")
      : [];
  } catch {
    return [];
  }
}

export function toggleSkillSelection(
  currentNames: string[],
  skillName: string,
): string[] {
  const newNames = currentNames.includes(skillName)
    ? currentNames.filter((name) => name !== skillName)
    : [...currentNames, skillName];

  // Through the shared store so the Skills panel and the toolkits browser stay in step.
  setStoredStringArray(LOCAL_STORAGE_SKILLS, newNames);
  return newNames;
}

/** Switches several skills on or off at once (the browser's Enable all / Disable all). */
export function setSkillsSelected(
  currentNames: string[],
  names: string[],
  selected: boolean,
): string[] {
  const newNames = selected
    ? [...currentNames, ...names.filter((name) => !currentNames.includes(name))]
    : currentNames.filter((name) => !names.includes(name));
  setStoredStringArray(LOCAL_STORAGE_SKILLS, newNames);
  return newNames;
}
