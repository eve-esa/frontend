import { useRef } from "react";
import type { CitationMetadata } from "@/utilities/citations";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { MUTATION_KEYS, QUERY_KEYS } from "./keys";
import { toast } from "sonner";
import type { AdvancedSettingsValidation } from "@/utilities/advancedSettingsSchema";
import type {
  ApiError,
  ChaMessageType,
  ImageAttachment,
  MessageType,
  ModelListResponse,
  ModelSelection,
  ToolActivityEntry,
} from "@/types";
import api from "./axios";
import { reconcileAfterStop } from "./stopRunningTurn";
import {
  postStream,
  consumeSuppressToastFlag,
  consumeWatchdogTimeoutFlag,
  peekSuppressToastFlag,
  peekWatchdogTimeoutFlag,
} from "./streaming";
import { handleApiError } from "@/utilities/helpers";
import { isCancellation, logError } from "./errorLogging";
import { invalidateTokenUsage } from "./useTokenUsage";
import { invalidateStorageUsage } from "./useStorageUsage";
import { invalidateModels } from "./useListModels";
import { setStorageNotice, storageNoticeFromFrame } from "./storageNotice";
import {
  STORAGE_QUOTA_CODE,
  STORAGE_SETTINGS_PATH,
  hasStorageQuotaNotice,
  isStorageQuotaError,
  storageSettingsLinkEnabled,
} from "@/utilities/storageQuota";
import {
  buildMessageRequest,
  documentWaitSeconds,
  mapCreateMessageResponse,
  mapToConversationMessage,
  updateLastTempMessage,
  type CreateMessageResponse,
} from "./agenticMessage";
import {
  getActiveMcpServerNames,
  getSelectedMcpServerNames,
  isMcpAutoMode,
} from "@/utilities/mcpServers";
import { getSelectedSkillNames } from "@/utilities/skills";
import { swapTempForSaved } from "@/utilities/savedTurn";
import {
  applyCancelledCalls,
  applyModelFallback,
  applyReasoning,
  applyToolCall,
  applyToolResult,
  closeReasoning,
} from "@/utilities/toolActivity";
import { DraftFailed, preparedToken, waitForDrafts } from "./documentDrafts";
import { clearPendingTurn, savePendingTurn } from "./pendingTurn";
import { draftLabel } from "@/utilities/draftStatus";
import { documentCompleteStep } from "@/utilities/agentSteps";
import { shouldToastStreamError } from "@/utilities/streamError";
import {
  documentErrorMessage,
  documentOutcomes,
  JOB_ERROR_MESSAGES,
  type IngestJob,
  type SentDocuments,
  uploadConversationDocuments,
} from "./useConversationDocuments";
import {
  DocumentWaitCanceled,
  waitForIngestJob,
  withDocumentUpload,
} from "./documentWait";
import {
  forgetStoppedPartialsFrom,
  rememberStoppedPartial,
} from "@/utilities/stoppedPartials";
import {
  AGENT_STEPS_ENABLED,
  INLINE_CITATIONS_ENABLED,
  STORAGE_QUOTA_ENABLED,
  STREAMING_ENABLED,
  STREAM_STATUS_NOTICES_ENABLED,
} from "@/utilities/features";
import { shouldShowPreAnswerNotice } from "@/utilities/preAnswerNotices";
import {
  generationErrorText,
  readGenerationError,
  type GenerationErrorInfo,
} from "@/utilities/generationError";
import { rememberTraceFromFinalEvent } from "@/observability/lastTrace";
import {
  clearBusyNotice,
  isServiceBusyError,
  setBusyNotice,
  withBusyRetry,
} from "./serviceBusy";

// Every turn goes to the agentic pipeline (the classic routes are deprecated,
// backend #307), so the selected MCP servers and skills always go with it.
const selectedMcpServers = () => getSelectedMcpServerNames();
const selectedSkills = () => getSelectedSkillNames();

type SendRequestProps = {
  query: string;
  conversationId?: string;
  settings: AdvancedSettingsValidation;
  modelSelection?: ModelSelection;
  models?: ModelListResponse;
  attachments?: ImageAttachment[];
  /** Conversation documents uploaded with this message, and their ingest job. */
  sentDocuments?: SentDocuments;
  /**
   * Documents staged with this message, not uploaded yet: the turn uploads
   * them first, then waits for them, both as steps of the turn.
   */
  documentFiles?: File[];
  /**
   * When the user pressed Send (ms), set by the resend of a turn a reload
   * interrupted while its documents were parsed: its clock and the document
   * wait run from the first Send, not from the reload.
   */
  sentAt?: number;
};


/**
 * The citation lists a frame carries (`token.citations`, `final.citations`
 * and `final.sources_retrieved`, the same two on `stopped`), or null. Read
 * only with FEATURE_INLINE_CITATIONS on: off, the frames change nothing.
 */
