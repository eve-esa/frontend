import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import api from "./axios";
import { MUTATION_KEYS, QUERY_KEYS } from "./keys";
import { CREATE_API_KEY_MUTATION_OPTIONS } from "./apiKeysMutationOptions";
import { customRange, parseLimitHeader, saveFile } from "@/utilities/apiKeys";
import type {
  ApiError,
  ApiKey,
  ApiKeysUsageResponse,
  ApiKeyUsageFilters,
  ApiKeyUsageKind,
  ApiKeyUsageLogResponse,
  ApiKeyUsageOutcome,
  CreateApiKeyBody,
  CreatedApiKey,
} from "@/types";

export type ApiKeysList = {
  keys: ApiKey[];
  limit: number;
};

const fetchApiKeys = async (): Promise<ApiKeysList> => {
  const response = await api.get<ApiKey[]>("/users/api-keys");
  return {
    keys: response.data,
    // Axios normalizes response header names to lowercase.
    limit: parseLimitHeader(response.headers["x-api-key-limit"]),
  };
};

const createApiKey = async (body: CreateApiKeyBody): Promise<CreatedApiKey> => {
  const { data } = await api.post<CreatedApiKey>("/users/api-keys", body);
  return data;
};

const deleteApiKey = async (id: string): Promise<void> => {
  await api.delete(`/users/api-keys/${id}`);
};

/**
 * Revoked keys are hidden server side by default, so this list is exactly
 * "keys that could still work" and needs no client-side filtering.
 *
 * `enabled` gates the request on the dialog being open: the sidebar mounts
 * this hook whenever the flag is on, and without `enabled` every page load
 * would fire GET /users/api-keys before anyone clicked the entry.
 *
 * `staleTime: 0` so every opening refetches: keys are also created, used and
 * revoked from a terminal, and the global 5 minute staleTime would show a
 * list without them (and with a stale "last used") until a reload.
 */
export const useListApiKeys = (enabled: boolean) =>
  useQuery({
    queryKey: [QUERY_KEYS.apiKeys],
    queryFn: fetchApiKeys,
    enabled,
    staleTime: 0,
  });

/** The query string of a usage request: the range, the key and model, and the time zone of the days. */
export const usageParams = (filters: ApiKeyUsageFilters): Record<string, string | number> => {
  const params: Record<string, string | number> = {
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
  if (filters.range === "7" || filters.range === "30") params.days = Number(filters.range);
  if (filters.range === "custom") {
    const range = customRange(filters.from, filters.to);
    if (range) Object.assign(params, range);
  }
  if (filters.keyId) params.key_id = filters.keyId;
  if (filters.model) params.model = filters.model;
  return params;
};

const fetchApiKeysUsage = async (filters: ApiKeyUsageFilters): Promise<ApiKeysUsageResponse> => {
  const { data } = await api.get<ApiKeysUsageResponse>("/users/api-keys/usage", {
    params: usageParams(filters),
  });
  return data;
};

/**
 * Usage of the user's keys for the filters. Fetched on every opening, like the
 * list. A custom range waits for two valid dates.
 */
export const useApiKeysUsage = (filters: ApiKeyUsageFilters = { range: "period" }) =>
  useQuery({
    queryKey: [QUERY_KEYS.apiKeysUsage, usageParams(filters)],
    queryFn: () => fetchApiKeysUsage(filters),
    enabled: filters.range !== "custom" || customRange(filters.from, filters.to) !== null,
    staleTime: 0,
    // The keys table keeps its usage columns while another range loads.
    placeholderData: keepPreviousData,
  });

export type UsageLogFilters = { kind?: ApiKeyUsageKind; outcome?: ApiKeyUsageOutcome };

const logParams = (filters: ApiKeyUsageFilters, log: UsageLogFilters) => {
  // The log has no days to count: the time zone is the summary's.
  const params = usageParams(filters);
  delete params.tz;
  return {
    ...params,
    ...(log.kind ? { kind: log.kind } : {}),
    ...(log.outcome ? { outcome: log.outcome } : {}),
  };
};

/** The calls one by one, newest first, a page of 50 at a time. */
export const useApiKeysUsageLog = (filters: ApiKeyUsageFilters, log: UsageLogFilters) =>
  useInfiniteQuery({
    queryKey: [QUERY_KEYS.apiKeysUsageLog, logParams(filters, log)],
    queryFn: async ({ pageParam }) => {
      const { data } = await api.get<ApiKeyUsageLogResponse>("/users/api-keys/usage/log", {
        params: { ...logParams(filters, log), limit: 50, ...(pageParam ? { before: pageParam } : {}) },
      });
      return data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_before,
    enabled: filters.range !== "custom" || customRange(filters.from, filters.to) !== null,
    staleTime: 0,
  });

/** Downloads the filtered log as CSV, at most the newest 10,000 calls. Returns whether it was cut. */
export const downloadUsageLogCsv = async (
  filters: ApiKeyUsageFilters,
  log: UsageLogFilters,
): Promise<boolean> => {
  const response = await api.get<Blob>("/users/api-keys/usage/log.csv", {
    params: logParams(filters, log),
    responseType: "blob",
  });
  saveFile(response.data, "api-key-usage-log.csv");
  return response.headers["x-truncated"] === "true";
};

export const useCreateApiKey = () => {
  const queryClient = useQueryClient();
  return useMutation<CreatedApiKey, ApiError, CreateApiKeyBody>({
    ...CREATE_API_KEY_MUTATION_OPTIONS,
    mutationFn: createApiKey,
    onSuccess: () => {
      // Never the key itself, only that one now exists.
      toast.success("API key created");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.apiKeys] });
    },
  });
};

export const useDeleteApiKey = () => {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationKey: [MUTATION_KEYS.apiKeys, "delete"],
    mutationFn: deleteApiKey,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.apiKeys] });
    },
  });
};

const fetchGatewayModels = async (): Promise<string[]> => {
  const { data } = await api.get<{ data?: { id: string }[] }>("/v1/models");
  return (data.data ?? []).map((model) => model.id);
};

/**
 * Model ids the OpenAI-compatible gateway lists, for the Quickstart's
 * EVE_MODEL. The session token authenticates like a key does. No retry: on
 * failure the Quickstart keeps its placeholder rather than waiting.
 */
export const useGatewayModels = () =>
  useQuery({
    queryKey: [QUERY_KEYS.gatewayModels],
    queryFn: fetchGatewayModels,
    staleTime: 5 * 60_000,
    retry: false,
  });
