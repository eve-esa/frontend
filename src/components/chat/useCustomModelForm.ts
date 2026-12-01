import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAvailableCustomModels,
  useCreateCustomModel,
  useUpdateCustomModel,
} from "@/services/useCustomModels";
import {
  apiErrorCode,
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

const NO_MODELS_COPY = "No models for this key";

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
  // call number, so an answer to an older call never overwrites a newer one. The query is also
  // kept in state, so the render knows whether the list on screen belongs to the current key.
  const lastQuery = useRef("");
  const [askedQuery, setAskedQuery] = useState("");
  const callNumber = useRef(0);
  // A save asked for while the list was still loading: it runs when the list arrives.
  const [saveQueued, setSaveQueued] = useState(false);
  // The user chose a model in the select. The form's own preselection of the first model does
  // not count, so a save is never queued for a model nobody picked.
  const [userPicked, setUserPicked] = useState(false);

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
    setAskedQuery("");
    setSaveQueued(false);
    setUserPicked(false);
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
    if (!providerId || !apiKey) return;
    const query = `${providerId}\n${apiKey}`;
    if (query === lastQuery.current) return;
    lastQuery.current = query;
    setAskedQuery(query);
    const call = (callNumber.current += 1);
    setKeyError(null);
    // Adding takes the first model when the list lacks the chosen one. Editing keeps the saved
    // model even when the list does not hold it: a new key must not change the model.
    const settle = (models: AvailableModel[]) =>
      setForm((prev) =>
        editing
          ? prev
          : { ...prev, model_name: pickModel(models, prev.model_name) }
      );
    const fallBack = () => {
      // The user reads the message before deciding: a queued save does not run on a fallback.
      setSaveQueued(false);
      setLiveModels(null);
      settle(
        providers
          .find((provider) => provider.id === providerId)
          ?.models.filter((item) => Boolean(item.model_name)) ?? []
      );
    };
    available.mutate(
      { provider_id: providerId, api_key: apiKey },
      {
        onSuccess: ({ models }) => {
          if (call !== callNumber.current) return;
          if (models.length === 0) {
            setKeyError(NO_MODELS_COPY);
            fallBack();
            return;
          }
          setLiveModels(models);
          settle(models);
        },
        onError: (error: ApiError) => {
          if (call !== callNumber.current) return;
          // A transient failure can be tried again with the same key.
          if (apiErrorCode(error) === "provider_unavailable") {
            lastQuery.current = "";
            setAskedQuery("");
          }
          setKeyError(handleApiError(error));
          fallBack();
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
        {
          model_name: form.model_name,
          display_name:
            form.model_name === editing.model_name
              ? editing.model_display_name
              : form.model_name,
        },
      ];
    }
    return base;
  }, [liveModels, keyError, editing, catalogModels, form.model_name]);

  const setProvider = (providerId: string) => {
    clearList();
    setForm((prev) => ({ ...prev, provider_id: providerId, model_name: "" }));
    loadModels(providerId, form.api_key);
  };

  // A key that differs from the one the list was asked for drops that list, and an answer still
  // on its way: the form never saves a key with a model that came from another key's list. The
  // key is trimmed here, so a pasted trailing space or newline never reaches the provider.
  const setApiKey = (value: string) => {
    const apiKey = value.trim();
    if (askedQuery && askedQuery !== `${form.provider_id}\n${apiKey}`) {
      clearList();
      setForm((prev) => ({
        ...prev,
        api_key: apiKey,
        model_name: editing ? editing.model_name : "",
      }));
      return;
    }
    setForm((prev) => ({ ...prev, api_key: apiKey }));
  };

  const setModelName = (modelName: string) => {
    setUserPicked(true);
    setForm((prev) => ({ ...prev, model_name: modelName }));
  };

  const onKeyBlur = () => loadModels(form.provider_id, form.api_key);

  /** Enter in the key field lists the models and never submits the form. */
  const loadListOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    loadModels(form.provider_id, form.api_key);
  };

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

  const hasKey = form.api_key.length > 0;
  const listIsCurrent =
    hasKey && askedQuery === `${form.provider_id}\n${form.api_key}`;
  // The key is typed but its list is missing or on its way: Save stays clickable, since the
  // blur that precedes the click starts the list, and the save waits for the answer.
  const waitingForList = hasKey && (isLoadingModels || !listIsCurrent);
  const canSubmit =
    (Boolean(form.model_name) && !isLoadingModels) || waitingForList;

  const save = () => {
    if (!form.model_name) return;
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

  // The queued save runs once the list for the current key has answered and a model is chosen.
  useEffect(() => {
    if (!saveQueued || isLoadingModels || !listIsCurrent) return;
    if (!form.model_name) return;
    setSaveQueued(false);
    save();
  }, [saveQueued, isLoadingModels, listIsCurrent, form.model_name]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // A click on Save can land before the list is there: list first. The save follows the list
    // only for a model the user already chose (editing counts, the saved model is the choice),
    // otherwise the user picks from the list and clicks Save again.
    if (waitingForList) {
      if (editing || userPicked) setSaveQueued(true);
      loadModels(form.provider_id, form.api_key);
      return;
    }
    if (!canSubmit) return;
    save();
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
    loadListOnEnter,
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
