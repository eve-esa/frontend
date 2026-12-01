import type { ReactNode, Ref } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { Input } from "@/components/ui/Input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";
import { Tooltip } from "@/components/ui/Tooltip";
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
 * model. The model list is the provider's own for that key; each option has an info hint with the
 * context window, price and capabilities the backend knows. Put them inside a flex column in a
 * `<form>`; the buttons belong to the caller.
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
    providerSelectOpen,
    setProviderSelectOpen,
    catalogSelectOpen,
    setCatalogSelectOpen,
  } = model;

  const labelled = Boolean(idPrefix);
  // The testids of the key error and the info hints exist in both layouts.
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

  const selected = models.find((item) => item.model_name === form.model_name);
  const modelPlaceholder = isLoadingModels
    ? "Loading models"
    : editing
      ? "Model"
      : "Enter your API key to list models";
  // The trigger shows the name alone: the option's info icon lives in the item text, which the
  // select would otherwise copy into the trigger.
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
            // Radix's hidden native select emits "" on remount; no item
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
        <Select
          open={catalogSelectOpen}
          onOpenChange={setCatalogSelectOpen}
          value={form.model_name}
          onValueChange={(modelName) => {
            // Radix's hidden native select emits "" on remount; ignoring it
            // keeps the current model instead of blanking the dropdown and
            // sending an empty model_name the backend rejects.
            if (!modelName) return;
            setModelName(modelName);
          }}
          disabled={isLoadingModels || models.length === 0}
        >
          <SelectTrigger {...ids("catalog")} className={SELECT_TRIGGER_CLASS}>
            <SelectValue placeholder={modelPlaceholder}>{modelValue}</SelectValue>
          </SelectTrigger>
          <SelectContent portalled={false}>
            {models.map((item) => {
              const info = describeModel(item);
              return (
                <SelectItem key={item.model_name} value={item.model_name}>
                  <span className="truncate">{item.display_name}</span>
                  {info.length > 0 && (
                    <Tooltip
                      disableClick
                      side="top"
                      className="max-w-[280px]"
                      content={
                        <div className="flex flex-col">
                          {info.map((line) => (
                            <span key={line}>{line}</span>
                          ))}
                        </div>
                      }
                    >
                      <span
                        role="img"
                        aria-label={`${item.display_name}: ${info.join(", ")}`}
                        data-testid={`${testPrefix}-info-${item.model_name}`}
                        className="inline-flex shrink-0 text-natural-200"
                      >
                        <FontAwesomeIcon icon={faCircleInfo} className="size-4" />
                      </span>
                    </Tooltip>
                  )}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      )}
    </>
  );
};
