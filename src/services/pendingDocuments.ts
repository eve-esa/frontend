/**
 * Files staged for a new chat's first question. The composer creates the
 * conversation, then the chat opens it and sends the question, which uploads
 * them as a step of the turn. A File cannot go in the localStorage draft, so it
 * waits here, in memory, keyed by the new conversation. A reload in between
 * drops them: the question still goes, without them.
 */
const pending = new Map<string, File[]>();

export const stashPendingDocuments = (conversationId: string, files: File[]) => {
  if (files.length) pending.set(conversationId, files);
};

/** The files stashed for *conversationId*, once. */
export const takePendingDocuments = (conversationId: string): File[] | undefined => {
  const files = pending.get(conversationId);
  pending.delete(conversationId);
  return files;
};
