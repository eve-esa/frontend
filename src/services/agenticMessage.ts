import type { QueryClient } from "@tanstack/react-query";
import type { AdvancedSettingsValidation } from "@/utilities/advancedSettingsSchema";
import type {
  AgenticTraceStep,
  ChaMessageType,
  ImageAttachment,
  MessageType,
  ModelListResponse,
  ModelSelection,
} from "@/types";
import { QUERY_KEYS } from "./keys";
import { getMessageCollectionPayload } from "@/utilities/collections";
import {
  getStoredModelSelection,
  modelSelectionToPayload,
  reconcileModelSelection,
} from "@/utilities/modelSelection";
import {
  resolveMessageEndpoint,
  type MessageRequestMode,
} from "@/utilities/messageEndpoint";

export type CreateMessageResponse = {
  id: string;
  query: string;
  answer: string;
  documents: MessageType["documents"];
  use_rag: boolean;
  conversation_id: string;
  trace?: AgenticTraceStep[] | null;
  metadata?: MessageType["metadata"];
  request_input?: MessageType["request_input"];
  attachments?: MessageType["attachments"];
  artifact_ids?: MessageType["artifact_ids"];
};

type GenerationInput = {
  query: string;
  settings: AdvancedSettingsValidation;
  modelSelection?: ModelSelection;
  models?: ModelListResponse;
};

export const buildGenerationPayload = ({
  query,
  settings,
  modelSelection,
  models,
}: GenerationInput) => {
  const selection = reconcileModelSelection(
    modelSelection ?? getStoredModelSelection(models),
    models,
  );
  const modelFields = modelSelectionToPayload(selection, models);

  // The GenerationRequest body. The URL, `public_mcp_servers` and `skills` are
  // added by buildMessageRequest below.
  return {
    query,
    ...settings,
    ...modelFields,
    ...getMessageCollectionPayload(),
  };
};

type MessageRequestInput = GenerationInput & {
  conversationId: string | undefined;
  mode: MessageRequestMode;
  mcpServers: string[];
  mcpAuto?: boolean;
  skills: string[];
  attachments?: ImageAttachment[];
  documentIds?: string[];
  /** Seconds the turn was held for its documents before this request. */
  documentWaitS?: number;
};

/** The backend clamps to this too: the parse wait gives up after 65 min. */
const MAX_DOCUMENT_WAIT_S = 65 * 60;

/**
 * Seconds from *heldFromMs* (the send) to *nowMs* (the agent request), the
 * time the user waited for the documents to upload and parse. The backend
 * adds it to the stored turn time, so a reload shows what the live clock
 * showed. Rounded to the millisecond, clamped to [0, 65 min].
 */
export const documentWaitSeconds = (heldFromMs: number, nowMs: number): number =>
  Math.round(Math.min(Math.max(nowMs - heldFromMs, 0), MAX_DOCUMENT_WAIT_S * 1000)) / 1000;

/**
 * The URL and body of a new chat turn, streaming or not. The
 * one place both send paths in useSendRequest.ts build their request, so the
 * streaming and the blocking request cannot drift apart.
 */
export const buildMessageRequest = ({
  conversationId,
  mode,
  mcpServers,
  mcpAuto = false,
  skills,
  attachments,
  documentIds,
  documentWaitS,
  ...generation
}: MessageRequestInput) => {
  const { url, extraPayload } = resolveMessageEndpoint(
    conversationId,
    mcpServers,
    skills,
    mode,
    mcpAuto,
  );
  const generationPayload = buildGenerationPayload(generation);
  return {
    url,
    payload: {
      ...generationPayload,
      ...(attachments?.length
        ? { artifact_ids: attachments.map((a) => a.id) }
        : {}),
      ...(documentIds?.length ? { document_ids: documentIds } : {}),
      ...(documentWaitS && documentWaitS > 0 ? { document_wait_seconds: documentWaitS } : {}),
      ...extraPayload,
    },
  };
};

export const mapCreateMessageResponse = (
  data: CreateMessageResponse,
): MessageType =>
  ({
    id: data.id,
    conversation_id: data.conversation_id,
    input: data.query,
    query: data.query,
    output: data.answer,
    answer: data.answer,
    documents: data.documents ?? [],
    trace: data.trace ?? null,
    metadata: data.metadata,
    request_input: data.request_input,
    // Carried over as-is: the sync path doesn't rebuild attachments, it just
    // reports back what the backend persisted for this message.
    attachments: data.attachments,
    artifact_ids: data.artifact_ids,
    feedback: null,
    timestamp: new Date(),
  }) as MessageType;

export const mapToConversationMessage = (
  data: Pick<
    MessageType,
    | "id"
    | "conversation_id"
    | "input"
    | "output"
    | "documents"
    | "trace"
    | "metadata"
    | "request_input"
    | "attachments"
    | "artifact_ids"
  > & {
    query?: string;
    answer?: string;
    timestamp?: Date;
    feedback?: MessageType["feedback"];
  },
): MessageType =>
  ({
    id: data.id,
    conversation_id: data.conversation_id,
    input: data.query || data.input || "",
    output: data.answer || data.output || "",
    feedback: data.feedback ?? null,
    timestamp: data.timestamp ?? new Date(),
    documents: data.documents ?? [],
    trace: data.trace ?? null,
    metadata: data.metadata,
    request_input: data.request_input,
    // Explicitly carried over: this rebuilds the message from scratch and
    // would otherwise drop them, making chat images vanish between send and
    // the refetch that follows onSettled.
    attachments: data.attachments,
    artifact_ids: data.artifact_ids,
  }) as MessageType;

export const updateLastTempMessage = (
  queryClient: QueryClient,
  conversationId: string | undefined,
  updater: (message: MessageType) => MessageType,
) => {
  queryClient.setQueryData<ChaMessageType>(
    [QUERY_KEYS.conversation, conversationId],
    (old) => {
      if (!old?.messages?.length) return old;

      const lastIndex = old.messages.length - 1;
      const last = old.messages[lastIndex];
      if (!last?.id?.startsWith("temp-")) return old;

      const newMessages = [...old.messages];
      newMessages[lastIndex] = updater(last as MessageType);
      return { ...old, messages: newMessages };
    },
  );
};
