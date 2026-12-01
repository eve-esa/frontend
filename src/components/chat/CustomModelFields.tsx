import type { ReactNode, Ref } from "react";
import { Input } from "@/components/ui/Input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";
import { describeModel } from "@/utilities/customModelForm";
import type { CustomModelForm } from "./useCustomModelForm";

// Styled like the Input fields beside it: in light it keeps their white fill, edge and
// placeholder grey, not the trigger's highlight fill.
const SELECT_TRIGGER_CLASS =
  "h-12 bg-primary-200 border border-control shadow-xs in-data-[theme=light]:shadow-none text-natural-100 data-[placeholder]:text-natural-200 in-data-[theme=light]:bg-primary-200 in-data-[theme=light]:[--color-placeholder:inherit]";

type Props = {
  model: CustomModelForm;
  /** Focus target for the caller: the first field, the provider select. */
  nameRef?: Ref<HTMLButtonElement>;
  /**
   * Set: every field gets a label, an id and a `<prefix>-<field>` testid, and the API key a hint
   * (the Settings page). Unset: bare fields with placeholders (the custom models dialog).
   */
  idPrefix?: string;
};

/**
 * The three fields of the custom model form, in the order the user fills them: provider, API key,
 * model. The model list is the provider's own for that key. Each option shows its name and its
 * `model_name` on a muted second line, and a muted line under the select gives the context window,
 * price and capabilities the backend knows for the chosen model. Put them inside a flex column in
 * a `<form>`, the buttons belong to the caller.
 */
export const CustomModelFields = ({ model, nameRef, idPrefix }: Props) => {
  const {
    providers,
    editing,
    form,
    models,
    isLoadingModels,
    keyError,
    setProvider,
    setApiKey,
    setModelName,
    onKeyBlur,
    loadListOnEnter,
    providerSelectOpen,
    setProviderSelectOpen,
    catalogSelectOpen,
    setCatalogSelectOpen,
  } = model;

  const labelled = Boolean(idPrefix);
  // The testids of the key error and the model details exist in both layouts.
  const testPrefix = idPrefix ?? "custom-model";
  const ids = (field: string) =>
    idPrefix ? { id: `${idPrefix}-${field}`, "data-testid": `${idPrefix}-${field}` } : {};
  const field = (name: string, label: string, children: ReactNode) =>
    labelled ? (
      <div className="flex flex-col gap-2">
        <label htmlFor={`${idPrefix}-${name}`} className="font-['NotesESA'] text-sm">
          {label}
        </label>
        {children}
      </div>
    ) : (
      children
    );
  const hintId = `${idPrefix}-api-key-hint`;
  const errorId = `${testPrefix}-key-error`;
  const detailsId = `${testPrefix}-model-details`;

  const selected = models.find((item) => item.model_name === form.model_name);
  const modelPlaceholder = isLoadingModels
    ? "Loading models"
    : editing
      ? "Model"
      : "Enter your API key to list models";
  // The trigger shows the name alone: the option text carries the model_name line too, which the
  // select would otherwise copy into the trigger.
  const details = selected ? describeModel(selected) : [];
  const modelValue = isLoadingModels
    ? "Loading models"
    : selected
      ? selected.display_name
      : undefined;

  return (
    <>
      {field(
        "provider",
        "Provider",
        <Select
          open={providerSelectOpen}
          onOpenChange={setProviderSelectOpen}
          value={form.provider_id}
          onValueChange={(providerId) => {
            // Radix's hidden native select emits "" on remount, no item
            // carries that value, so persisting it would blank the field.
            if (!providerId || providerId === form.provider_id) return;
            setProvider(providerId);
          }}
          disabled={Boolean(editing)}
        >
          <SelectTrigger
            {...ids("provider")}
            ref={nameRef}
            className={SELECT_TRIGGER_CLASS}
          >
            <SelectValue placeholder="Provider" />
          </SelectTrigger>
          <SelectContent portalled={false}>
            {providers.map((provider) => (
              <SelectItem key={provider.id} value={provider.id}>
                {provider.display_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {field(
        "api-key",
        "API key",
        <>
          <Input
            {...ids("api-key")}
            type="password"
            name="eve-custom-model-api-key"
            autoComplete="new-password"
            data-private
            data-1p-ignore="true"
            data-lpignore="true"
            aria-describedby={
              [labelled ? hintId : null, keyError ? errorId : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            aria-invalid={keyError ? true : undefined}
            className="placeholder:text-natural-200"
            placeholder={
              labelled
                ? undefined
                : editing
                  ? "New API key (leave blank to keep current)"
                  : "API key"
            }
            value={form.api_key}
            onChange={(e) => setApiKey(e.target.value)}
            onBlur={onKeyBlur}
            onKeyDown={loadListOnEnter}
            required={!editing}
          />
          {keyError && (
            <p
              id={errorId}
              role="alert"
              data-testid={`${testPrefix}-key-error`}
              className="text-sm text-danger-300"
            >
              {keyError}
            </p>
          )}
          {labelled && (
            <p id={hintId} className="text-sm text-natural-200">
              {editing
                ? "Leave blank to keep the saved key."
                : "Stored securely. You cannot view it again after saving."}
            </p>
          )}
        </>
      )}
      {field(
        "catalog",
        "Model",
        <>
          <Select
            open={catalogSelectOpen}
            onOpenChange={setCatalogSelectOpen}
            value={form.model_name}
            onValueChange={(modelName) => {
              // Radix's hidden native select emits "" on remount, ignoring it
              // keeps the current model instead of blanking the dropdown and
              // sending an empty model_name the backend rejects.
              if (!modelName) return;
              setModelName(modelName);
            }}
            disabled={isLoadingModels || models.length === 0}
          >
            <SelectTrigger
              {...ids("catalog")}
              aria-describedby={details.length > 0 ? detailsId : undefined}
              className={SELECT_TRIGGER_CLASS}
            >
              <SelectValue placeholder={modelPlaceholder}>{modelValue}</SelectValue>
            </SelectTrigger>
            <SelectContent portalled={false}>
              {models.map((item) => (
                <SelectItem key={item.model_name} value={item.model_name}>
                  <span className="flex min-w-0 flex-col items-start">
                    <span className="max-w-full truncate">{item.display_name}</span>
                    <span className="max-w-full truncate text-xs text-natural-200">
                      {item.model_name}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Text, so keyboard and touch users get what a hover tooltip would hide. */}
          <div id={detailsId} aria-live="polite">
            {selected && details.length > 0 && (
              <p
                data-testid={`${testPrefix}-info-${selected.model_name}`}
                className="flex flex-wrap gap-x-3 text-sm text-natural-200"
              >
                {details.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
};
