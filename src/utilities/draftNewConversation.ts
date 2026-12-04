import type { ImageAttachment } from "@/types";
import type { SentDocuments, SentJob } from "@/services/useConversationDocuments";

// Draft persisted by ChatEmpty in localStorage while a new conversation is being
// created, then replayed by Chat once the conversation id exists. Serialized as
// JSON so it can carry image attachments alongside the text.
export type DraftNewConversation = {
  input: string;
  attachments?: ImageAttachment[];
  /** Documents already uploaded to the new conversation, still processing. */
  sentDocuments?: SentDocuments;
};

export const serializeDraftNewConversation = (
  draft: DraftNewConversation,
): string => JSON.stringify(draft);

/**
 * Documents of a stored draft. A draft saved before one request per file
 * carries one ``jobId`` (or null) for all of them: read as one job.
 */
const parseSentDocuments = (value: unknown): SentDocuments | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const sent = value as Record<string, unknown>;
  if (!Array.isArray(sent.documents)) return undefined;
  const documents = sent.documents as SentDocuments["documents"];
  const skipped = Array.isArray(sent.skipped) ? (sent.skipped as string[]) : [];
  if (Array.isArray(sent.jobs)) {
    const jobs = sent.jobs.filter(
      (job): job is SentJob =>
        !!job &&
        typeof job === "object" &&
        typeof (job as SentJob).jobId === "string" &&
        Array.isArray((job as SentJob).documentIds),
    );
    return { documents, jobs, skipped };
  }
  if (typeof sent.jobId === "string") {
    return { documents, jobs: [{ jobId: sent.jobId, documentIds: documents.map((d) => d.id) }], skipped };
  }
  if (sent.jobId === null) return { documents, jobs: [], skipped };
  return undefined;
};

/**
 * Parses a stored draft. Backward compatible with the previous format where the
 * draft was the plain input string (not JSON).
 */
export const parseDraftNewConversation = (
  raw: string,
): DraftNewConversation => {
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.input === "string"
    ) {
      return {
        input: parsed.input,
        attachments: Array.isArray(parsed.attachments)
          ? parsed.attachments
          : undefined,
        sentDocuments: parseSentDocuments(parsed.sentDocuments),
      };
    }
  } catch {
    // Legacy plain-string draft — fall through.
  }
  return { input: raw };
};