const citationFields = (evt: unknown): CitationMetadata | null => {
  if (!INLINE_CITATIONS_ENABLED || !evt || typeof evt !== "object") return null;
  const { citations, sources_retrieved } = evt as CitationMetadata;
  const out: CitationMetadata = {};
  if (Array.isArray(citations)) out.citations = citations;
  if (Array.isArray(sources_retrieved)) out.sources_retrieved = sources_retrieved;
  return Object.keys(out).length ? out : null;
};

/** A quota notice is not a failed turn. The answer still resolves. */
const rememberStorageQuota = (
  conversationId: string | undefined,
  body: Record<string, unknown>,
) => {
  if (!STORAGE_QUOTA_ENABLED || !conversationId) return;
  const frame = body.type === "notice" && body.code === STORAGE_QUOTA_CODE;
  if (!frame && !hasStorageQuotaNotice(body.notices)) return;
  setStorageNotice(conversationId, storageNoticeFromFrame(body));
};

export const sendRequest = async ({
  query,
  conversationId,
  settings,
  modelSelection,
  models,
  attachments,
  documentIds,
  documentWaitS,
}: SendRequestProps & { documentIds?: string[]; documentWaitS?: number }) => {
  const { url, payload } = buildMessageRequest({
    conversationId,
    mode: "sync",
    mcpServers: selectedMcpServers(),
    mcpAuto: isMcpAutoMode(),
    skills: selectedSkills(),
    query,
    settings,
    modelSelection,
    models,
    attachments,
    documentIds,
    documentWaitS,
  });
  const response = await api.post<CreateMessageResponse>(url, payload);
  rememberStorageQuota(conversationId, response.data as Record<string, unknown>);
  return mapCreateMessageResponse(response.data);
};

const documentLabel = (sent: SentDocuments) =>
  sent.documents.length === 1
    ? sent.documents[0].filename
    : `${sent.documents.length} documents`;

const readingNotice = (sent: SentDocuments) =>
  `Reading ${documentLabel(sent)}. Your question is answered once ${
    sent.documents.length === 1 ? "it is" : "they are"
  } ready…`;

/** "Answering without it." after one file named, "without them." after several. */
const answeringWithout = (count: number) =>
  `Answering without ${count === 1 ? "it" : "them"}.`;

const jobErrorMessage = (code: string) =>
  JOB_ERROR_MESSAGES[code] ?? JOB_ERROR_MESSAGES.document_ingest_failed;

// ---------------------------------------------------------------------------
// Document steps: a staged document's upload and parse, as rows of the turn's
// steps block before the model runs ("Uploading paper.pdf · 42%", "Reading
// paper.pdf"). Live only: they sit on the temp message, the saved turn's
// steps come from its trace. reading_documents carries the same text for the
// line under the message when no steps block shows.
// ---------------------------------------------------------------------------

const uploadStepId = (index: number) => `document-upload-${index}`;
// The chip of a file that is not a document of the conversation yet: no link.
const pendingChip = (file: File, index: number): ImageAttachment => ({
  id: uploadStepId(index),
  url: "",
  filename: file.name,
  content_type: file.type || "application/octet-stream",
  size: file.size,
});
const readStepId = (documentId: string) => `document-read-${documentId}`;

const upsertStep = (msg: MessageType, step: ToolActivityEntry): MessageType => {
  const list = msg.tool_activity ?? [];
  const at = list.findIndex((entry) => entry.id === step.id);
  return {
    ...msg,
    tool_activity:
      at === -1 ? [...list, step] : list.map((entry, i) => (i === at ? { ...entry, ...step } : entry)),
  };
};

/** Raised when a document upload failed (not a Stop): the turn is dropped, the text and the files not sent go back. */
export class DocumentUploadFailed extends Error {
  constructor(readonly documents: File[]) {
    super("Document upload failed");
    this.name = "DocumentUploadFailed";
  }
}

/**
 * Upload the documents staged with a turn, one request per file, as steps of
 * the turn. A Stop aborts the request in flight (DocumentWaitCanceled); a
 * failure raises DocumentUploadFailed after its toast. Either way the files
 * not uploaded yet ride on the error so the composer stages them again; the
 * ones already sent stay attached to the conversation.
 */
