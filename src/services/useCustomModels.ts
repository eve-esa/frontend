import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "./axios";
import { MUTATION_KEYS, QUERY_KEYS } from "./keys";
import type { ApiError, AvailableModelsResponse, CustomModel } from "@/types";
import {
  apiErrorCode,
  CUSTOM_MODEL_EXISTS_COPY,
} from "@/utilities/customModelForm";
import { handleApiError } from "@/utilities/helpers";

export type CreateCustomModelInput = {
  provider_id: string;
  api_key: string;
  model_name: string;
};

export type UpdateCustomModelInput = {
  id: string;
  model_name?: string;
  api_key?: string;
};

export type AvailableModelsInput = {
  provider_id: string;
  api_key: string;
};

const listAvailableModels = async (
  payload: AvailableModelsInput,
): Promise<AvailableModelsResponse> => {
  const { data } = await api.post<AvailableModelsResponse>(
    "/users/custom-models/available",
    payload,
  );
  return data;
};

/** The error text of a failed custom model request: the duplicate has its own copy. */
export const customModelErrorMessage = (error: ApiError): string =>
  apiErrorCode(error) === "custom_model_exists"
    ? CUSTOM_MODEL_EXISTS_COPY
    : handleApiError(error);

/**
 * The models a provider lists for a key. The key goes in the body of this one call and is never
 * stored: a failed call (502) leaves the form on the catalogue list.
 */
export const useAvailableCustomModels = () =>
  useMutation<AvailableModelsResponse, ApiError, AvailableModelsInput>({
    mutationKey: [MUTATION_KEYS.customModels, "available"],
    mutationFn: listAvailableModels,
    // The key is a mutation variable: do not keep it in the MutationCache after the call.
    gcTime: 0,
  });

const createCustomModel = async (
  payload: CreateCustomModelInput,
): Promise<CustomModel> => {
  const { data } = await api.post<CustomModel>("/users/custom-models", payload);
  return data;
};

const updateCustomModel = async ({
  id,
  ...payload
}: UpdateCustomModelInput): Promise<CustomModel> => {
  const { data } = await api.patch<CustomModel>(
    `/users/custom-models/${id}`,
    payload,
  );
  return data;
};

const deleteCustomModel = async (id: string): Promise<void> => {
  await api.delete(`/users/custom-models/${id}`);
};

export const useCreateCustomModel = (onSuccess?: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MUTATION_KEYS.customModels, "create"],
    mutationFn: createCustomModel,
    gcTime: 0,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.models] });
      toast.success("Custom model added");
      onSuccess?.();
    },
    onError: (error: ApiError) => {
      toast.error(customModelErrorMessage(error));
    },
  });
};

export const useUpdateCustomModel = (onSuccess?: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MUTATION_KEYS.customModels, "update"],
    mutationFn: updateCustomModel,
    gcTime: 0,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.models] });
      toast.success("Custom model updated");
      onSuccess?.();
    },
    onError: (error: ApiError) => {
      toast.error(customModelErrorMessage(error));
    },
  });
};

export const useDeleteCustomModel = (onSuccess?: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [MUTATION_KEYS.customModels, "delete"],
    mutationFn: deleteCustomModel,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.models] });
      toast.success("Custom model removed");
      onSuccess?.();
    },
    onError: (error: ApiError) => {
      toast.error(handleApiError(error));
    },
  });
};
