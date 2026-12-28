import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cancelDocumentWait } from "./documentWait";
import { MUTATION_KEYS, QUERY_KEYS } from "./keys";
import { httpDeleteConversation } from "./useDeleteConversation";
import { invalidateStorageUsage } from "./useStorageUsage";

export type DeleteConversationsResult = {
  deleted: string[];
  failed: string[];
};

/**
 * Deletes several conversations, one request at a time: each delete stops a running turn and
 * erases files, and the API has no bulk route. One failure does not stop the rest. The mutation
 * resolves with both lists, so the caller can keep the failed ones selected for a retry.
 */
export const useDeleteConversations = () => {
  const queryClient = useQueryClient();
  const [done, setDone] = useState(0);

  const mutation = useMutation({
    mutationKey: [MUTATION_KEYS.deleteConversation, "many"],
    mutationFn: async (ids: string[]): Promise<DeleteConversationsResult> => {
      setDone(0);
      const result: DeleteConversationsResult = { deleted: [], failed: [] };
      for (const id of ids) {
        try {
          await httpDeleteConversation(id);
          cancelDocumentWait(id);
          queryClient.removeQueries({ queryKey: [QUERY_KEYS.conversation, id] });
          result.deleted.push(id);
        } catch (error) {
          // Already gone, for example deleted in another tab: nothing is left to free.
          const status = (error as { response?: { status?: number } } | null)?.response?.status;
          (status === 404 ? result.deleted : result.failed).push(id);
        }
        setDone((count) => count + 1);
      }
      return result;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.conversationsList] });
      // A failed delete may have erased some of the files already.
      void invalidateStorageUsage(queryClient);
    },
  });

  return { ...mutation, done };
};
