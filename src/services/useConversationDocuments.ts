import { endpoint, forgetPrepared, preparedToken } from "./documentDrafts";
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

/** The background job of one upload request and the documents it processes. */
export type SentJob = { jobId: string; documentIds: string[] };

/**
 * Documents sent with a message: their chips, and the jobs that process them.
 * Each file goes up in its own request, so each has its own job. A file the
 * backend parsed during the upload (201, background ingest off) has no job:
 * it is ready, nothing to wait for. ``skipped``: files that upload could not
 * read.
 */
export type SentDocuments = {
  documents: ImageAttachment[];
  jobs: SentJob[];
  skipped?: string[];
  prepared?: Record<string, { pages?: number; parse_seconds?: number | null }>;
};

export type UploadOptions = {
  /** Stop: aborts the request in flight; files not sent yet are not sent. */
  signal?: AbortSignal;
  /** *file*'s request starts (one at a time, in order). */
  onStart?: (file: File) => void;
  /** Share of *file* sent so far, 0 to 1. */
  onProgress?: (file: File, fraction: number) => void;
  /** The backend stored *file* as these documents. */
  onUploaded?: (file: File, documents: ImageAttachment[]) => void;
};

/**
 * Attach prepared drafts by handle, or upload one file per request. A file
 * can be 100 MB: one request each keeps a request well inside the edge's
 * timeout, lets each chip show its own progress, and lets Stop abort the one
 * in flight. With background ingest the backend stores each file and queues
 * a job (202) the chat turn waits for; without it, it parses the file during
 * the request (201, no job id).
 */
export const uploadConversationDocuments = async (
  conversationId: string,
  files: File[],
  { signal, onStart, onProgress, onUploaded }: UploadOptions = {},
): Promise<SentDocuments> => {
  const sent: SentDocuments = { documents: [], jobs: [], skipped: [] };
  for (const file of files) {
    onStart?.(file);
    const token = preparedToken(file);
    const attach = () => {
      if (token) {
        return api.post(`${endpoint}/${token}/attach/${conversationId}`, null, { signal });
      }
      const formData = new FormData();
      formData.append("files", file);
      return api.post(`/conversations/${conversationId}/documents`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        signal,
        onUploadProgress: (event) => {
          if (event.total) onProgress?.(file, Math.min(1, event.loaded / event.total));
        },
      });
    };
    const { data } = await attach();
    const documents = (data.documents ?? []).map(
      (doc: { document_id: string; name: string | null }): ImageAttachment => {
        // The 201 body reads the row's name, which can be null: a good upload must not fail here.
        const name = doc.name ?? file.name;
        const extension = name.split(".").pop()?.toLowerCase() ?? "";
        return {
          id: doc.document_id,
          url: `/conversations/${conversationId}/documents/${doc.document_id}/file`,
          filename: name,
          content_type: CONTENT_TYPES[extension] ?? "application/octet-stream",
          size: file.size,
        };
      },
    );
    onUploaded?.(file, documents);
    forgetPrepared(file);
    sent.documents.push(...documents);
    if (typeof data.job_id === "string" && data.job_id) {
      sent.jobs.push({
        jobId: data.job_id,
        documentIds: documents.map((doc: ImageAttachment) => doc.id),
      });
    }
    if (Array.isArray(data.skipped)) sent.skipped?.push(...data.skipped);
  }
  return sent;
};

/** One document of an ingest job, as GET /document-ingest-jobs/{id} reports it. */
export type IngestJobDocument = {
  document_id: string;
  status: "queued" | "processing" | "ready" | "failed";
  error_code: string | null;
  /** Pages read so far, while the parser reads the file. */
  pages_done?: number;
  pages_total?: number;
  /** Page count and parsing time, once the parser has read the file. */
  pages?: number | null;
  parse_seconds?: number | null;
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
