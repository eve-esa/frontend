import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAvailableCustomModels,
  useCreateCustomModel,
  useUpdateCustomModel,
} from "@/services/useCustomModels";
import {
  buildUpdatePayload,
  emptyCustomModelForm,
  type CustomModelFormState,
} from "@/utilities/customModelForm";
import { handleApiError } from "@/utilities/helpers";
import type {
  ApiError,
  AvailableModel,
  CustomModel,
  ProviderCatalog,
} from "@/types";

type Options = {
  providers: ProviderCatalog[];
  /** The model being edited from the first render, or null to add one. */
  initialEditing?: CustomModel | null;
  /** Runs once, only while the component using the form is still mounted. */
  onDone?: () => void;
};

const formFor = (model: CustomModel | null): CustomModelFormState =>
  model
    ? {
        provider_id: model.provider_id,
        api_key: "",
        model_name: model.model_name,
      }
    : emptyCustomModelForm();

// Keep the chosen model while the new list still has it, else take the first one.
const pickModel = (models: AvailableModel[], current: string): string =>
  models.some((item) => item.model_name === current)
    ? current
    : (models[0]?.model_name ?? "");

/**
 * The state and requests of the add and edit form for custom models, shared by the custom models
 * dialog and the Models section. The model list is live: once the key is typed (on blur, or when
 * the provider changes with a key present) the provider lists the models that key can use. When
 * that call fails the form falls back to the catalogue from `GET /models`, so the user can still
 * save. Also first-provider default, create and update bodies, and the open state of the two
 * selects (a click inside an open select must not close the dialog).
 */
export const useCustomModelForm = ({
  providers,
  initialEditing = null,
  onDone,
}: Options) => {
  const [editing, setEditing] = useState<CustomModel | null>(initialEditing);
  const [form, setForm] = useState<CustomModelFormState>(() =>
    formFor(initialEditing)
  );
  const [providerSelectOpen, setProviderSelectOpen] = useState(false);
  const [catalogSelectOpen, setCatalogSelectOpen] = useState(false);
  // The list the provider returned for the current provider and key, null until it answers.
  const [liveModels, setLiveModels] = useState<AvailableModel[] | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  // The last provider and key asked for, so a blur without a change sends nothing, and the
  // call number, so an answer to an older call never overwrites a newer one.
  const lastQuery = useRef("");
  const callNumber = useRef(0);

  const available = useAvailableCustomModels();
  const { reset: resetAvailable } = available;

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === form.provider_id),
    [providers, form.provider_id]
  );

  // Adding: start on the first provider.
  useEffect(() => {
    if (!form.provider_id && providers.length > 0 && !editing) {
      setForm((prev) => ({ ...prev, provider_id: providers[0].id }));
    }
  }, [providers, form.provider_id, editing]);

  const clearList = () => {
    callNumber.current += 1;
    lastQuery.current = "";
    setLiveModels(null);
    setKeyError(null);
    resetAvailable();
  };

  const catalogModels = useMemo<AvailableModel[]>(
    () =>
      (selectedProvider?.models ?? []).filter((item) => Boolean(item.model_name)),
    [selectedProvider]
  );

  /** Ask the provider which models the key lists. Nothing without a key. */
  const loadModels = (providerId: string, apiKey: string) => {
    if (!providerId || !apiKey.trim()) return;
    const query = `${providerId}\n${apiKey}`;
    if (query === lastQuery.current) return;
    lastQuery.current = query;
    const call = (callNumber.current += 1);
    setKeyError(null);
    available.mutate(
      { provider_id: providerId, api_key: apiKey },
      {
        onSuccess: ({ models }) => {
          if (call !== callNumber.current) return;
          setLiveModels(models);
          setForm((prev) => ({
            ...prev,
            model_name: pickModel(models, prev.model_name),
          }));
        },
        onError: (error: ApiError) => {
          if (call !== callNumber.current) return;
          setLiveModels(null);
          setKeyError(handleApiError(error));
          const fallback = providers
            .find((provider) => provider.id === providerId)
            ?.models.filter((item) => Boolean(item.model_name));
          setForm((prev) => ({
            ...prev,
            model_name: pickModel(fallback ?? [], prev.model_name),
          }));
        },
      }
    );
  };

  const isLoadingModels = available.isPending;

  const models = useMemo<AvailableModel[]>(() => {
    // Adding with no answer yet there is no list to choose from. After a failed call, or when
    // editing, the catalogue stands in.
    const base = liveModels ?? (keyError || editing ? catalogModels : []);
    if (
      editing &&
      form.model_name &&
      !base.some((item) => item.model_name === form.model_name)
    ) {
      return [
        ...base,
        { model_name: form.model_name, display_name: editing.model_display_name },
      ];
    }
    return base;
  }, [liveModels, keyError, editing, catalogModels, form.model_name]);

  const setProvider = (providerId: string) => {
    clearList();
    setForm((prev) => ({ ...prev, provider_id: providerId, model_name: "" }));
    loadModels(providerId, form.api_key);
  };

  const setApiKey = (apiKey: string) =>
    setForm((prev) => ({ ...prev, api_key: apiKey }));

  const setModelName = (modelName: string) =>
    setForm((prev) => ({ ...prev, model_name: modelName }));

  const onKeyBlur = () => loadModels(form.provider_id, form.api_key);

  const reset = () => {
    clearList();
    setEditing(null);
    setForm(emptyCustomModelForm());
  };

  const { mutate: createModel, isPending: isCreating } =
    useCreateCustomModel(reset);
  const { mutate: updateModel, isPending: isUpdating } =
    useUpdateCustomModel(reset);

  // Per call, not in the hook: a success that lands after the form unmounted must not run onDone.
  const callOptions = onDone ? { onSuccess: onDone } : undefined;

  const canSubmit = Boolean(form.model_name) && !isLoadingModels;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) {
      // Enter in the key field submits before its blur: this is the list the form was missing.
      loadModels(form.provider_id, form.api_key);
      return;
    }
    if (editing) {
      updateModel(buildUpdatePayload(editing.id, form), callOptions);
      return;
    }
    createModel(
      {
        provider_id: form.provider_id,
        api_key: form.api_key,
        model_name: form.model_name,
      },
      callOptions
    );
  };

  const startEdit = (model: CustomModel) => {
    clearList();
    setEditing(model);
    setForm(formFor(model));
  };

  return {
    providers,
    editing,
    form,
    models,
    isLoadingModels,
    keyError,
    canSubmit,
    setProvider,
    setApiKey,
    setModelName,
    onKeyBlur,
    selectedProvider,
    providerSelectOpen,
    setProviderSelectOpen,
    catalogSelectOpen,
    setCatalogSelectOpen,
    isSelectOpen: providerSelectOpen || catalogSelectOpen,
    isPending: isCreating || isUpdating,
    submit,
    startEdit,
    reset,
  };
};

export type CustomModelForm = ReturnType<typeof useCustomModelForm>;