export const uploadTurnDocuments = async (
  queryClient: QueryClient,
  conversationId: string,
  files: File[],
): Promise<SentDocuments> => {
  const update = (fn: (msg: MessageType) => MessageType) =>
    updateLastTempMessage(queryClient, conversationId, fn);
  const startedAt = new Map<File, number>();
  const prepared = new Map<File, { pages?: number; parse_seconds?: number | null }>();
  const timings: NonNullable<SentDocuments["prepared"]> = {};
  const sentFiles = new Set<File>();
  const notSent = () => files.filter((file) => !sentFiles.has(file));
  try {
    return await withDocumentUpload(conversationId, async (signal) => {
      // Send owns the draft handles now. Show real parser stages on the pending
      // question, then attach the whole batch using the original uploads.
      if (files.some(preparedToken)) {
        await waitForDrafts(files, signal, (file, status) => {
          const ready = status.stage === "ready";
          if (ready && /\.pdf$/i.test(file.name)) {
            prepared.set(file, { pages: status.total, parse_seconds: status.parse_seconds });
          }
          const text = `${draftLabel(status)} \u00b7 ${file.name}`;
          if (!startedAt.has(file)) startedAt.set(file, Date.now());
          update((msg) => ({
            ...upsertStep(msg, {
              id: uploadStepId(files.indexOf(file)),
              kind: "document",
              label: text,
              state: ready ? "done" : "running",
              startedAtMs: startedAt.get(file),
            }),
            reading_documents: ready ? msg.reading_documents : text,
          }));
        });
        signal.throwIfAborted();
      }
      const sent = await uploadConversationDocuments(conversationId, files, {
        signal,
        onStart: (file) => {
          if (prepared.has(file)) return;
          startedAt.set(file, Date.now());
          const text = preparedToken(file) ? `Attaching ${file.name}` : `Uploading ${file.name}`;
          update((msg) => ({
            ...upsertStep(msg, {
              id: uploadStepId(files.indexOf(file)),
              kind: "document",
              label: text,
              state: "running",
              startedAtMs: startedAt.get(file),
            }),
            reading_documents: text,
          }));
        },
        onProgress: (file, fraction) => {
          const text = `Uploading ${file.name} · ${Math.round(fraction * 100)}%`;
          update((msg) => ({
            ...upsertStep(msg, { id: uploadStepId(files.indexOf(file)), kind: "document", label: text, state: "running" }),
            reading_documents: text,
          }));
        },
        onUploaded: (file, documents) => {
          sentFiles.add(file);
          const parsed = prepared.get(file);
          update((msg) => {
            let next = upsertStep(msg, {
              id: uploadStepId(files.indexOf(file)),
              kind: "document",
              label: `Uploaded ${file.name}`,
              state: "done",
              status: "ok",
              endedAtMs: Date.now(),
            });
            if (parsed) {
              for (const doc of documents) {
                timings[doc.id] = parsed;
                next = upsertStep(next, {
                  id: readStepId(doc.id),
                  kind: "document",
                  ...documentCompleteStep({ filename: doc.filename, ...parsed }),
                });
              }
            }
            const pending = uploadStepId(files.indexOf(file));
            const chips = msg.attachments ?? [];
            return {
              ...next,
              attachments: chips.some((chip) => chip.id === pending)
                ? chips.flatMap((chip) => (chip.id === pending ? documents : [chip]))
                : [...chips, ...documents],
            };
          });
        },
      });
      if (prepared.size) sent.prepared = timings;
      return sent;
    });
  } catch (error) {
    if (error instanceof DocumentWaitCanceled) {
      throw Object.assign(error, { documents: notSent() });
    }
    // Same toast as an image upload past the storage cap.
    toast.error(
      error instanceof DraftFailed
        ? error.message
        : documentErrorMessage(error, "The documents could not be uploaded."),
      isStorageQuotaError(error)
        ? storageSettingsLinkEnabled()
          ? {
              id: "storage-quota-exceeded",
              action: {
                label: "Manage storage",
                onClick: () => window.location.assign(STORAGE_SETTINGS_PATH),
              },
            }
          : { id: "storage-quota-exceeded" }
        : undefined,
    );
    throw new DocumentUploadFailed(notSent());
  }
};

/**
 * Hold the turn until the documents sent with it are parsed and embedded, so
 * the answer can search them. Returns the ids of the ready documents to put on
 * the message. A failed document (a failed job, or one a finished job
 * dropped) gets a toast with its reason, loses its chip, and the question is
 * answered without it. A file parsed during its upload (no job) is not waited for.
 */
