import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import api from "./axios";
import { QUERY_KEYS } from "./keys";
import { STORAGE_QUOTA_ENABLED } from "@/utilities/features";

/**
 * `GET /users/me/storage-usage`. Bytes are exact; `used_gb` and `max_gb` are GiB rounded to two
 * decimals. A plan with no cap answers `unlimited: true` and null cap fields.
 */
export type StorageUsageResponse = {
  unlimited: boolean;
  rate_limit_group: string;
  used_bytes: number;
  max_bytes: number | null;
  remaining_bytes: number | null;
  used_ratio: number | null;
  used_gb: number;
  max_gb: number | null;
};

export const httpGetStorageUsage = async (): Promise<StorageUsageResponse> => {
  const { data } = await api.get<StorageUsageResponse>(`/users/me/storage-usage`);
  return data;
};

export const useStorageUsage = () => {
  return useQuery({
    queryKey: [QUERY_KEYS.storageUsage],
    queryFn: () => httpGetStorageUsage(),
    enabled: STORAGE_QUOTA_ENABLED,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });
};

/** List this user's objects and return the counter after the difference is applied. */
export const httpRecountStorageUsage = async (): Promise<StorageUsageResponse> => {
  const { data } = await api.post<StorageUsageResponse>(`/users/me/storage-usage/recount`);
  return data;
};

/** Replaces the cached usage with the recounted numbers. */
export const useRecountStorageUsage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => httpRecountStorageUsage(),
    onSuccess: (data) => {
      queryClient.setQueryData([QUERY_KEYS.storageUsage], data);
    },
  });
};

export type ConversationStorageItem = {
  id: string;
  name: string;
  /** UTC without an offset, as every date of this API. */
  created_at: string | null;
  size_bytes: number;
};

/** The totals cover every conversation with files, not only the ones in the list. */
export type ConversationStorageResponse = {
  conversations: ConversationStorageItem[];
  total_count: number;
  total_bytes: number;
};

/** `GET /users/me/storage-usage/conversations`: the largest conversations first. */
export const httpGetConversationStorage = async (): Promise<ConversationStorageResponse> => {
  const { data } = await api.get<ConversationStorageResponse>(
    `/users/me/storage-usage/conversations`
  );
  return data;
};

/** The backend lists the stored files on each call, so a window focus does not repeat it. */
export const useConversationStorage = () => {
  return useQuery({
    queryKey: [QUERY_KEYS.conversationStorage],
    queryFn: () => httpGetConversationStorage(),
    enabled: STORAGE_QUOTA_ENABLED,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });
};

/** No-op with the flag off, so a backend without the endpoint never sees the call. */
export function invalidateStorageUsage(queryClient: QueryClient) {
  if (!STORAGE_QUOTA_ENABLED) return Promise.resolve();
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.storageUsage] }),
    queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.conversationStorage] }),
  ]);
}
