import {
  LOCAL_STORAGE_LLM_TYPE,
  LOCAL_STORAGE_MODEL_SELECTION,
} from "@/utilities/localStorage";
import type {
  ModelListResponse,
  ModelSelection,
  PlatformModel,
} from "@/types";

export const DEFAULT_MODEL_SELECTION: ModelSelection = {
  type: "platform",
  id: "eve-instruct",
};

/** Shown next to a platform model the health check finds down. */
export const UNAVAILABLE_MODEL_HINT = "Temporarily unavailable";

/** A platform model can be picked unless the backend says it is down. */
export function isPlatformModelAvailable(model: PlatformModel): boolean {
  return model.available !== false;
}

function resolveDefaultModelSelection(
  models?: ModelListResponse,
): ModelSelection {
  // The backend owns the default: /models lists platform models in order and
  // the first one is it, skipping one that is down right now.
  const first =
    models?.platform.find(isPlatformModelAvailable) ?? models?.platform[0];
  if (first) {
    return { type: "platform", id: first.id };
  }
  return DEFAULT_MODEL_SELECTION;
}

function mapLegacyLlmTypeToSelection(
  llmType: string,
  platformModels: PlatformModel[] = [],
): ModelSelection {
  const match = platformModels.find((model) => model.llm_type === llmType);
  if (match) {
    return { type: "platform", id: match.id };
  }
  return DEFAULT_MODEL_SELECTION;
}

export function parseModelSelection(raw: string | null): ModelSelection {
  if (!raw) return DEFAULT_MODEL_SELECTION;
  try {
    const parsed = JSON.parse(raw) as ModelSelection;
    if (
      (parsed.type === "platform" || parsed.type === "custom") &&
      typeof parsed.id === "string" &&
      parsed.id.length > 0
    ) {
      return parsed;
    }
  } catch {
    // Invalid JSON in model_selection
  }
  return DEFAULT_MODEL_SELECTION;
}

export function getStoredModelSelection(
  models?: ModelListResponse,
): ModelSelection {
  const stored = localStorage.getItem(LOCAL_STORAGE_MODEL_SELECTION);
  if (stored) {
    return parseModelSelection(stored);
  }

  const legacyLlmType = localStorage.getItem(LOCAL_STORAGE_LLM_TYPE);
  if (!legacyLlmType) {
    return resolveDefaultModelSelection(models);
  }

  const selection = mapLegacyLlmTypeToSelection(
    legacyLlmType,
    models?.platform ?? [],
  );

  if (models?.platform?.length) {
    // Store what the user had, even a model that is down for now; a send
    // reconciles it to an available one.
    const migrated = persistableModelSelection(selection, models);
    setStoredModelSelection(migrated);
    localStorage.removeItem(LOCAL_STORAGE_LLM_TYPE);
    return migrated;
  }

  return selection;
}

export function setStoredModelSelection(selection: ModelSelection): void {
  localStorage.setItem(LOCAL_STORAGE_MODEL_SELECTION, JSON.stringify(selection));
}

export function modelSelectionToValue(selection: ModelSelection): string {
  return `${selection.type}:${selection.id}`;
}

export function parseModelSelectionValue(value: string): ModelSelection {
  const [type, ...rest] = value.split(":");
  const id = rest.join(":");
  if ((type === "platform" || type === "custom") && id) {
    return { type, id };
  }
  return DEFAULT_MODEL_SELECTION;
}

/**
 * Whether the list still offers the model at all, down or not. A model that is
 * only down right now is listed; a deleted custom model is not.
 */
export function isModelSelectionListed(
  selection: ModelSelection,
  models?: ModelListResponse,
): boolean {
  if (!models) return true;
  const list = selection.type === "platform" ? models.platform : models.custom;
  return list.some((model) => model.id === selection.id);
}

/** Whether a message can go to the model now: listed, and not down. */
export function isModelSelectionAvailable(
  selection: ModelSelection,
  models?: ModelListResponse,
): boolean {
  if (!models) return true;
  if (selection.type === "platform") {
    return models.platform.some(
      (model) => model.id === selection.id && isPlatformModelAvailable(model),
    );
  }
  return models.custom.some((model) => model.id === selection.id);
}

export function resolvePlatformLlmType(
  platformId: string,
  platformModels: PlatformModel[] = [],
): string {
  return platformModels.find((model) => model.id === platformId)?.llm_type ?? "main";
}

export function modelSelectionToPayload(
  selection: ModelSelection,
  models?: ModelListResponse,
): {
  llm_type?: string;
  custom_model_id?: string;
} {
  if (selection.type === "custom") {
    return { custom_model_id: selection.id };
  }
  return {
    llm_type: resolvePlatformLlmType(selection.id, models?.platform),
  };
}

export function resolveCustomModelDisplayName(
  customModelId: string,
  models?: ModelListResponse,
): string | null {
  return (
    models?.custom.find((model) => model.id === customModelId)?.display_name ??
    null
  );
}

/** The model list with the custom (bring-your-own-key) models removed. */
export function withoutCustomModels(
  models?: ModelListResponse,
): ModelListResponse | undefined {
  return models && { ...models, custom: [] };
}

/**
 * The choice to keep in local storage. A model that is only down for now stays,
 * so the user's pick comes back with it; reconcileModelSelection picks the
 * model a message goes to meanwhile. A model gone from the list moves to the
 * backend's default, the first platform model, down or not.
 */
export function persistableModelSelection(
  selection: ModelSelection,
  models?: ModelListResponse,
): ModelSelection {
  if (!models || isModelSelectionListed(selection, models)) {
    return selection;
  }
  const first = models.platform[0];
  return first ? { type: "platform", id: first.id } : DEFAULT_MODEL_SELECTION;
}

/** The model a message goes to now: the choice, or the first available model when it is gone or down. */
export function reconcileModelSelection(
  selection: ModelSelection,
  models?: ModelListResponse,
): ModelSelection {
  if (!models || isModelSelectionAvailable(selection, models)) {
    return selection;
  }
  return resolveDefaultModelSelection(models);
}
