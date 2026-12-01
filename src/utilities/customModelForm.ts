import type { UpdateCustomModelInput } from "@/services/useCustomModels";
import type { ApiError, ModelMetadata } from "@/types";

export type CustomModelFormState = {
  provider_id: string;
  api_key: string;
  model_name: string;
};

export const emptyCustomModelForm = (): CustomModelFormState => ({
  provider_id: "",
  api_key: "",
  model_name: "",
});

/**
 * Build the PATCH body for editing a custom model, dropping empty fields so the
 * backend keeps the stored value. A blank model_name is rejected by the API and
 * a blank api_key must never overwrite the saved secret. Radix's Select can
 * momentarily blank the model on remount, so omitting empties here backs up the
 * onValueChange guards in the form.
 */
export const buildUpdatePayload = (
  id: string,
  form: CustomModelFormState,
): UpdateCustomModelInput => {
  const payload: UpdateCustomModelInput = { id };
  if (form.model_name) payload.model_name = form.model_name;
  if (form.api_key) payload.api_key = form.api_key;
  return payload;
};

// 200000 -> "200k", 1048576 -> "1M", 32768 -> "32.8k".
const compact = (value: number): string => {
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (value >= 1_000_000) return `${trim(value / 1_000_000)}M`;
  if (value >= 1_000) return `${trim(value / 1_000)}k`;
  return String(value);
};

const price = (value: number): string => `$${Number(value.toFixed(2))}`;

const has = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * The lines of a model's info hint: context window, max output, price per 1M tokens in and out,
 * then the capabilities that are on. A field that is missing or null is left out, so a model the
 * backend knows nothing about has no lines.
 */
export const describeModel = (meta: ModelMetadata): string[] => {
  const lines: string[] = [];
  if (has(meta.context_window)) lines.push(`${compact(meta.context_window)} context`);
  if (has(meta.max_output_tokens)) lines.push(`${compact(meta.max_output_tokens)} max output`);
  const input = has(meta.input_cost_per_mtok) ? meta.input_cost_per_mtok : null;
  const output = has(meta.output_cost_per_mtok) ? meta.output_cost_per_mtok : null;
  if (input !== null && output !== null) {
    lines.push(`${price(input)} / ${price(output)} per 1M tokens in/out`);
  } else if (input !== null) {
    lines.push(`${price(input)} per 1M tokens in`);
  } else if (output !== null) {
    lines.push(`${price(output)} per 1M tokens out`);
  }
  const capabilities = [
    meta.reasoning ? "Reasoning" : null,
    meta.tool_call ? "Tools" : null,
    meta.vision ? "Vision" : null,
  ].filter((item): item is string => item !== null);
  if (capabilities.length > 0) {
    lines.push(
      capabilities.map((item, i) => (i === 0 ? item : item.toLowerCase())).join(", "),
    );
  }
  return lines;
};

/** The `detail.code` of an API error, when the detail is an object. */
export const apiErrorCode = (error: ApiError): string | undefined => {
  const detail = error?.response?.data?.detail;
  return detail && typeof detail === "object" && !Array.isArray(detail)
    ? detail.code
    : undefined;
};

export const CUSTOM_MODEL_EXISTS_COPY = "You already added this model";
