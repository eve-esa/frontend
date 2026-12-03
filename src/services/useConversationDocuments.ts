import { isAxiosError } from "axios";
import type { ImageAttachment } from "@/types";
import api from "./axios";

/** Files the backend parses into a conversation's documents. */
export const CONVERSATION_DOCUMENT_EXTENSIONS = [".pdf", ".txt", ".md"];
export const MAX_CONVERSATION_DOCUMENT_BYTES = 100 * 1024 * 1024;

export const isConversationDocument = (file: File): boolean => {
  const name = file.name.toLowerCase();
  return CONVERSATION_DOCUMENT_EXTENSIONS.some((ext) => name.endsWith(ext));
};

const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
};

/** The message of a coded backend error (`{detail: {code, message}}`), or a fallback. */
export const documentErrorMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (detail && typeof detail === "object" && "message" in detail) {
      return String(detail.message);
    }
    if (typeof detail === "string") return detail;
  }
  return fallback;
};

export const JOB_ERROR_MESSAGES: Record<string, string> = {
  document_unreadable: "No text could be read from this file.",
  document_too_many_chunks: "This upload is too long. Try fewer or smaller files.",
  document_ingest_failed: "The document could not be processed.",
  document_too_many_pages: "This document has too many pages to read.",
  document_parser_unavailable:
    "Reading documents is not available right now. Try again later.",
};

/**
 * Documents sent with a message: their chips, and the job that processes them.
 * ``jobId`` is null when the backend parsed them during the upload (201, its
 * background ingest off): they are ready, nothing to wait for. ``skipped``:
 * files that upload could not read.
 */
export type SentDocuments = {
  documents: ImageAttachment[];
  jobId: string | null;
  skipped?: string[];
};

/**
 * Upload files as documents of a conversation. With background ingest the
 * backend stores them and queues one job (202) the chat turn waits for;
 * without it, it parses them during the request (201, no job id).
 */
export const uploadConversationDocuments = async (
  conversationId: string,
  files: File[],
): Promise<SentDocuments> => {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  const { data } = await api.post(
    `/conversations/${conversationId}/documents`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  const sizes = new Map(files.map((file) => [file.name, file.size]));
  const documents = (data.documents ?? []).map(
    (doc: { document_id: string; name: string }): ImageAttachment => {
      const extension = doc.name.split(".").pop()?.toLowerCase() ?? "";
      return {
        id: doc.document_id,
        url: `/conversations/${conversationId}/documents/${doc.document_id}/file`,
        filename: doc.name,
        content_type: CONTENT_TYPES[extension] ?? "application/octet-stream",
        size: sizes.get(doc.name),
      };
    },
  );
  return {
    documents,
    jobId: typeof data.job_id === "string" && data.job_id ? data.job_id : null,
    skipped: Array.isArray(data.skipped) ? data.skipped : [],
  };
};

/** One document of an ingest job, as GET /document-ingest-jobs/{id} reports it. */
export type IngestJobDocument = {
  document_id: string;
  status: "queued" | "processing" | "ready" | "failed";
  error_code: string | null;
};

export type IngestJob = {
  job_id: string;
  // parsing: handed to the document parser, still waiting.
  status: "queued" | "running" | "parsing" | "done" | "failed";
  error_code: string | null;
  /** Chunks per document that made it; a document missing here was dropped. */
  chunk_counts?: Record<string, number>;
  /** Per-document outcome, when the backend reports it. */
  documents?: IngestJobDocument[];
};

/**
 * Which documents of a finished job are ready and which failed, with the
 * failure code. A failed job fails them all. A done job can still have
 * dropped some: read its per-document states when present, else its chunk
 * counts (a document without chunks did not make it).
 */
export const documentOutcomes = (
  job: Pick<IngestJob, "status" | "error_code" | "chunk_counts" | "documents">,
  ids: string[],
): { ready: string[]; failed: { id: string; code: string }[] } => {
  const fallback = job.error_code ?? "document_ingest_failed";
  if (job.status === "failed") {
    return { ready: [], failed: ids.map((id) => ({ id, code: fallback })) };
  }
  if (job.documents) {
    const byId = new Map(job.documents.map((doc) => [doc.document_id, doc]));
    const ready: string[] = [];
    const failed: { id: string; code: string }[] = [];
    for (const id of ids) {
      const doc = byId.get(id);
      if (doc?.status === "ready") ready.push(id);
      else failed.push({ id, code: doc?.error_code ?? "document_ingest_failed" });
    }
    return { ready, failed };
  }
  if (job.chunk_counts) {
    const counts = job.chunk_counts;
    return {
      ready: ids.filter((id) => (counts[id] ?? 0) > 0),
      failed: ids
        .filter((id) => !((counts[id] ?? 0) > 0))
        .map((id) => ({ id, code: "document_ingest_failed" })),
    };
  }
  return { ready: [...ids], failed: [] };
};

/** The state of one background ingest job. */
export const fetchIngestJob = async (jobId: string): Promise<IngestJob> => {
  const { data } = await api.get(`/document-ingest-jobs/${jobId}`);
  return data as IngestJob;
};