export const waitForSentDocuments = async (
  queryClient: QueryClient,
  conversationId: string | undefined,
  sent: SentDocuments | undefined,
  requireAll = false,
): Promise<string[] | undefined> => {
  if (!sent || !conversationId) return undefined;
  const ids = sent.documents.map((doc) => doc.id);
  if (requireAll && (!ids.length || sent.skipped?.length)) {
    toast.error("A document could not be attached. Please check your files and send again.");
    throw new DocumentUploadFailed([]);
  }
  if (sent.skipped?.length) {
    toast.error(
      `${sent.skipped.join(", ")}: ${jobErrorMessage("document_unreadable")} ${answeringWithout(sent.skipped.length)}`,
    );
  }
  if (!sent.jobs.length) return ids.length ? ids : undefined;

  // One job per uploaded file. The parser runs them side by side, so waiting
  // for them in turn costs no more than the slowest one.
  const names = new Map(sent.documents.map((doc) => [doc.id, doc.filename]));
  const readStep = (id: string, step: Partial<ToolActivityEntry>): ToolActivityEntry => ({
    id: readStepId(id),
    kind: "document",
    label: `Reading ${names.get(id) ?? "the document"}`,
    state: "running",
    ...step,
  });
  updateLastTempMessage(queryClient, conversationId, (msg) => ({
    ...sent.jobs
      .flatMap((job) => job.documentIds)
      .filter((id) => !sent.prepared?.[id])
      .reduce((acc, id) => upsertStep(acc, readStep(id, { startedAtMs: Date.now() })), msg),
    reading_documents: ids.every((id) => sent.prepared?.[id]) ? "Parsing completed. Saving documents…" : readingNotice(sent),
  }));
  const waited = new Set<string>();
  const ready: string[] = [];
  const failed: { id: string; code: string }[] = [];
  const showPages = (job: IngestJob, documentIds: string[]) => {
    for (const doc of job.documents ?? []) {
      const { document_id: id, pages_done: done, pages_total: total } = doc;
      if (!total || doc.status !== "processing" || !documentIds.includes(id)) continue;
      const label = `${draftLabel({ stage: "extract", done, total })} \u00b7 ${names.get(id) ?? "the document"}`;
      updateLastTempMessage(queryClient, conversationId, (msg) => ({
        ...upsertStep(msg, readStep(id, { label })),
        reading_documents: label,
      }));
    }
  };
  const outcomes = await Promise.all(sent.jobs.map(async ({ jobId, documentIds }) => {
    const job = await waitForIngestJob(conversationId, jobId, (state) => showPages(state, documentIds));
    const outcome = documentOutcomes(job, documentIds);
    updateLastTempMessage(queryClient, conversationId, (msg) => {
      let next = msg;
      for (const id of outcome.ready) {
        const parsed = job.documents?.find((doc) => doc.document_id === id);
        next = upsertStep(next, readStep(id, {
          ...documentCompleteStep({
            filename: names.get(id) ?? "the document",
            pages: parsed?.pages,
            parse_seconds: parsed?.parse_seconds,
            ...sent.prepared?.[id],
          }),
          endedAtMs: Date.now(),
        }));
      }
      for (const { id, code } of outcome.failed) {
        next = upsertStep(next, readStep(id, {
          label: `Could not read ${names.get(id) ?? "the document"}`,
          state: "done",
          status: "error",
          errorCode: code,
          preview: jobErrorMessage(code),
          endedAtMs: Date.now(),
        }));
      }
      return next;
    });
    return { ...outcome, documentIds };
  }));
  for (const outcome of outcomes) {
    ready.push(...outcome.ready);
    failed.push(...outcome.failed);
    outcome.documentIds.forEach((id) => waited.add(id));
  }
  // Parsed during their upload (no job): ready already.
  ready.push(...ids.filter((id) => !waited.has(id)));
  if (failed.length) {
    const label =
      failed.length === sent.documents.length
        ? documentLabel(sent)
        : failed.map((f) => names.get(f.id) ?? f.id).join(", ");
    if (requireAll) {
      toast.error(`${label}: ${jobErrorMessage(failed[0].code)} Please check your files and send again.`);
      throw new DocumentUploadFailed([]);
    }
    toast.error(`${label}: ${jobErrorMessage(failed[0].code)} ${answeringWithout(failed.length)}`);
  }
  const dropped = new Set(failed.map((f) => f.id));
  updateLastTempMessage(queryClient, conversationId, (msg) => ({
    ...msg,
    reading_documents: undefined,
    attachments: dropped.size
      ? (msg.attachments ?? []).filter((a) => !dropped.has(a.id ?? a.document_id ?? ""))
      : msg.attachments,
  }));
  return ready.length ? ready : undefined;
};

