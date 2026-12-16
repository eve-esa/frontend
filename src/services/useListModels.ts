import { useQuery } from "@tanstack/react-query";
import api from "./axios";
import { QUERY_KEYS } from "./keys";
import type { ModelListResponse } from "@/types";

const fetchModels = async (): Promise<ModelListResponse> => {
  const { data } = await api.get<ModelListResponse>("/models");
  return data;
};

/** How often the list is refetched, so a model the health check finds down or back shows it. */
export const MODELS_REFETCH_MS = 5 * 60_000;

export const useListModels = () =>
  useQuery({
    queryKey: [QUERY_KEYS.models],
    queryFn: fetchModels,
    refetchInterval: MODELS_REFETCH_MS,
  });
