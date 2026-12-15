import { isAxiosError } from "axios";
import { fetchIngestJob, type IngestJob } from "./useConversationDocuments";

/**
 * A chat turn sent with new documents waits here until the background job has
 * parsed and embedded them, so the answer can search them. One wait per
 * conversation; Stop cancels it before anything reaches the model.
 */

export const POLL_MS = 3000;
// While the parser reports pages, so the count in the chat keeps moving.
export const PROGRESS_POLL_MS = 1500;
// Prepared uploads often finish within a second of attachment.
const EARLY_POLLS_MS = [600, 1000];
// A poll that fails on the server or the network backs off up to this.
export const MAX_BACKOFF_MS = 30_000;
// The backend owns the deadline: it fails a job with no parser result after
// PARSE_TIMEOUT_SECONDS (60 min). This is only a safety net just above it.
export const MAX_WAIT_MS = 65 * 60 * 1000;

// Shared by the jobs a turn waits for side by side (active counts them).
const waits = new Map<string, { canceled: boolean; active: number }>();

export class DocumentWaitCanceled extends Error {
  constructor() {
    super("Document wait canceled");
    this.name = "DocumentWaitCanceled";
  }
}

// The documents of a turn going up, per conversation: Stop aborts the request in flight.
const uploads = new Map<string, AbortController>();

export const isDocumentWaitActive = (conversationId: string) =>
  waits.has(conversationId) || uploads.has(conversationId);

export const cancelDocumentWait = (conversationId: string) => {
  const wait = waits.get(conversationId);
  if (wait) wait.canceled = true;
  uploads.get(conversationId)?.abort();
};

/**
 * Run *upload* with an AbortSignal a Stop on *conversationId* aborts, the same
 * Stop that cancels the wait for the parse. An abort throws DocumentWaitCanceled.
 */
export const withDocumentUpload = async <T>(
  conversationId: string,
  upload: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController();
  uploads.set(conversationId, controller);
  try {
    return await upload(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) throw new DocumentWaitCanceled();
    throw error;
  } finally {
    if (uploads.get(conversationId) === controller) uploads.delete(conversationId);
  }
};

const pause = (ms: number, wait: { canceled: boolean }) =>
  new Promise<void>((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (wait.canceled || Date.now() - started >= ms) resolve();
      else setTimeout(tick, 200);
    };
    tick();
  });

const failedJob = (jobId: string): IngestJob => ({
  job_id: jobId,
  status: "failed",
  error_code: "document_ingest_failed",
});

/**
 * Resolves with the finished job (done or failed); throws DocumentWaitCanceled
 * on Stop. A 4xx (the job is gone or not ours) ends the wait as failed at
 * once; a 5xx or a network error is retried with a growing delay. *onProgress*
 * gets every state of the unfinished job.
 */
export const waitForIngestJob = async (
  conversationId: string,
  jobId: string,
  onProgress?: (job: IngestJob) => void,
): Promise<IngestJob> => {
  const current = waits.get(conversationId);
  const wait = current && !current.canceled ? current : { canceled: false, active: 0 };
  wait.active += 1;
  waits.set(conversationId, wait);
  const started = Date.now();
  let delay = POLL_MS;
  let pending = 0;
  try {
    for (;;) {
      if (wait.canceled) throw new DocumentWaitCanceled();
      try {
        const job = await fetchIngestJob(jobId);
        if (job.status === "done" || job.status === "failed") return job;
        if (!wait.canceled) onProgress?.(job);
        const reading = job.documents?.some((doc) => doc.pages_total);
        delay = EARLY_POLLS_MS[pending++] ?? (reading ? PROGRESS_POLL_MS : POLL_MS);
      } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status !== undefined && status >= 400 && status < 500) {
          return failedJob(jobId);
        }
        delay = Math.min(Math.max(POLL_MS, delay) * 2, MAX_BACKOFF_MS);
      }
      if (Date.now() - started > MAX_WAIT_MS) return failedJob(jobId);
      await pause(delay, wait);
    }
  } finally {
    wait.active -= 1;
    if (!wait.active && waits.get(conversationId) === wait) waits.delete(conversationId);
  }
};