export const useSendRequest = (conversationId?: string) => {
  const queryClient = useQueryClient();
  // Ref, not a plain let: the hook body re-runs on every render, and a
  // re-render between onError and onSettled would reset a local flag.
  const canceledRef = useRef(false);

  return useMutation({
    mutationKey: [MUTATION_KEYS.sendRequest, conversationId],
    mutationFn: async ({
      query,
      conversationId,
      settings,
      modelSelection,
      models,
      attachments,
      sentDocuments,
      documentFiles,
      sentAt,
    }: SendRequestProps) => {
      // The live clock runs from the send, the backend's from the agent
      // request: the time spent here on the documents is sent with it.
      const heldFrom = sentAt ?? Date.now();
      const requireAll = documentFiles?.some(preparedToken);
      let documentIds: string[] | undefined;
      if (documentFiles?.length && conversationId) {
        savePendingTurn(conversationId, {
          query,
          settings,
          modelSelection,
          attachments,
          documentFiles,
          sentAt: heldFrom,
        });
      }
      try {
        const sent =
          documentFiles?.length && conversationId
            ? await uploadTurnDocuments(queryClient, conversationId, documentFiles)
            : sentDocuments;
        documentIds = await waitForSentDocuments(queryClient, conversationId, sent, requireAll);
      } finally {
        // Sent now, or back in the composer.
        if (conversationId) clearPendingTurn(conversationId);
      }
      const documentWaitS =
        documentFiles?.length || sentDocuments?.documents.length ? documentWaitSeconds(heldFrom, Date.now()) : undefined;
      const cachedModels =
        models ??
        queryClient.getQueryData<ModelListResponse>([QUERY_KEYS.models]);

      // The agentic stream: status, requery, token, final and error frames,
      // plus tool_call, tool_result and summarizing.
      const { url: streamUrl, payload } = buildMessageRequest({
        conversationId,
        mode: "stream",
        mcpServers: selectedMcpServers(),
        mcpAuto: isMcpAutoMode(),
        skills: selectedSkills(),
        query,
        settings,
        modelSelection,
        models: cachedModels,
        attachments,
        documentIds,
        documentWaitS,
      });

      // Everything the stream has painted into the bubble so far. Declared
      // outside the try so the catch can stamp it onto the outgoing error:
      // onError uses it to decide whether a failure toast would contradict a
      // partial answer the user is already reading.
      let streamedOutput = "";
      // An overloaded worker refuses before anything streams, so the start is
      // safe to repeat once (see withBusyRetry).
      const busyKey = conversationId ?? "";

      // Outside the try below: the blocking path never went through the
      // streaming error logging and must not start now.
      if (!STREAMING_ENABLED) {
        return withBusyRetry(busyKey, () =>
          sendRequest({
            query,
            conversationId,
            settings,
            modelSelection,
            models: cachedModels,
            attachments,
            documentIds,
            documentWaitS,
          }),
        );
      }

      try {
        const updateTemp = (updater: (msg: MessageType) => MessageType) =>
          updateLastTempMessage(queryClient, conversationId, updater);

        const addNotice = (notice: string) =>
          updateTemp((msg) => ({
            ...msg,
            pre_answer_notices: [...(msg.pre_answer_notices ?? []), notice],
          }));

        // A lost "finished" must not leave the wait line up, so every event
        // that ends the wait clears it. No-op when it was never set, so a
        // classic stream does not grow a field it never used.
        const clearSummarizing = (msg: MessageType) =>
          msg.summarizing ? { ...msg, summarizing: false } : msg;

        let finalAnswer: string | null = null;
        let finalArtifactIds: string[] | undefined;
        // The citation lists of the turn (FEATURE_INLINE_CITATIONS): the
        // latest token, final or stopped frame that carried them, kept on the
        // saved row so the markers stay until the refetch.
        const citationMeta: { current: CitationMetadata | null } = { current: null };
        const withCitations = (msg: MessageType, evt: unknown): MessageType => {
          const next = citationFields(evt);
          if (!next) return msg;
          citationMeta.current = { ...(citationMeta.current ?? {}), ...next };
          return {
            ...msg,
            metadata: { ...(msg.metadata ?? {}), ...next } as MessageType["metadata"],
          };
        };
        // Holder object rather than a plain let: the assignment happens inside
        // the onEvent closure, and control-flow narrowing would otherwise
        // collapse the variable to null after the await.
        const streamError: {
          current: { code?: string; message?: string; limit_s?: number } | null;
        } = { current: null };
        // A timeout after streamed text rides on `final` as its `error` field:
        // kept so the partial answer shows why it ends where it does.
        let finalError: GenerationErrorInfo | null = null;

        await withBusyRetry(busyKey, () => postStream({
          url: streamUrl,
          payload,
          onEvent: (evt) => {
            const { type, content, answer } = evt as Record<string, unknown>;

            // Before the pre-answer branch: a quota `notice` is not answer text.
            // `final.notices` covers a frame this parser missed. A new send does
            // not clear the banner; the next full turn sends the notice again.
            if (type === "notice" || type === "final") {
              rememberStorageQuota(conversationId, evt as Record<string, unknown>);
            }

            // The chain skipped the requested model (down or circuit open):
            // refetch the list so the picker greys it out now, not at the
            // next poll. Whatever the agent-steps flag, which only gates the row.
            if (type === "model_fallback") {
              void invalidateModels(queryClient);
            }

            if (type === "error") {
              // Terminal event: the backend persists the failure and closes
              // the stream right after. Captured here, thrown after postStream
              // so the mutation rejects instead of resolving into an empty
              // answer indistinguishable from success.
              const { code, message, limit_s } = evt as Record<string, unknown>;
              streamError.current = {
                code: typeof code === "string" ? code : undefined,
                message:
                  typeof message === "string"
                    ? message
                    : typeof content === "string"
                      ? content
                      : undefined,
                ...(typeof limit_s === "number" ? { limit_s } : {}),
              };
              const failure = readGenerationError(evt);
              // On the temp message too: a failure after a partial answer has
              // no toast (it would contradict the text), so the inline notice
              // is what tells the user the answer was cut.
              updateTemp((msg) =>
                clearSummarizing(
                  failure
                    ? {
                        ...msg,
                        metadata: {
                          ...msg.metadata,
                          error: failure,
                        } as MessageType["metadata"],
                      }
                    : msg,
                ),
              );
            } else if (type === "token" && typeof content === "string") {
              streamedOutput += content;
              updateTemp((msg) =>
                withCitations(
                  clearSummarizing({
                    ...msg,
                    output: (msg.output || "") + content,
                    tool_activity: closeReasoning(msg.tool_activity, Date.now()),
                  }),
                  evt,
                ),
              );
            } else if (AGENT_STEPS_ENABLED && type === "reasoning" && typeof content === "string") {
              updateTemp((msg) => ({
                ...msg,
                tool_activity: applyReasoning(msg.tool_activity, content, Date.now()),
              }));
            } else if (type === "final" && typeof answer === "string") {
              finalAnswer = answer;
              streamedOutput = answer;
              finalError = readGenerationError((evt as Record<string, unknown>).error);
              const artifactIds = (evt as Record<string, unknown>)
                .artifact_ids;
              if (Array.isArray(artifactIds)) {
                finalArtifactIds = artifactIds as string[];
              }
              // Read only: a bug report filed after this answer points at
              // its backend trace.
              rememberTraceFromFinalEvent(conversationId, evt);
              updateTemp((msg) =>
                withCitations(clearSummarizing({ ...msg, output: answer }), evt),
              );
            } else if (type === "stopped") {
              updateTemp((msg) => {
                const next = withCitations(clearSummarizing(msg), evt);
                return AGENT_STEPS_ENABLED &&
                  Array.isArray((evt as Record<string, unknown>).cancelled_tool_calls)
                  ? {
                      ...next,
                      tool_activity: applyCancelledCalls(
                        next.tool_activity,
                        evt as Record<string, unknown>,
                      ),
                    }
                  : next;
              });
            } else if (AGENT_STEPS_ENABLED && type === "model_fallback") {
              updateTemp((msg) => ({
                ...msg,
                tool_activity: applyModelFallback(
                  msg.tool_activity,
                  evt as Record<string, unknown>,
                ),
              }));
            } else if (
              typeof content === "string" &&
              shouldShowPreAnswerNotice(type, STREAM_STATUS_NOTICES_ENABLED)
            ) {
              addNotice(content);
            } else if (type === "tool_call") {
              // Agentic pipeline is invoking an MCP tool: feed the structured
              // activity list that drives the tool activity bar. No content
              // gate: newer backends may carry only the structured fields.
              updateTemp((msg) => ({
                ...msg,
                tool_activity: applyToolCall(
                  msg.tool_activity,
                  evt as Record<string, unknown>,
                  getActiveMcpServerNames(),
                  Date.now(),
                  AGENT_STEPS_ENABLED
                    ? {
                        public_collections: payload.public_collections ?? [],
                        private_collections: payload.private_collections ?? [],
                      }
                    : undefined,
                ),
              }));
            } else if (type === "tool_result") {
              updateTemp((msg) => ({
                ...msg,
                tool_activity: applyToolResult(
                  msg.tool_activity,
                  evt as Record<string, unknown>,
                  Date.now(),
                ),
              }));
            } else if (type === "summarizing") {
              // Wait indicator only. The ids name the stored range the
              // summary covers; nothing here is answer text.
              const phase = (evt as { phase?: unknown }).phase;
              if (phase === "started") {
                updateTemp((msg) => ({ ...msg, summarizing: true }));
              } else if (phase === "finished") {
                updateTemp(clearSummarizing);
              }
            }
          },
        }));

        if (streamError.current && finalAnswer === null) {
          const err = new Error(
            streamError.current.message || "Generation failed",
          );
          err.name = "GenerationError";
          (err as Error & { generationCode?: string }).generationCode =
            streamError.current.code;
          (err as Error & { generationLimitS?: number }).generationLimitS =
            streamError.current.limit_s;
          throw err;
        }

        const now = new Date();
        return mapToConversationMessage({
          id: `srv-${now.getTime()}`,
          timestamp: now,
          conversation_id: conversationId || "",
          input: payload.query,
          output: finalAnswer || "",
          feedback: null,
          documents: [],
          answer: finalAnswer || "",
          query: payload.query,
          // The model the request named, not the stored selection.
          request_input: {
            llm_type: payload.llm_type ?? null,
            custom_model_id: payload.custom_model_id ?? null,
          },
          attachments,
          artifact_ids: finalArtifactIds,
          ...(citationMeta.current || finalError
            ? {
                metadata: {
                  ...(citationMeta.current ?? {}),
                  ...(finalError ? { error: finalError } : {}),
                } as MessageType["metadata"],
              }
            : {}),
        });
      } catch (e) {
        // Expected overload outcome, handled in onError: not an error to log.
        if (isServiceBusyError(e)) throw e;
        if (e && typeof e === "object") {
          // Structural check instead of instanceof: a cancellation can be a
          // DOMException, whose Error lineage varies by browser.
          (e as { streamedOutput?: string }).streamedOutput = streamedOutput;
        }
        // A user Stop is not an error. Skip the log only on that positive
        // signal: the watchdog aborts with the same CanceledError, and a hung
        // stream or any other abort source is still logged.
        if (
          isCancellation(e) &&
          peekSuppressToastFlag() &&
          !peekWatchdogTimeoutFlag()
        ) {
          throw e;
        }
        console.error("streaming error", e);
        logError({
          error_message: String(e || "Unknown error"),
          error_stack: new Error().stack,
          error_type: "StreamError",
          url: window.location.href,
          user_agent: navigator.userAgent,
          component: "useSendRequest",
          description: `stream error in useSendRequest: ${String(e)}`,
        });
        throw e;
      }
    },
    onMutate: async (newMessage: SendRequestProps) => {
      // A new send replaces the "still busy" notice of the previous one.
      clearBusyNotice(conversationId);
      await queryClient.cancelQueries({
        queryKey: [QUERY_KEYS.conversation, conversationId],
      });

      const previousData = queryClient.getQueryData<ChaMessageType>([
        QUERY_KEYS.conversation,
        conversationId,
      ]);

      // The new turn takes the position a stopped turn that never came back
      // would have been repaired at. Saved rows only: a stopped temp row can
      // still sit in the cache when the user sends again before the settle
      // refetch lands, and it is not a turn the server returned.
      if (conversationId) {
        forgetStoppedPartialsFrom(
          conversationId,
          (previousData?.messages ?? []).filter(
            (msg: MessageType) => !msg.id?.startsWith("temp-"),
          ).length,
        );
      }

      // A resend after a reload keeps the first Send: the live clock reads it from this id.
      const sentAt = newMessage.sentAt ?? Date.now();
      const optimisticMessage = {
        id: `temp-${sentAt}`,
        timestamp: new Date(sentAt).toISOString(),
        conversation_id: conversationId,
        input: newMessage.query,
        output: "",
        feedback: null,
        feedback_reason: null,
        documents: [],
        use_rag: false,
        metadata: {},
        attachments: [
          ...(newMessage.attachments ?? []),
          ...(newMessage.sentDocuments?.documents ?? []),
          ...(newMessage.documentFiles ?? []).map(pendingChip),
        ],
        // Only a background job is waited for: documents parsed during the
        // upload are ready already.
        ...(newMessage.sentDocuments?.jobs.length
          ? { reading_documents: readingNotice(newMessage.sentDocuments) }
          : {}),
      };

      if (previousData) {
        queryClient.setQueryData([QUERY_KEYS.conversation, conversationId], {
          ...previousData,
          messages: [...(previousData.messages ?? []), optimisticMessage],
        });
      } else {
        queryClient.setQueryData([QUERY_KEYS.conversation, conversationId], {
          id: conversationId,
          user_id: "",
          name: "",
          timestamp: new Date().toISOString(),
          messages: [optimisticMessage],
        });
      }

      return { previousData };
    },
    onError: (error: ApiError, variables: SendRequestProps) => {
      // AxiosError carries code/name/message, but a cancellation can also
      // surface as a bare DOMException, so read the three fields structurally
      // rather than asserting either shape.
      const { code, name, message } = error as {
        code?: string;
        name?: string;
        message?: string;
      };
      // Both flags are consumed unconditionally: short-circuiting past the
      // suppress flag would leak it into the next send's classification. The
      // watchdog wins because its abort raises the same CanceledError as a
      // user stop, and a hung stream must be treated as a failure, not filed
      // as "user pressed stop" with the refetch skipped.
      const watchdogTimedOut = consumeWatchdogTimeoutFlag();
      const userSuppressed = consumeSuppressToastFlag();

      if (error instanceof DocumentWaitCanceled || error instanceof DocumentUploadFailed) {
        // Stopped while the documents were still processing: nothing reached
        // the model, so the turn is dropped and the text goes back to the
        // composer (through the busy draft it already takes, with no notice).
        // The documents stay attached to the conversation and keep
        // processing; the next question searches them once they are ready.
        queryClient.setQueryData<ChaMessageType>(
          [QUERY_KEYS.conversation, conversationId],
          (oldData) =>
            oldData
              ? {
                  ...oldData,
                  messages: (oldData.messages ?? []).filter(
                    (msg: MessageType) => !msg.id?.startsWith("temp-"),
                  ),
                }
              : oldData,
        );
        setBusyNotice({
          conversationId: conversationId ?? "",
          phase: "canceled",
          draft: variables
            ? {
                text: variables.query,
                attachments: variables.attachments,
                // Not uploaded yet (Stop or a failed upload): staged again.
                documents: (error as { documents?: File[] }).documents,
              }
            : null,
        });
        // A failed upload already said why; a Stop says what happens next.
        if (error instanceof DocumentWaitCanceled) {
          toast.info(
            (error as { documents?: File[] }).documents?.length
              ? variables.documentFiles?.some(preparedToken)
                ? "Question stopped. Your attachments are back in the composer."
                : "Question not sent. The documents not uploaded yet are back in the box."
              : "Question not sent. The documents keep processing, ask again when you are ready.",
          );
        }
        return;
      }
      if (isServiceBusyError(error)) {
        // The backend refused before persisting anything: drop the optimistic
        // turn and hand the text back to the composer instead of painting a
        // failed message. No toast: the composer notice says what happened.
        queryClient.setQueryData<ChaMessageType>(
          [QUERY_KEYS.conversation, conversationId],
          (oldData) =>
            oldData
              ? {
                  ...oldData,
                  messages: (oldData.messages ?? []).filter(
                    (msg: MessageType) => !msg.id?.startsWith("temp-"),
                  ),
                }
              : oldData,
        );
        setBusyNotice({
          conversationId: conversationId ?? "",
          phase: error.canceled ? "canceled" : "stopped",
          ...(error.reason ? { reason: error.reason } : {}),
          draft: variables
            ? { text: variables.query, attachments: variables.attachments }
            : null,
        });
        return;
      }
      const msg = String(message || "").toLowerCase();
      const isCanceled =
        !watchdogTimedOut &&
        (userSuppressed ||
          name === "CanceledError" ||
          code === "ERR_CANCELED" ||
          code === "ECONNABORTED" ||
          msg.includes("canceled") ||
          msg.includes("cancelled") ||
          msg.includes("aborted"));

      const streamedOutput =
        (error as Error & { streamedOutput?: string }).streamedOutput ?? "";

      if (isCanceled) {
        canceledRef.current = true;
        // Remember what the aborted stream had painted, keyed by the position
        // the turn occupies, even when that is nothing yet (a stop before the
        // first token). The refetch that follows this handler brings back the
        // mid-generation row (output "", stopped unset), which would replace
        // the visible partial with nothing and paint the turn as failed; the
        // conversation queryFn puts the stop back until the backend has
        // persisted its own copy.
        if (conversationId) {
          const cached = queryClient.getQueryData<ChaMessageType>([
            QUERY_KEYS.conversation,
            conversationId,
          ]);
          const lastIndex = (cached?.messages?.length ?? 0) - 1;
          // Same guard updateLastTempMessage uses: only the optimistic row
          // marks the turn that was streaming, and its position is the one the
          // persisted row will take.
          // An empty stop is remembered only for a user Stop: a dropped
          // connection (ECONNABORTED, "aborted") with nothing painted is a
          // failure, and the persisted error must reach the bubble.
          if (
            cached?.messages?.[lastIndex]?.id?.startsWith("temp-") &&
            (userSuppressed || streamedOutput.trim())
          ) {
            rememberStoppedPartial(conversationId, lastIndex, streamedOutput);
          }
        }
        updateLastTempMessage(queryClient, conversationId, (message) => ({
          ...message,
          stopped: true,
        }));
        return;
      }

      if (!shouldToastStreamError(streamedOutput)) {
        // The stream died after painting a visible partial answer: a red
        // toast beside it would contradict what the user is reading. End the
        // turn quietly (the error is already in logError) and let onSettled's
        // refetch bring the persisted truth, partial plus metadata.error.
        console.error("Streaming error (toast suppressed, partial answer visible):", error);
        return;
      }

      const generationCode = (error as Error & { generationCode?: string })
        .generationCode;
      const generationLimitS = (error as Error & { generationLimitS?: number })
        .generationLimitS;
      const errorMessage = watchdogTimedOut
        ? generationErrorText({ code: "timeout" })
        : generationCode === "timeout" || generationCode === "turn_deadline"
          ? generationErrorText({ code: generationCode, limit_s: generationLimitS })
          : name === "GenerationError"
            ? "Generation failed. Retry in a moment."
            : handleApiError(error);
      console.error("Streaming error:", error);
      toast.error(errorMessage);
      // No cache rollback: removing the failed turn would hide what happened.
      // onSettled invalidates the conversation, and the refetch brings in the
      // persisted failure state (output "" plus metadata.error) that drives
      // the inline error text and the Retry affordance.
    },
    onSuccess: (data: MessageType) => {
      queryClient.setQueryData<ChaMessageType>(
        [QUERY_KEYS.conversation, conversationId],
        (oldData) => {
          if (!oldData) return undefined;

          return {
            ...oldData,
            messages: swapTempForSaved(
              oldData.messages ?? [],
              mapToConversationMessage(data),
              AGENT_STEPS_ENABLED,
            ),
          };
        },
      );
    },
    onSettled: () => {
      void invalidateTokenUsage(queryClient);
      void invalidateStorageUsage(queryClient);
      // A stop must still reconcile (the old skip left the temp message
      // frozen forever), but only once the backend has persisted the stop:
      // see reconcileAfterStop.
      if (canceledRef.current && conversationId) {
        canceledRef.current = false;
        void reconcileAfterStop(queryClient, conversationId);
        return;
      }
      canceledRef.current = false;
      queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.conversation, conversationId],
      });
    },
  });
};
