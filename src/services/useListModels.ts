import { type QueryClient, useQuery } from "@tanstack/react-query";
import api from "./axios";
import { QUERY_KEYS } from "./keys";
import type { ModelListResponse } from "@/types";

const fetchModels = async (): Promise<ModelListResponse> => {
  const { data } = await api.get<ModelListResponse>("/models");
  return data;
};

/**
 * How often the list is refetched, and how long it counts as fresh, so a model
 * the health check finds down or back shows it within a minute. The backend
 * re-reads the probe results every 60 s. Shorter than the global staleTime, so
 * coming back to the tab refetches too.
 */
export const MODELS_REFETCH_MS = 60_000;

export const modelsQueryOptions = {
  queryKey: [QUERY_KEYS.models],
  queryFn: fetchModels,
  staleTime: MODELS_REFETCH_MS,
  refetchInterval: MODELS_REFETCH_MS,
};

export const useListModels = () => useQuery(modelsQueryOptions);

/** Refetch the list now, e.g. after a turn fell back from a model that is down. */
export function invalidateModels(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.models] });
}
